import {
  LocalDeviceKeyBundle,
  RemotePreKeyBundle,
  DoubleRatchetSessionState,
  SenderKeyState,
  SenderKeyDistributionPayload,
  E2eeEnvelopePayload,
  DecryptedMediaPointer,
  E2eeKeyBackupPayload,
  Message,
  ConversationType,
  generateDeviceKeyBundle,
  generateOneTimePreKeys,
  initX3dhSession,
  acceptX3dhSession,
  ratchetEncrypt,
  ratchetDecrypt,
  createGroupSenderKey,
  exportSenderKeyDistribution,
  senderKeyEncrypt,
  senderKeyDecrypt,
  encryptAttachmentBytes,
  decryptAttachmentBytes,
  computeSafetyNumber,
  buildSelfRemoteBundle,
  deriveBackupVaultKey,
  encryptE2eeKeyBackupWithKey,
  decryptE2eeKeyBackup,
  generateCallMediaKey,
  encryptCallKeyForDevice,
  decryptCallKeyFromEnvelope,
} from '@messenger/shared';
import { MessengerApiClient } from '@messenger/api-client';

const STORAGE_DEVICE_PREFIX = 'zookd_e2ee_bundle_';
const STORAGE_ARCHIVED_BUNDLES_PREFIX = 'zookd_e2ee_archived_';
const STORAGE_VAULT_KEY_PREFIX = 'zookd_e2ee_vault_';
const STORAGE_SESSIONS_PREFIX = 'zookd_e2ee_sessions_';
const STORAGE_ARCHIVED_SESSIONS_PREFIX = 'zookd_e2ee_arch_sess_';
const STORAGE_LOCAL_SENDER_KEY_PREFIX = 'zookd_e2ee_local_sk_';
const STORAGE_REMOTE_SENDER_KEY_PREFIX = 'zookd_e2ee_remote_sk_';
const STORAGE_DECRYPTED_CACHE_PREFIX = 'zookd_e2ee_msg_cache_';
const STORAGE_CONV_INDEX_PREFIX = 'zookd_e2ee_conv_index_';

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key: string, value: any): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export class WebE2eeManager {
  private decryptedBlobCache = new Map<string, string>();
  private registeredSessionSet = new Set<string>();
  private boundApi: MessengerApiClient | null = null;
  private vaultSyncTimers = new Map<string, ReturnType<typeof setTimeout>>();

  getOrCreateDeviceId(userId: string): string {
    const key = `zookd_device_id_${userId}`;
    let id = localStorage.getItem(key);
    if (!id) {
      id = `web_${crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`}`;
      localStorage.setItem(key, id);
    }
    return id;
  }

  getLocalBundle(userId: string): LocalDeviceKeyBundle | null {
    return loadJson<LocalDeviceKeyBundle | null>(`${STORAGE_DEVICE_PREFIX}${userId}`, null);
  }

  private getArchivedBundles(userId: string): LocalDeviceKeyBundle[] {
    return loadJson<LocalDeviceKeyBundle[]>(`${STORAGE_ARCHIVED_BUNDLES_PREFIX}${userId}`, []);
  }

  private saveArchivedBundles(userId: string, bundles: LocalDeviceKeyBundle[]): void {
    const seen = new Set<string>();
    const deduped: LocalDeviceKeyBundle[] = [];
    for (const b of bundles) {
      if (b?.deviceId && !seen.has(b.deviceId)) {
        seen.add(b.deviceId);
        deduped.push(b);
      }
    }
    saveJson(`${STORAGE_ARCHIVED_BUNDLES_PREFIX}${userId}`, deduped.slice(0, 20));
  }

  hasVaultKey(userId: string): boolean {
    const vk = loadJson<{ vaultKeyB64: string; saltB64: string } | null>(
      `${STORAGE_VAULT_KEY_PREFIX}${userId}`,
      null
    );
    return Boolean(vk?.vaultKeyB64 && vk?.saltB64);
  }

  async ensureDeviceRegistered(
    api: MessengerApiClient,
    userId: string,
    force = false
  ): Promise<LocalDeviceKeyBundle> {
    this.boundApi = api;
    let bundle = this.getLocalBundle(userId);
    let createdNew = false;
    if (!bundle) {
      const deviceId = this.getOrCreateDeviceId(userId);
      bundle = generateDeviceKeyBundle(deviceId, 20, 1);
      saveJson(`${STORAGE_DEVICE_PREFIX}${userId}`, bundle);
      createdNew = true;
    }

    const sessionKey = `${userId}:${bundle.deviceId}`;
    if (force || createdNew || !this.registeredSessionSet.has(sessionKey)) {
      const regRes = await api.registerDevice({
        deviceId: bundle.deviceId,
        deviceName: typeof navigator !== 'undefined' ? `${navigator.platform || 'Web'} Browser` : 'Web Browser',
        platform: 'web',
        registrationId: bundle.registrationId,
        identityDhPublicKey: bundle.identityDhPublicKeyB64,
        identitySigningPublicKey: bundle.identitySigningPublicKeyB64,
        signedPreKeyId: bundle.signedPreKeyId,
        signedPreKeyPublic: bundle.signedPreKeyPublicB64,
        signedPreKeySignature: bundle.signedPreKeySignatureB64,
        oneTimePreKeys: bundle.oneTimePreKeys.map((k) => ({
          keyId: k.keyId,
          publicKey: k.publicKeyB64,
        })),
      });
      this.registeredSessionSet.add(sessionKey);

      const availableCount = regRes?.data?.availablePreKeysCount;
      if (typeof availableCount === 'number' && availableCount < 5) {
        const maxExistingId = bundle.oneTimePreKeys.reduce((m, k) => Math.max(m, k.keyId), 0);
        const freshOtks = generateOneTimePreKeys(maxExistingId + 1, 20);
        bundle = {
          ...bundle,
          oneTimePreKeys: [...bundle.oneTimePreKeys, ...freshOtks].slice(-60),
        };
        saveJson(`${STORAGE_DEVICE_PREFIX}${userId}`, bundle);
        await api
          .replenishPreKeys(bundle.deviceId, {
            oneTimePreKeys: freshOtks.map((k) => ({ keyId: k.keyId, publicKey: k.publicKeyB64 })),
          })
          .catch(() => {});
        this.scheduleVaultSync(api, userId);
      }
    }

    return bundle;
  }

  /**
   * Called after password login, registration, or password recovery:
   * 1) If server already has an encrypted E2EE vault for this account, decrypt it with `password`
   *    and import historical device bundles, group sender keys, and cached message/file keys.
   * 2) Keep/register this browser's own device bundle and persist an updated encrypted vault to server.
   */
  async restoreOrSyncWithPassword(
    api: MessengerApiClient,
    userId: string,
    password: string
  ): Promise<{ restoredCount: number }> {
    let restoredCount = 0;
    try {
      const backupRes = await api.getKeyBackup();
      const backup = backupRes?.data;

      if (backup?.encryptedKeyBackup && backup.keyBackupSalt && backup.keyBackupNonce) {
        try {
          const { payload, vaultKeyB64 } = decryptE2eeKeyBackup(
            backup.encryptedKeyBackup,
            backup.keyBackupSalt,
            backup.keyBackupNonce,
            password
          );
          saveJson(`${STORAGE_VAULT_KEY_PREFIX}${userId}`, {
            vaultKeyB64,
            saltB64: backup.keyBackupSalt,
          });

          const localBundle = await this.ensureDeviceRegistered(api, userId);
          const importedBundles = [payload.primaryBundle, ...(payload.archivedBundles || [])].filter(
            (b) => b && b.deviceId && b.deviceId !== localBundle.deviceId
          );
          const mergedArchived = [...this.getArchivedBundles(userId), ...importedBundles];
          this.saveArchivedBundles(userId, mergedArchived);

          if (payload.senderKeys) {
            const curLocalSk = this.getLocalSenderKeys(userId);
            const mergedSk: Record<string, SenderKeyState> = { ...curLocalSk };
            for (const [convId, byDev] of Object.entries(payload.senderKeys)) {
              const firstKey = Object.values(byDev)[0];
              if (firstKey && !mergedSk[convId]) {
                mergedSk[convId] = firstKey;
              }
            }
            this.saveLocalSenderKeys(userId, mergedSk);
          }

          if (payload.remoteSenderKeys) {
            const curRemoteSk = this.getRemoteSenderKeys(userId);
            this.saveRemoteSenderKeys(userId, { ...payload.remoteSenderKeys, ...curRemoteSk });
          }

          if (payload.decryptedMessages) {
            const cache = loadJson<Record<string, E2eeEnvelopePayload>>(
              `${STORAGE_DECRYPTED_CACHE_PREFIX}${userId}`,
              {}
            );
            for (const [msgKey, entry] of Object.entries(payload.decryptedMessages)) {
              if (!cache[msgKey] && entry) {
                cache[msgKey] = { v: 1, text: entry.text, media: entry.media ?? null };
                restoredCount += 1;
              }
            }
            saveJson(`${STORAGE_DECRYPTED_CACHE_PREFIX}${userId}`, cache);
          }

          await this.uploadVaultBackup(api, userId);
          return { restoredCount: restoredCount + importedBundles.length };
        } catch {
          // Backup might have been created with an older password before reset; re-anchor with current password below
        }
      }

      await this.ensureDeviceRegistered(api, userId);
      const { vaultKeyB64, saltB64 } = deriveBackupVaultKey(password);
      saveJson(`${STORAGE_VAULT_KEY_PREFIX}${userId}`, { vaultKeyB64, saltB64 });
      await this.uploadVaultBackup(api, userId);
    } catch (err) {
      console.warn('Key backup restore/sync notice:', err);
    }
    return { restoredCount };
  }

  private async uploadVaultBackup(api: MessengerApiClient, userId: string): Promise<void> {
    const vk = loadJson<{ vaultKeyB64: string; saltB64: string } | null>(
      `${STORAGE_VAULT_KEY_PREFIX}${userId}`,
      null
    );
    const localBundle = this.getLocalBundle(userId);
    if (!vk?.vaultKeyB64 || !vk?.saltB64 || !localBundle) return;

    const localSk = this.getLocalSenderKeys(userId);
    const senderKeysByConv: Record<string, Record<string, SenderKeyState>> = {};
    for (const [convId, sk] of Object.entries(localSk)) {
      senderKeysByConv[convId] = { [sk.senderDeviceId]: sk };
    }

    const cache = loadJson<Record<string, E2eeEnvelopePayload>>(
      `${STORAGE_DECRYPTED_CACHE_PREFIX}${userId}`,
      {}
    );
    const decryptedMessages: E2eeKeyBackupPayload['decryptedMessages'] = {};
    const entries = Object.entries(cache).slice(-800);
    for (const [k, val] of entries) {
      if (val && typeof val.text === 'string') {
        decryptedMessages[k] = {
          text: val.text,
          ...(val.media ? { media: val.media } : {}),
        };
      }
    }

    const payload: E2eeKeyBackupPayload = {
      v: 1,
      updatedAt: new Date().toISOString(),
      primaryBundle: localBundle,
      archivedBundles: this.getArchivedBundles(userId),
      senderKeys: senderKeysByConv,
      remoteSenderKeys: this.getRemoteSenderKeys(userId),
      decryptedMessages,
    };

    const envelope = encryptE2eeKeyBackupWithKey(payload, vk.vaultKeyB64, vk.saltB64);
    await api.upsertKeyBackup(envelope);
  }

  scheduleVaultSync(api: MessengerApiClient, userId: string): void {
    if (!this.hasVaultKey(userId)) return;
    const prev = this.vaultSyncTimers.get(userId);
    if (prev) clearTimeout(prev);
    const timer = setTimeout(() => {
      this.vaultSyncTimers.delete(userId);
      this.uploadVaultBackup(api, userId).catch(() => {});
    }, 2500);
    this.vaultSyncTimers.set(userId, timer);
  }

  private getSessions(userId: string): Record<string, DoubleRatchetSessionState> {
    return loadJson<Record<string, DoubleRatchetSessionState>>(`${STORAGE_SESSIONS_PREFIX}${userId}`, {});
  }

  private saveSessions(userId: string, sessions: Record<string, DoubleRatchetSessionState>): void {
    saveJson(`${STORAGE_SESSIONS_PREFIX}${userId}`, sessions);
  }

  private getLocalSenderKeys(userId: string): Record<string, SenderKeyState> {
    return loadJson<Record<string, SenderKeyState>>(`${STORAGE_LOCAL_SENDER_KEY_PREFIX}${userId}`, {});
  }

  private saveLocalSenderKeys(userId: string, map: Record<string, SenderKeyState>): void {
    saveJson(`${STORAGE_LOCAL_SENDER_KEY_PREFIX}${userId}`, map);
  }

  private getRemoteSenderKeys(userId: string): Record<string, SenderKeyDistributionPayload> {
    return loadJson<Record<string, SenderKeyDistributionPayload>>(
      `${STORAGE_REMOTE_SENDER_KEY_PREFIX}${userId}`,
      {}
    );
  }

  private saveRemoteSenderKeys(userId: string, map: Record<string, SenderKeyDistributionPayload>): void {
    saveJson(`${STORAGE_REMOTE_SENDER_KEY_PREFIX}${userId}`, map);
  }

  public getCachedDecrypted(userId: string, messageId: string, version?: string): E2eeEnvelopePayload | null {
    const cache = loadJson<Record<string, E2eeEnvelopePayload>>(`${STORAGE_DECRYPTED_CACHE_PREFIX}${userId}`, {});
    if (version && cache[`${messageId}@${version}`]) {
      return cache[`${messageId}@${version}`];
    }
    return cache[messageId] || null;
  }

  private recordConvMessageKey(userId: string, conversationId: string, key: string): void {
    const idx = loadJson<Record<string, string[]>>(`${STORAGE_CONV_INDEX_PREFIX}${userId}`, {});
    const arr = idx[conversationId] || [];
    if (!arr.includes(key)) {
      idx[conversationId] = [...arr, key];
      saveJson(`${STORAGE_CONV_INDEX_PREFIX}${userId}`, idx);
    }
  }

  public setCachedDecrypted(
    userId: string,
    messageIdOrClientId: string,
    payload: E2eeEnvelopePayload,
    version?: string,
    conversationId?: string
  ): void {
    const cache = loadJson<Record<string, E2eeEnvelopePayload>>(`${STORAGE_DECRYPTED_CACHE_PREFIX}${userId}`, {});
    cache[messageIdOrClientId] = payload;
    if (version) {
      cache[`${messageIdOrClientId}@${version}`] = payload;
    }
    saveJson(`${STORAGE_DECRYPTED_CACHE_PREFIX}${userId}`, cache);
    if (conversationId) {
      this.recordConvMessageKey(userId, conversationId, messageIdOrClientId);
    }
    if (this.boundApi) {
      this.scheduleVaultSync(this.boundApi, userId);
    }
  }

  public getCachedMediaUrlsForConversation(userId: string, conversationId: string): string[] {
    const idx = loadJson<Record<string, string[]>>(`${STORAGE_CONV_INDEX_PREFIX}${userId}`, {});
    const keys = idx[conversationId] || [];
    if (!keys.length) return [];
    const keySet = new Set(keys);
    const cache = loadJson<Record<string, E2eeEnvelopePayload>>(`${STORAGE_DECRYPTED_CACHE_PREFIX}${userId}`, {});
    const urls = new Set<string>();
    for (const entryKey of Object.keys(cache)) {
      const baseKey = entryKey.split('@')[0];
      if (keySet.has(entryKey) || keySet.has(baseKey)) {
        const entry = cache[entryKey];
        if (entry?.media?.url) urls.add(entry.media.url);
      }
    }
    return Array.from(urls);
  }

  public clearCachedConversation(userId: string, conversationId: string): string[] {
    const idx = loadJson<Record<string, string[]>>(`${STORAGE_CONV_INDEX_PREFIX}${userId}`, {});
    const keys = idx[conversationId] || [];
    const urls = this.getCachedMediaUrlsForConversation(userId, conversationId);
    if (keys.length) {
      this.clearCachedDecryptedMessages(userId, keys);
      delete idx[conversationId];
      saveJson(`${STORAGE_CONV_INDEX_PREFIX}${userId}`, idx);
    }
    return urls;
  }

  public clearCachedDecryptedMessages(userId: string, keys: string[]): void {
    if (!keys.length) return;
    const keySet = new Set(keys);
    const cache = loadJson<Record<string, E2eeEnvelopePayload>>(`${STORAGE_DECRYPTED_CACHE_PREFIX}${userId}`, {});
    let changed = false;
    for (const entryKey of Object.keys(cache)) {
      const baseKey = entryKey.split('@')[0];
      if (keySet.has(entryKey) || keySet.has(baseKey)) {
        const entry = cache[entryKey];
        if (entry?.media) {
          const blobKey = `${entry.media.url}:${entry.media.ciphertextSha256B64}`;
          const objUrl = this.decryptedBlobCache.get(blobKey);
          if (objUrl) {
            URL.revokeObjectURL(objUrl);
            this.decryptedBlobCache.delete(blobKey);
          }
        }
        delete cache[entryKey];
        changed = true;
      }
    }
    if (changed) {
      saveJson(`${STORAGE_DECRYPTED_CACHE_PREFIX}${userId}`, cache);
    }
  }

  async encryptMessageForConversation(
    api: MessengerApiClient,
    userId: string,
    conversationId: string,
    conversationType: ConversationType,
    payload: Omit<E2eeEnvelopePayload, 'v' | 'senderKeyDistribution'>
  ): Promise<{
    senderDeviceId: string;
    envelopes: any[];
    localPayload: E2eeEnvelopePayload;
  }> {
    const localBundle = await this.ensureDeviceRegistered(api, userId);
    const bundlesRes = await api.getGroupPreKeyBundles(conversationId);
    const remoteBundles: RemotePreKeyBundle[] = (bundlesRes.data || []).filter(
      (b: RemotePreKeyBundle) => b.deviceId !== localBundle.deviceId
    );

    const sessions = this.getSessions(userId);
    const envelopes: any[] = [];
    const basePayload: E2eeEnvelopePayload = { v: 1, ...payload };

    if (conversationType === ConversationType.GROUP && remoteBundles.length > 0) {
      const senderKeys = this.getLocalSenderKeys(userId);
      let sk = senderKeys[conversationId];
      let isNewSenderKey = false;
      if (!sk) {
        sk = createGroupSenderKey(conversationId, userId, localBundle.deviceId);
        isNewSenderKey = true;
      }

      const dist = exportSenderKeyDistribution(sk);
      const groupEnc = senderKeyEncrypt(sk, JSON.stringify(basePayload), conversationId);
      senderKeys[conversationId] = groupEnc.state;
      this.saveLocalSenderKeys(userId, senderKeys);

      // Deliver pairwise Double Ratchet envelopes (embedding SenderKeyDistribution when needed)
      for (const remote of remoteBundles) {
        let sess = sessions[remote.deviceId];
        if (!sess) {
          const init = initX3dhSession(localBundle, remote);
          sess = init.session;
        }
        const pairwisePayload: E2eeEnvelopePayload = {
          ...basePayload,
          senderKeyDistribution: isNewSenderKey ? dist : dist,
        };
        const aad = `${conversationId}:${localBundle.deviceId}:${remote.deviceId}`;
        const enc = ratchetEncrypt(sess, JSON.stringify(pairwisePayload), aad);
        sessions[remote.deviceId] = enc.session;

        envelopes.push({
          recipientUserId: remote.userId,
          recipientDeviceId: remote.deviceId,
          ciphertext: enc.ciphertextB64,
          nonce: enc.nonceB64,
          dhPublicKey: enc.header.dhPublicKeyB64,
          pn: enc.header.pn,
          n: enc.header.n,
          x3dhHeader: enc.header.x3dh || null,
          senderKeyId: groupEnc.keyId,
          senderKeyIteration: groupEnc.iteration,
          senderKeySignature: groupEnc.signatureB64,
        });
      }
    } else {
      for (const remote of remoteBundles) {
        let sess = sessions[remote.deviceId];
        if (!sess) {
          const init = initX3dhSession(localBundle, remote);
          sess = init.session;
        }
        const aad = `${conversationId}:${localBundle.deviceId}:${remote.deviceId}`;
        const enc = ratchetEncrypt(sess, JSON.stringify(basePayload), aad);
        sessions[remote.deviceId] = enc.session;

        envelopes.push({
          recipientUserId: remote.userId,
          recipientDeviceId: remote.deviceId,
          ciphertext: enc.ciphertextB64,
          nonce: enc.nonceB64,
          dhPublicKey: enc.header.dhPublicKeyB64,
          pn: enc.header.pn,
          n: enc.header.n,
          x3dhHeader: enc.header.x3dh || null,
        });
      }
    }

    // Seal a stateless X3DH self-envelope whenever peer/device encryption ran so future logins can also decrypt
    if (remoteBundles.length > 0) {
      const selfRemote = buildSelfRemoteBundle(localBundle, userId);
      const selfInit = initX3dhSession(localBundle, selfRemote);
      const selfAad = `${conversationId}:${localBundle.deviceId}:${localBundle.deviceId}`;
      const selfEnc = ratchetEncrypt(selfInit.session, JSON.stringify(basePayload), selfAad);
      envelopes.push({
        recipientUserId: userId,
        recipientDeviceId: localBundle.deviceId,
        ciphertext: selfEnc.ciphertextB64,
        nonce: selfEnc.nonceB64,
        dhPublicKey: selfEnc.header.dhPublicKeyB64,
        pn: selfEnc.header.pn,
        n: selfEnc.header.n,
        x3dhHeader: selfEnc.header.x3dh || null,
      });
    }

    this.saveSessions(userId, sessions);
    this.scheduleVaultSync(api, userId);
    return {
      senderDeviceId: localBundle.deviceId,
      envelopes,
      localPayload: basePayload,
    };
  }

  decryptMessage(userId: string, msg: Message): E2eeEnvelopePayload {
    const versionKey = msg.updatedAt ? `${msg.id}@${msg.updatedAt}` : null;
    const cache = loadJson<Record<string, E2eeEnvelopePayload>>(`${STORAGE_DECRYPTED_CACHE_PREFIX}${userId}`, {});
    const versionedHit = versionKey ? cache[versionKey] : null;
    if (versionedHit) {
      return versionedHit;
    }

    const legacyHit = !msg.isEdited
      ? cache[msg.id] || (msg.clientGeneratedId ? cache[msg.clientGeneratedId] : null)
      : null;

    if (!msg.isEncrypted) {
      if (legacyHit) {
        return legacyHit;
      }
      return { v: 1, text: msg.content, replyToId: msg.replyToId || null };
    }

    if (legacyHit) {
      return legacyHit;
    }

    const localBundle = this.getLocalBundle(userId);
    if (!localBundle) {
      return { v: 1, text: '🔒 Encrypted message (register device keys to view)' };
    }

    const candidateBundles = [localBundle, ...this.getArchivedBundles(userId)];
    let matchedBundle: LocalDeviceKeyBundle | undefined;
    let envForDevice: any;
    for (const bundle of candidateBundles) {
      const match = (msg.envelopes || []).find((e) => e.recipientDeviceId === bundle.deviceId);
      if (match) {
        matchedBundle = bundle;
        envForDevice = match;
        break;
      }
    }

    if (!envForDevice || !matchedBundle) {
      if (msg.senderId === userId) {
        return { v: 1, text: '🔒 Sent from another device' };
      }
      return { v: 1, text: '🔒 Encrypted for another device' };
    }

    const isPrimaryBundle = matchedBundle.deviceId === localBundle.deviceId;
    const syncSenderDeviceId = (envForDevice.x3dhHeader as any)?.syncSenderDeviceId as string | undefined;
    const isStatelessSelfEnvelope =
      Boolean(envForDevice.x3dhHeader) &&
      !syncSenderDeviceId &&
      msg.senderDeviceId === matchedBundle.deviceId;

    try {
      const senderDeviceKey = syncSenderDeviceId || msg.senderDeviceId || `sender_${msg.senderId}`;
      const aad = `${msg.conversationId}:${senderDeviceKey}:${matchedBundle.deviceId}`;

      // Stateless X3DH envelopes (live key-sync or self-envelopes) decrypt directly without mutating ratchet chains
      if ((syncSenderDeviceId || isStatelessSelfEnvelope) && envForDevice.x3dhHeader && envForDevice.dhPublicKey) {
        const transientSess = acceptX3dhSession(matchedBundle, senderDeviceKey, envForDevice.x3dhHeader);
        const dec = ratchetDecrypt(
          transientSess,
          {
            dhPublicKeyB64: envForDevice.dhPublicKey,
            pn: envForDevice.pn ?? 0,
            n: envForDevice.n ?? 0,
            x3dh: envForDevice.x3dhHeader || null,
          },
          envForDevice.ciphertext,
          envForDevice.nonce,
          aad
        );
        const parsed = JSON.parse(dec.plaintext) as E2eeEnvelopePayload;
        this.setCachedDecrypted(userId, msg.id, parsed, msg.updatedAt, msg.conversationId);
        return parsed;
      }

      const sessions = isPrimaryBundle
        ? this.getSessions(userId)
        : loadJson<Record<string, DoubleRatchetSessionState>>(
            `${STORAGE_ARCHIVED_SESSIONS_PREFIX}${userId}`,
            {}
          );
      const sessionKey = isPrimaryBundle ? senderDeviceKey : `${matchedBundle.deviceId}:${senderDeviceKey}`;
      let sess = sessions[sessionKey];

      if (!sess && envForDevice.x3dhHeader) {
        sess = acceptX3dhSession(matchedBundle, senderDeviceKey, envForDevice.x3dhHeader);
      }

      if (sess && envForDevice.dhPublicKey) {
        let dec: { session: DoubleRatchetSessionState; plaintext: string };
        try {
          dec = ratchetDecrypt(
            sess,
            {
              dhPublicKeyB64: envForDevice.dhPublicKey,
              pn: envForDevice.pn ?? 0,
              n: envForDevice.n ?? 0,
              x3dh: envForDevice.x3dhHeader || null,
            },
            envForDevice.ciphertext,
            envForDevice.nonce,
            aad
          );
        } catch (firstErr) {
          if (envForDevice.x3dhHeader) {
            const freshSess = acceptX3dhSession(matchedBundle, senderDeviceKey, envForDevice.x3dhHeader);
            dec = ratchetDecrypt(
              freshSess,
              {
                dhPublicKeyB64: envForDevice.dhPublicKey,
                pn: envForDevice.pn ?? 0,
                n: envForDevice.n ?? 0,
                x3dh: envForDevice.x3dhHeader || null,
              },
              envForDevice.ciphertext,
              envForDevice.nonce,
              aad
            );
          } else {
            throw firstErr;
          }
        }
        sessions[sessionKey] = dec.session;
        if (isPrimaryBundle) {
          this.saveSessions(userId, sessions);
        } else {
          saveJson(`${STORAGE_ARCHIVED_SESSIONS_PREFIX}${userId}`, sessions);
        }

        const parsed = JSON.parse(dec.plaintext) as E2eeEnvelopePayload;
        if (parsed.senderKeyDistribution) {
          const remoteSks = this.getRemoteSenderKeys(userId);
          remoteSks[`${msg.conversationId}:${senderDeviceKey}`] = parsed.senderKeyDistribution;
          this.saveRemoteSenderKeys(userId, remoteSks);
        }
        this.setCachedDecrypted(userId, msg.id, parsed, msg.updatedAt, msg.conversationId);
        return parsed;
      }

      if (envForDevice.senderKeyId != null && envForDevice.senderKeyIteration != null && envForDevice.senderKeySignature) {
        const remoteSks = this.getRemoteSenderKeys(userId);
        const remoteSk = remoteSks[`${msg.conversationId}:${senderDeviceKey}`];
        if (remoteSk) {
          const dec = senderKeyDecrypt(
            remoteSk,
            envForDevice.senderKeyId,
            envForDevice.senderKeyIteration,
            envForDevice.ciphertext,
            envForDevice.nonce,
            envForDevice.senderKeySignature,
            msg.conversationId
          );
          remoteSks[`${msg.conversationId}:${senderDeviceKey}`] = dec.state;
          this.saveRemoteSenderKeys(userId, remoteSks);
          const parsed = JSON.parse(dec.plaintext) as E2eeEnvelopePayload;
          this.setCachedDecrypted(userId, msg.id, parsed, msg.updatedAt, msg.conversationId);
          return parsed;
        }
      }
    } catch (err) {
      console.warn('Decryption warning for message', msg.id, err);
    }

    return { v: 1, text: '🔒 Unable to decrypt message on this device' };
  }

  /**
   * Decrypts a list of messages in chronological order so initial X3DH packets (n=0) are
   * always processed before subsequent Double Ratchet messages from the same sender.
   */
  decryptMessagesChronologically(userId: string, messages: Message[]): Map<string, E2eeEnvelopePayload> {
    const map = new Map<string, E2eeEnvelopePayload>();
    const ordered = [...messages].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    for (const m of ordered) {
      map.set(m.id, this.decryptMessage(userId, m));
    }
    return map;
  }

  /**
   * Responds to an online peer's or own other device's E2EE key-sync request by sealing
   * locally known decrypted message/media payloads for the requester's target bundle.
   */
  async fulfillKeySyncRequest(
    api: MessengerApiClient,
    userId: string,
    req: {
      conversationId: string;
      requesterUserId: string;
      targetDeviceId: string;
      targetBundle: RemotePreKeyBundle;
      messageIds: string[];
    }
  ): Promise<number> {
    const localBundle = this.getLocalBundle(userId);
    if (!localBundle || !req.targetBundle || req.targetDeviceId === localBundle.deviceId) {
      return 0;
    }

    const cache = loadJson<Record<string, E2eeEnvelopePayload>>(
      `${STORAGE_DECRYPTED_CACHE_PREFIX}${userId}`,
      {}
    );
    const envelopes: any[] = [];

    for (const msgId of req.messageIds) {
      const payload = cache[msgId];
      if (!payload) continue;
      try {
        const init = initX3dhSession(localBundle, req.targetBundle);
        const aad = `${req.conversationId}:${localBundle.deviceId}:${req.targetBundle.deviceId}`;
        const enc = ratchetEncrypt(init.session, JSON.stringify(payload), aad);
        envelopes.push({
          messageId: msgId,
          recipientUserId: req.requesterUserId,
          recipientDeviceId: req.targetBundle.deviceId,
          senderDeviceId: localBundle.deviceId,
          ciphertext: enc.ciphertextB64,
          nonce: enc.nonceB64,
          dhPublicKey: enc.header.dhPublicKeyB64,
          pn: enc.header.pn,
          n: enc.header.n,
          x3dhHeader: enc.header.x3dh
            ? { ...enc.header.x3dh, syncSenderDeviceId: localBundle.deviceId }
            : null,
        });
      } catch {}
    }

    if (envelopes.length === 0) return 0;
    const res = await api.syncEnvelopes({ conversationId: req.conversationId, envelopes });
    return res?.data?.syncedCount ?? 0;
  }

  async hasRemotePeerDevices(
    api: MessengerApiClient,
    userId: string,
    conversationId: string
  ): Promise<boolean> {
    try {
      const localBundle = await this.ensureDeviceRegistered(api, userId);
      const res = await api.getGroupPreKeyBundles(conversationId);
      const bundles: RemotePreKeyBundle[] = res.data || [];
      return bundles.some((b: RemotePreKeyBundle) => b.deviceId !== localBundle.deviceId);
    } catch {
      return false;
    }
  }

  async uploadPlainMedia(
    api: MessengerApiClient,
    file: Blob,
    fileName: string,
    mimeType: string,
    onProgress?: (pct: number) => void,
    signal?: AbortSignal,
    conversationId?: string
  ): Promise<{ url: string; fileName: string; fileSize: number; mimeType: string }> {
    const formData = new FormData();
    formData.append('file', file, fileName);
    formData.append('isEncrypted', 'false');
    formData.append('originalName', fileName);
    formData.append('mimeType', mimeType);
    if (conversationId) {
      formData.append('conversationId', conversationId);
    }

    const res = await api.http.post('/media/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      signal,
      onUploadProgress: (evt) => {
        if (onProgress && evt.total) {
          onProgress(Math.round((evt.loaded * 100) / evt.total));
        }
      },
    });

    const uploaded = res.data?.data;
    return {
      url: uploaded?.url,
      fileName: uploaded?.fileName || fileName,
      fileSize: uploaded?.fileSize ?? file.size,
      mimeType: uploaded?.mimeType || mimeType,
    };
  }

  async encryptAndUploadMedia(
    api: MessengerApiClient,
    file: Blob,
    fileName: string,
    mimeType: string,
    onProgress?: (pct: number) => void,
    signal?: AbortSignal,
    conversationId?: string
  ): Promise<DecryptedMediaPointer> {
    const rawBuf = new Uint8Array(await file.arrayBuffer());
    const { ciphertext, mediaKeyB64, ivB64, ciphertextSha256B64 } = encryptAttachmentBytes(rawBuf);

    const encBlob = new Blob([ciphertext.slice().buffer], { type: 'application/octet-stream' });
    const formData = new FormData();
    formData.append('file', encBlob, `${fileName}.enc`);
    formData.append('isEncrypted', 'true');
    formData.append('ciphertextSha256', ciphertextSha256B64);
    formData.append('originalName', fileName);
    formData.append('mimeType', mimeType);
    if (conversationId) {
      formData.append('conversationId', conversationId);
    }

    const res = await api.http.post('/media/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      signal,
      onUploadProgress: (evt) => {
        if (onProgress && evt.total) {
          onProgress(Math.round((evt.loaded * 100) / evt.total));
        }
      },
    });

    const uploaded = res.data?.data;
    return {
      mediaId: uploaded?.mediaId,
      url: uploaded?.url,
      fileName,
      mimeType,
      fileSize: rawBuf.length,
      mediaKeyB64,
      ivB64,
      ciphertextSha256B64,
    };
  }

  async fetchAndDecryptMediaUrl(
    apiBaseUrl: string,
    pointer: DecryptedMediaPointer,
    onProgress?: (pct: number) => void,
    signal?: AbortSignal
  ): Promise<string> {
    const cacheKey = `${pointer.url}:${pointer.ciphertextSha256B64}`;
    const existing = this.decryptedBlobCache.get(cacheKey);
    if (existing) return existing;

    const origin = apiBaseUrl.replace(/\/api\/v1\/?$/, '');
    const fullUrl = pointer.url.startsWith('http') ? pointer.url : `${origin}${pointer.url}`;

    const resp = await fetch(fullUrl, { signal });
    if (!resp.ok) throw new Error('Failed to download encrypted media');

    const total = Number(resp.headers.get('content-length') || 0);
    let cipherBytes: Uint8Array;

    if (resp.body && total > 0 && onProgress) {
      const reader = resp.body.getReader();
      const chunks: Uint8Array[] = [];
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.length;
          onProgress(Math.min(100, Math.round((received * 100) / total)));
        }
      }
      cipherBytes = new Uint8Array(received);
      let offset = 0;
      for (const c of chunks) {
        cipherBytes.set(c, offset);
        offset += c.length;
      }
    } else {
      cipherBytes = new Uint8Array(await resp.arrayBuffer());
      onProgress?.(100);
    }

    const plainBytes = decryptAttachmentBytes(
      cipherBytes,
      pointer.mediaKeyB64,
      pointer.ivB64,
      pointer.ciphertextSha256B64
    );

    const objectUrl = URL.createObjectURL(
      new Blob([plainBytes.slice().buffer], { type: pointer.mimeType || 'application/octet-stream' })
    );
    this.decryptedBlobCache.set(cacheKey, objectUrl);
    return objectUrl;
  }

  async getSafetyNumber(api: MessengerApiClient, userId: string, peerUserId: string): Promise<string | null> {
    const localBundle = this.getLocalBundle(userId);
    if (!localBundle) return null;
    try {
      const res = await api.getUserPreKeyBundles(peerUserId);
      const first = res.data?.[0];
      if (!first) return null;
      return computeSafetyNumber(localBundle.identityDhPublicKeyB64, first.identityDhPublicKeyB64);
    } catch {
      return null;
    }
  }

  getLocalDeviceId(userId: string): string | undefined {
    try {
      return this.getLocalBundle(userId)?.deviceId;
    } catch {
      return undefined;
    }
  }

  /**
   * Generates a fresh per-call media key, encrypts it individually per active device of all
   * authorized call participants + self, and publishes encrypted envelopes to Express.
   */
  async createAndPublishCallKey(
    api: MessengerApiClient,
    localUserId: string,
    callId: string,
    epoch: number,
    participantUserIds: string[],
    reason = 'CALL_KEY_EXCHANGE'
  ): Promise<{ callKeyB64: string; epoch: number; deviceCount: number }> {
    const localBundle = await this.ensureDeviceRegistered(api, localUserId);
    const callKeyB64 = generateCallMediaKey();
    const uniqueUsers = Array.from(new Set([localUserId, ...participantUserIds.filter(Boolean)]));

    const targetBundles: RemotePreKeyBundle[] = [];
    const seenDevices = new Set<string>();
    targetBundles.push(buildSelfRemoteBundle(localBundle, localUserId));
    seenDevices.add(`${localUserId}:${localBundle.deviceId}`);

    for (const targetUid of uniqueUsers) {
      try {
        const res = await api.getUserPreKeyBundles(targetUid);
        const list = Array.isArray(res.data) ? res.data : [];
        for (const b of list) {
          const key = `${targetUid}:${b.deviceId}`;
          if (!seenDevices.has(key)) {
            seenDevices.add(key);
            targetBundles.push({ ...b, userId: targetUid });
          }
        }
      } catch {}
    }

    const envelopes = targetBundles.map((remoteBundle) =>
      encryptCallKeyForDevice(callKeyB64, callId, epoch, localBundle, remoteBundle)
    );

    await api.publishCallKeys(callId, {
      epoch,
      senderDeviceId: localBundle.deviceId,
      algorithm: 'AES-256-GCM-X3DH',
      reason,
      envelopes,
    });

    return { callKeyB64, epoch, deviceCount: envelopes.length };
  }

  async retrieveCallMediaKey(
    api: MessengerApiClient,
    localUserId: string,
    callId: string,
    epoch?: number
  ): Promise<{ callKeyB64: string; epoch: number } | null> {
    const localBundle = await this.ensureDeviceRegistered(api, localUserId);
    const res = await api.getCallKeys(callId, localBundle.deviceId, epoch);
    const envelopes = res.data?.envelopes || [];
    for (const env of envelopes) {
      try {
        return decryptCallKeyFromEnvelope(env, callId, localBundle);
      } catch {
        const archived = this.getArchivedBundles(localUserId);
        for (const arch of archived) {
          if (arch.deviceId === env.recipientDeviceId) {
            try {
              return decryptCallKeyFromEnvelope(env, callId, arch);
            } catch {}
          }
        }
      }
    }
    return null;
  }
}

export const webE2ee = new WebE2eeManager();
