import 'react-native-get-random-values';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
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

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
import { MessengerApiClient } from '@messenger/api-client';

const DEVICE_ID_KEY = 'zookd_mobile_device_id';
const BUNDLE_KEY_PREFIX = 'zookd_mobile_bundle_';
const ARCHIVED_BUNDLES_PREFIX = 'zookd_mobile_archived_';
const VAULT_KEY_PREFIX = 'zookd_mobile_vault_';
const SESSIONS_KEY_PREFIX = 'zookd_mobile_sessions_';
const ARCHIVED_SESSIONS_PREFIX = 'zookd_mobile_arch_sess_';
const LOCAL_SK_PREFIX = 'zookd_mobile_local_sk_';
const REMOTE_SK_PREFIX = 'zookd_mobile_remote_sk_';
const CACHE_KEY_PREFIX = 'zookd_mobile_msg_payload_cache_';
const CONV_INDEX_KEY_PREFIX = 'zookd_mobile_conv_index_';

const SECURE_STORE_CHUNK_SIZE = 1800;
const memJsonCache = new Map<string, any>();
const MAX_DECRYPTED_CACHE_ENTRIES = 400;

async function getStorageItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  }
  try {
    const raw = await SecureStore.getItemAsync(key);
    if (!raw) return null;
    if (raw.startsWith('{"__chunked":true,"count":')) {
      try {
        const meta = JSON.parse(raw) as { __chunked?: boolean; count?: number };
        if (meta.__chunked && typeof meta.count === 'number') {
          const parts: string[] = [];
          for (let i = 0; i < meta.count; i++) {
            const chunk = await SecureStore.getItemAsync(`${key}.part.${i}`);
            if (chunk == null) return null;
            parts.push(chunk);
          }
          return parts.join('');
        }
      } catch {}
    }
    return raw;
  } catch {
    return null;
  }
}

async function setStorageItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
    } catch {}
    return;
  }
  try {
    if (value.length <= SECURE_STORE_CHUNK_SIZE) {
      await SecureStore.setItemAsync(key, value);
      return;
    }
    let count = 0;
    for (let start = 0; start < value.length; count++) {
      let end = Math.min(start + SECURE_STORE_CHUNK_SIZE, value.length);
      const lastCodeUnit = value.charCodeAt(end - 1);
      if (end < value.length && lastCodeUnit >= 0xd800 && lastCodeUnit <= 0xdbff) {
        end--;
      }
      await SecureStore.setItemAsync(`${key}.part.${count}`, value.slice(start, end));
      start = end;
    }
    await SecureStore.setItemAsync(key, JSON.stringify({ __chunked: true, count }));
  } catch {}
}

async function getSecureJson<T>(key: string, fallback: T): Promise<T> {
  if (memJsonCache.has(key)) {
    return memJsonCache.get(key) as T;
  }
  try {
    const raw = await getStorageItem(key);
    const parsed = raw ? (JSON.parse(raw) as T) : fallback;
    if (raw) {
      memJsonCache.set(key, parsed);
    }
    return parsed;
  } catch {
    return fallback;
  }
}

async function setSecureJson(key: string, value: any): Promise<void> {
  memJsonCache.set(key, value);
  try {
    await setStorageItem(key, JSON.stringify(value));
  } catch {}
}

export interface MobilePickedFile {
  uri?: string;
  file?: Blob;
  name: string;
  mimeType: string;
  size?: number;
}

export class MobileE2eeManager {
  private decryptedUriCache = new Map<string, string>();
  private registeredSessionSet = new Set<string>();
  private boundApi: MessengerApiClient | null = null;
  private vaultSyncTimers = new Map<string, ReturnType<typeof setTimeout>>();

  private async getArchivedBundles(userId: string): Promise<LocalDeviceKeyBundle[]> {
    return getSecureJson<LocalDeviceKeyBundle[]>(`${ARCHIVED_BUNDLES_PREFIX}${userId}`, []);
  }

  private async saveArchivedBundles(userId: string, bundles: LocalDeviceKeyBundle[]): Promise<void> {
    const seen = new Set<string>();
    const deduped: LocalDeviceKeyBundle[] = [];
    for (const b of bundles) {
      if (b?.deviceId && !seen.has(b.deviceId)) {
        seen.add(b.deviceId);
        deduped.push(b);
      }
    }
    await setSecureJson(`${ARCHIVED_BUNDLES_PREFIX}${userId}`, deduped.slice(0, 15));
  }

  async hasVaultKey(userId: string): Promise<boolean> {
    const vk = await getSecureJson<{ vaultKeyB64: string; saltB64: string } | null>(
      `${VAULT_KEY_PREFIX}${userId}`,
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
    let bundle = await getSecureJson<LocalDeviceKeyBundle | null>(`${BUNDLE_KEY_PREFIX}${userId}`, null);
    let createdNew = false;
    if (!bundle) {
      let deviceId = await getStorageItem(`${DEVICE_ID_KEY}_${userId}`);
      if (!deviceId) {
        deviceId = `${Platform.OS}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        await setStorageItem(`${DEVICE_ID_KEY}_${userId}`, deviceId);
      }
      bundle = generateDeviceKeyBundle(deviceId, 20, 1);
      await setSecureJson(`${BUNDLE_KEY_PREFIX}${userId}`, bundle);
      createdNew = true;
    }

    const sessionKey = `${userId}:${bundle.deviceId}`;
    if (force || createdNew || !this.registeredSessionSet.has(sessionKey)) {
      const regRes = await api.registerDevice({
        deviceId: bundle.deviceId,
        deviceName:
          Platform.OS === 'web'
            ? 'Mobile Web Preview'
            : Platform.OS === 'ios'
            ? 'iOS Device'
            : 'Android Device',
        platform: Platform.OS === 'web' ? 'web' : Platform.OS === 'ios' ? 'ios' : 'android',
        registrationId: bundle.registrationId,
        identityDhPublicKey: bundle.identityDhPublicKeyB64,
        identitySigningPublicKey: bundle.identitySigningPublicKeyB64,
        signedPreKeyId: bundle.signedPreKeyId,
        signedPreKeyPublic: bundle.signedPreKeyPublicB64,
        signedPreKeySignature: bundle.signedPreKeySignatureB64,
        oneTimePreKeys: bundle.oneTimePreKeys.map((k) => ({ keyId: k.keyId, publicKey: k.publicKeyB64 })),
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
        await setSecureJson(`${BUNDLE_KEY_PREFIX}${userId}`, bundle);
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

  async restoreOrSyncWithPassword(
    api: MessengerApiClient,
    userId: string,
    password: string
  ): Promise<{ restoredCount: number }> {
    this.boundApi = api;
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
          await setSecureJson(`${VAULT_KEY_PREFIX}${userId}`, {
            vaultKeyB64,
            saltB64: backup.keyBackupSalt,
          });

          const localBundle = await this.ensureDeviceRegistered(api, userId);
          const importedBundles = [payload.primaryBundle, ...(payload.archivedBundles || [])].filter(
            (b) => b && b.deviceId && b.deviceId !== localBundle.deviceId
          );
          const existingArchived = await this.getArchivedBundles(userId);
          await this.saveArchivedBundles(userId, [...existingArchived, ...importedBundles]);

          if (payload.senderKeys) {
            const curLocalSk = await getSecureJson<Record<string, SenderKeyState>>(
              `${LOCAL_SK_PREFIX}${userId}`,
              {}
            );
            const mergedSk = { ...curLocalSk };
            for (const [convId, byDev] of Object.entries(payload.senderKeys)) {
              const firstKey = Object.values(byDev)[0];
              if (firstKey && !mergedSk[convId]) {
                mergedSk[convId] = firstKey;
              }
            }
            await setSecureJson(`${LOCAL_SK_PREFIX}${userId}`, mergedSk);
          }

          if (payload.remoteSenderKeys) {
            const curRemoteSk = await getSecureJson<Record<string, SenderKeyDistributionPayload>>(
              `${REMOTE_SK_PREFIX}${userId}`,
              {}
            );
            await setSecureJson(`${REMOTE_SK_PREFIX}${userId}`, {
              ...payload.remoteSenderKeys,
              ...curRemoteSk,
            });
          }

          if (payload.decryptedMessages) {
            const cacheKey = `${CACHE_KEY_PREFIX}${userId}`;
            const cache = {
              ...(await getSecureJson<Record<string, E2eeEnvelopePayload>>(cacheKey, {})),
            };
            for (const [msgKey, entry] of Object.entries(payload.decryptedMessages)) {
              if (!cache[msgKey] && entry) {
                cache[msgKey] = { v: 1, text: entry.text, media: entry.media ?? null };
                restoredCount += 1;
              }
            }
            await setSecureJson(cacheKey, cache);
          }

          await this.uploadVaultBackup(api, userId);
          return { restoredCount: restoredCount + importedBundles.length };
        } catch {
          // Backup encrypted with an older password; re-anchor with new password below
        }
      }

      await this.ensureDeviceRegistered(api, userId);
      const { vaultKeyB64, saltB64 } = deriveBackupVaultKey(password);
      await setSecureJson(`${VAULT_KEY_PREFIX}${userId}`, { vaultKeyB64, saltB64 });
      await this.uploadVaultBackup(api, userId);
    } catch {}
    return { restoredCount };
  }

  private async uploadVaultBackup(api: MessengerApiClient, userId: string): Promise<void> {
    const vk = await getSecureJson<{ vaultKeyB64: string; saltB64: string } | null>(
      `${VAULT_KEY_PREFIX}${userId}`,
      null
    );
    const localBundle = await getSecureJson<LocalDeviceKeyBundle | null>(`${BUNDLE_KEY_PREFIX}${userId}`, null);
    if (!vk?.vaultKeyB64 || !vk?.saltB64 || !localBundle) return;

    const localSk = await getSecureJson<Record<string, SenderKeyState>>(`${LOCAL_SK_PREFIX}${userId}`, {});
    const senderKeysByConv: Record<string, Record<string, SenderKeyState>> = {};
    for (const [convId, sk] of Object.entries(localSk)) {
      senderKeysByConv[convId] = { [sk.senderDeviceId]: sk };
    }

    const cache = await getSecureJson<Record<string, E2eeEnvelopePayload>>(`${CACHE_KEY_PREFIX}${userId}`, {});
    const decryptedMessages: E2eeKeyBackupPayload['decryptedMessages'] = {};
    for (const [k, val] of Object.entries(cache).slice(-MAX_DECRYPTED_CACHE_ENTRIES)) {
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
      archivedBundles: await this.getArchivedBundles(userId),
      senderKeys: senderKeysByConv,
      remoteSenderKeys: await getSecureJson<Record<string, SenderKeyDistributionPayload>>(
        `${REMOTE_SK_PREFIX}${userId}`,
        {}
      ),
      decryptedMessages,
    };

    const envelope = encryptE2eeKeyBackupWithKey(payload, vk.vaultKeyB64, vk.saltB64);
    await api.upsertKeyBackup(envelope);
  }

  scheduleVaultSync(api: MessengerApiClient, userId: string): void {
    const prev = this.vaultSyncTimers.get(userId);
    if (prev) clearTimeout(prev);
    const timer = setTimeout(async () => {
      this.vaultSyncTimers.delete(userId);
      if (await this.hasVaultKey(userId)) {
        this.uploadVaultBackup(api, userId).catch(() => {});
      }
    }, 2500);
    this.vaultSyncTimers.set(userId, timer);
  }

  private async recordConvMessageKey(userId: string, conversationId: string, key: string): Promise<void> {
    const idxKey = `${CONV_INDEX_KEY_PREFIX}${userId}`;
    const idx = { ...(await getSecureJson<Record<string, string[]>>(idxKey, {})) };
    const arr = idx[conversationId] || [];
    if (!arr.includes(key)) {
      idx[conversationId] = [...arr, key];
      await setSecureJson(idxKey, idx);
    }
  }

  async setCachedDecrypted(
    userId: string,
    messageIdOrClientId: string,
    payload: E2eeEnvelopePayload,
    version?: string,
    conversationId?: string
  ): Promise<void> {
    const cacheKey = `${CACHE_KEY_PREFIX}${userId}`;
    const cache = {
      ...(await getSecureJson<Record<string, E2eeEnvelopePayload>>(cacheKey, {})),
    };
    cache[messageIdOrClientId] = payload;
    if (version) {
      cache[`${messageIdOrClientId}@${version}`] = payload;
    }
    const keys = Object.keys(cache);
    if (keys.length > MAX_DECRYPTED_CACHE_ENTRIES) {
      for (const oldKey of keys.slice(0, keys.length - MAX_DECRYPTED_CACHE_ENTRIES)) {
        delete cache[oldKey];
      }
    }
    await setSecureJson(cacheKey, cache);
    if (conversationId) {
      await this.recordConvMessageKey(userId, conversationId, messageIdOrClientId);
    }
    if (this.boundApi) {
      this.scheduleVaultSync(this.boundApi, userId);
    }
  }

  async getCachedMediaUrlsForConversation(userId: string, conversationId: string): Promise<string[]> {
    const idx = await getSecureJson<Record<string, string[]>>(`${CONV_INDEX_KEY_PREFIX}${userId}`, {});
    const keys = idx[conversationId] || [];
    if (!keys.length) return [];
    const keySet = new Set(keys);
    const cache = await getSecureJson<Record<string, E2eeEnvelopePayload>>(`${CACHE_KEY_PREFIX}${userId}`, {});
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

  async clearCachedConversation(userId: string, conversationId: string): Promise<string[]> {
    const idxKey = `${CONV_INDEX_KEY_PREFIX}${userId}`;
    const idx = { ...(await getSecureJson<Record<string, string[]>>(idxKey, {})) };
    const keys = idx[conversationId] || [];
    const urls = await this.getCachedMediaUrlsForConversation(userId, conversationId);
    if (keys.length) {
      await this.clearCachedDecryptedMessages(userId, keys);
      delete idx[conversationId];
      await setSecureJson(idxKey, idx);
    }
    return urls;
  }

  async clearCachedDecryptedMessages(userId: string, keys: string[]): Promise<void> {
    if (!keys.length) return;
    const keySet = new Set(keys);
    const cacheKey = `${CACHE_KEY_PREFIX}${userId}`;
    const cache = {
      ...(await getSecureJson<Record<string, E2eeEnvelopePayload>>(cacheKey, {})),
    };
    let changed = false;
    for (const entryKey of Object.keys(cache)) {
      const baseKey = entryKey.split('@')[0];
      if (keySet.has(entryKey) || keySet.has(baseKey)) {
        const entry = cache[entryKey];
        if (entry?.media) {
          const blobKey = `${entry.media.url}:${entry.media.ciphertextSha256B64}`;
          this.decryptedUriCache.delete(blobKey);
        }
        delete cache[entryKey];
        changed = true;
      }
    }
    if (changed) {
      await setSecureJson(cacheKey, cache);
    }
  }

  async encryptMessageForConversation(
    api: MessengerApiClient,
    userId: string,
    conversationId: string,
    conversationType: ConversationType,
    payloadInput: Omit<E2eeEnvelopePayload, 'v' | 'senderKeyDistribution'>
  ): Promise<{ senderDeviceId: string; envelopes: any[]; localPayload: E2eeEnvelopePayload }> {
    const localBundle = await this.ensureDeviceRegistered(api, userId);
    const bundlesRes = await api.getGroupPreKeyBundles(conversationId);
    const remoteBundles: RemotePreKeyBundle[] = (bundlesRes.data || []).filter(
      (b: RemotePreKeyBundle) => b.deviceId !== localBundle.deviceId
    );

    const sessions = await getSecureJson<Record<string, DoubleRatchetSessionState>>(
      `${SESSIONS_KEY_PREFIX}${userId}`,
      {}
    );
    const envelopes: any[] = [];
    const basePayload: E2eeEnvelopePayload = { v: 1, ...payloadInput };

    if (conversationType === ConversationType.GROUP && remoteBundles.length > 0) {
      const localSks = await getSecureJson<Record<string, SenderKeyState>>(
        `${LOCAL_SK_PREFIX}${userId}`,
        {}
      );
      let sk = localSks[conversationId];
      if (!sk) {
        sk = createGroupSenderKey(conversationId, userId, localBundle.deviceId, Date.now() % 100000);
      }
      const dist = exportSenderKeyDistribution(sk);
      const groupEnc = senderKeyEncrypt(sk, JSON.stringify(basePayload), conversationId);
      localSks[conversationId] = groupEnc.state;
      await setSecureJson(`${LOCAL_SK_PREFIX}${userId}`, localSks);

      for (const remote of remoteBundles) {
        let sess = sessions[remote.deviceId];
        if (!sess) {
          const init = initX3dhSession(localBundle, remote);
          sess = init.session;
        }
        const pairwisePayload: E2eeEnvelopePayload = {
          ...basePayload,
          senderKeyDistribution: dist,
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

    // Seal a stateless X3DH self-envelope whenever peer/device encryption ran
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

    await setSecureJson(`${SESSIONS_KEY_PREFIX}${userId}`, sessions);
    this.scheduleVaultSync(api, userId);
    return { senderDeviceId: localBundle.deviceId, envelopes, localPayload: basePayload };
  }

  async encryptMessage(
    api: MessengerApiClient,
    userId: string,
    conversationId: string,
    conversationType: ConversationType,
    plaintext: string
  ): Promise<{ senderDeviceId: string; envelopes: any[]; payload: E2eeEnvelopePayload }> {
    const res = await this.encryptMessageForConversation(api, userId, conversationId, conversationType, {
      text: plaintext,
    });
    return {
      senderDeviceId: res.senderDeviceId,
      envelopes: res.envelopes,
      payload: res.localPayload,
    };
  }

  async decryptMessagePayload(userId: string, msg: Message): Promise<E2eeEnvelopePayload> {
    const cache = await getSecureJson<Record<string, E2eeEnvelopePayload>>(
      `${CACHE_KEY_PREFIX}${userId}`,
      {}
    );
    const versionKey = msg.updatedAt ? `${msg.id}@${msg.updatedAt}` : null;
    if (versionKey && cache[versionKey]) {
      return cache[versionKey];
    }

    const legacyHit = !msg.isEdited
      ? cache[msg.id] || (msg.clientGeneratedId ? cache[msg.clientGeneratedId] : null)
      : null;

    if (!msg.isEncrypted) {
      if (legacyHit) return legacyHit;
      return { v: 1, text: msg.content, replyToId: msg.replyToId || null };
    }

    if (legacyHit) return legacyHit;

    const bundle = await getSecureJson<LocalDeviceKeyBundle | null>(`${BUNDLE_KEY_PREFIX}${userId}`, null);
    if (!bundle) {
      return { v: 1, text: '🔒 Encrypted message' };
    }

    const candidateBundles = [bundle, ...(await this.getArchivedBundles(userId))];
    let matchedBundle: LocalDeviceKeyBundle | undefined;
    let env: any;
    for (const cand of candidateBundles) {
      const match = (msg.envelopes || []).find((e) => e.recipientDeviceId === cand.deviceId);
      if (match) {
        matchedBundle = cand;
        env = match;
        break;
      }
    }

    if (!env || !matchedBundle) {
      return {
        v: 1,
        text: msg.senderId === userId ? '🔒 Sent from another device' : '🔒 Encrypted for another device',
      };
    }

    const isPrimaryBundle = matchedBundle.deviceId === bundle.deviceId;
    const syncSenderDeviceId = (env.x3dhHeader as any)?.syncSenderDeviceId as string | undefined;
    const isStatelessSelfEnvelope =
      Boolean(env.x3dhHeader) &&
      !syncSenderDeviceId &&
      msg.senderDeviceId === matchedBundle.deviceId;

    try {
      const senderKey = syncSenderDeviceId || msg.senderDeviceId || `sender_${msg.senderId}`;
      const aad = `${msg.conversationId}:${senderKey}:${matchedBundle.deviceId}`;

      if ((syncSenderDeviceId || isStatelessSelfEnvelope) && env.x3dhHeader && env.dhPublicKey) {
        const transientSess = acceptX3dhSession(matchedBundle, senderKey, env.x3dhHeader);
        const dec = ratchetDecrypt(
          transientSess,
          {
            dhPublicKeyB64: env.dhPublicKey,
            pn: env.pn ?? 0,
            n: env.n ?? 0,
            x3dh: env.x3dhHeader || null,
          },
          env.ciphertext,
          env.nonce,
          aad
        );
        const parsed = JSON.parse(dec.plaintext) as E2eeEnvelopePayload;
        await this.setCachedDecrypted(userId, msg.id, parsed, msg.updatedAt, msg.conversationId);
        return parsed;
      }

      const sessionsKey = isPrimaryBundle ? `${SESSIONS_KEY_PREFIX}${userId}` : `${ARCHIVED_SESSIONS_PREFIX}${userId}`;
      const sessions = await getSecureJson<Record<string, DoubleRatchetSessionState>>(sessionsKey, {});
      const sessionKey = isPrimaryBundle ? senderKey : `${matchedBundle.deviceId}:${senderKey}`;
      let sess = sessions[sessionKey];
      if (!sess && env.x3dhHeader) {
        sess = acceptX3dhSession(matchedBundle, senderKey, env.x3dhHeader);
      }

      if (sess && env.dhPublicKey) {
        let dec: { session: DoubleRatchetSessionState; plaintext: string };
        try {
          dec = ratchetDecrypt(
            sess,
            {
              dhPublicKeyB64: env.dhPublicKey,
              pn: env.pn ?? 0,
              n: env.n ?? 0,
              x3dh: env.x3dhHeader || null,
            },
            env.ciphertext,
            env.nonce,
            aad
          );
        } catch (firstErr) {
          if (env.x3dhHeader) {
            const freshSess = acceptX3dhSession(matchedBundle, senderKey, env.x3dhHeader);
            dec = ratchetDecrypt(
              freshSess,
              {
                dhPublicKeyB64: env.dhPublicKey,
                pn: env.pn ?? 0,
                n: env.n ?? 0,
                x3dh: env.x3dhHeader || null,
              },
              env.ciphertext,
              env.nonce,
              aad
            );
          } else {
            throw firstErr;
          }
        }
        sessions[sessionKey] = dec.session;
        await setSecureJson(sessionsKey, sessions);

        const parsed = JSON.parse(dec.plaintext) as E2eeEnvelopePayload;
        if (parsed.senderKeyDistribution) {
          const remoteSks = await getSecureJson<Record<string, SenderKeyDistributionPayload>>(
            `${REMOTE_SK_PREFIX}${userId}`,
            {}
          );
          remoteSks[`${msg.conversationId}:${senderKey}`] = parsed.senderKeyDistribution;
          await setSecureJson(`${REMOTE_SK_PREFIX}${userId}`, remoteSks);
        }
        await this.setCachedDecrypted(userId, msg.id, parsed, msg.updatedAt, msg.conversationId);
        return parsed;
      }

      if (env.senderKeyId != null && env.senderKeyIteration != null && env.senderKeySignature) {
        const remoteSks = await getSecureJson<Record<string, SenderKeyDistributionPayload>>(
          `${REMOTE_SK_PREFIX}${userId}`,
          {}
        );
        const remoteSk = remoteSks[`${msg.conversationId}:${senderKey}`];
        if (remoteSk) {
          const dec = senderKeyDecrypt(
            remoteSk,
            env.senderKeyId,
            env.senderKeyIteration,
            env.ciphertext,
            env.nonce,
            env.senderKeySignature,
            msg.conversationId
          );
          remoteSks[`${msg.conversationId}:${senderKey}`] = dec.state;
          await setSecureJson(`${REMOTE_SK_PREFIX}${userId}`, remoteSks);
          const parsed = JSON.parse(dec.plaintext) as E2eeEnvelopePayload;
          await this.setCachedDecrypted(userId, msg.id, parsed, msg.updatedAt, msg.conversationId);
          return parsed;
        }
      }
    } catch {}

    return { v: 1, text: '🔒 Unable to decrypt on this device' };
  }

  async decryptConversationMessages(
    userId: string,
    messages: Message[]
  ): Promise<Record<string, E2eeEnvelopePayload>> {
    const next: Record<string, E2eeEnvelopePayload> = {};
    const ordered = [...messages].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    for (const m of ordered) {
      next[m.id] = await this.decryptMessagePayload(userId, m);
    }
    return next;
  }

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
    const localBundle = await getSecureJson<LocalDeviceKeyBundle | null>(`${BUNDLE_KEY_PREFIX}${userId}`, null);
    if (!localBundle || !req.targetBundle || req.targetDeviceId === localBundle.deviceId) {
      return 0;
    }

    const cache = await getSecureJson<Record<string, E2eeEnvelopePayload>>(`${CACHE_KEY_PREFIX}${userId}`, {});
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

  async decryptMessage(userId: string, msg: Message): Promise<string> {
    const payload = await this.decryptMessagePayload(userId, msg);
    return payload.text;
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

  private async readBytes(picked: MobilePickedFile): Promise<Uint8Array> {
    if (picked.file) {
      return new Uint8Array(await picked.file.arrayBuffer());
    }
    if (picked.uri) {
      const resp = await fetch(picked.uri);
      return new Uint8Array(await resp.arrayBuffer());
    }
    throw new Error('No file data available');
  }

  async uploadPlainMedia(
    api: MessengerApiClient,
    picked: MobilePickedFile,
    onProgress?: (pct: number) => void,
    conversationId?: string
  ): Promise<{ url: string; fileName: string; fileSize: number; mimeType: string }> {
    const formData = new FormData();
    if (picked.file) {
      formData.append('file', picked.file, picked.name);
    } else if (picked.uri) {
      formData.append('file', {
        uri: picked.uri,
        name: picked.name,
        type: picked.mimeType || 'application/octet-stream',
      } as any);
    } else {
      throw new Error('No file URI or Blob provided');
    }

    formData.append('isEncrypted', 'false');
    formData.append('originalName', picked.name);
    formData.append('mimeType', picked.mimeType || 'application/octet-stream');
    if (conversationId) {
      formData.append('conversationId', conversationId);
    }

    const res = await api.http.post('/media/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (evt) => {
        if (onProgress && evt.total) {
          onProgress(Math.round((evt.loaded * 100) / evt.total));
        }
      },
    });

    const uploaded = res.data?.data;
    return {
      url: uploaded?.url,
      fileName: uploaded?.fileName || picked.name,
      fileSize: uploaded?.fileSize ?? picked.size ?? picked.file?.size ?? 0,
      mimeType: uploaded?.mimeType || picked.mimeType,
    };
  }

  async encryptAndUploadMedia(
    api: MessengerApiClient,
    picked: MobilePickedFile,
    onProgress?: (pct: number) => void,
    conversationId?: string
  ): Promise<DecryptedMediaPointer> {
    const rawBuf = await this.readBytes(picked);
    const { ciphertext, mediaKeyB64, ivB64, ciphertextSha256B64 } = encryptAttachmentBytes(rawBuf);

    const formData = new FormData();
    if (Platform.OS === 'web') {
      const encBlob = new Blob([ciphertext.slice().buffer], { type: 'application/octet-stream' });
      formData.append('file', encBlob, `${picked.name}.enc`);
    } else {
      const dataUri = `data:application/octet-stream;base64,${bytesToBase64(ciphertext)}`;
      formData.append('file', {
        uri: dataUri,
        name: `${picked.name}.enc`,
        type: 'application/octet-stream',
      } as any);
    }
    formData.append('isEncrypted', 'true');
    formData.append('ciphertextSha256', ciphertextSha256B64);
    formData.append('originalName', picked.name);
    formData.append('mimeType', picked.mimeType || 'application/octet-stream');
    if (conversationId) {
      formData.append('conversationId', conversationId);
    }

    const res = await api.http.post('/media/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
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
      fileName: picked.name,
      mimeType: picked.mimeType || 'application/octet-stream',
      fileSize: rawBuf.length,
      mediaKeyB64,
      ivB64,
      ciphertextSha256B64,
    };
  }

  async fetchAndDecryptMediaUri(apiBaseUrl: string, pointer: DecryptedMediaPointer): Promise<string> {
    const cacheKey = `${pointer.url}:${pointer.ciphertextSha256B64}`;
    const existing = this.decryptedUriCache.get(cacheKey);
    if (existing) return existing;

    const origin = apiBaseUrl.replace(/\/api\/v1\/?$/, '');
    const fullUrl = pointer.url.startsWith('http') ? pointer.url : `${origin}${pointer.url}`;
    const resp = await fetch(fullUrl);
    if (!resp.ok) throw new Error('Failed to fetch encrypted media');

    const cipherBytes = new Uint8Array(await resp.arrayBuffer());
    const plainBytes = decryptAttachmentBytes(
      cipherBytes,
      pointer.mediaKeyB64,
      pointer.ivB64,
      pointer.ciphertextSha256B64
    );

    let outUri: string;
    if (Platform.OS === 'web' && typeof URL !== 'undefined' && typeof Blob !== 'undefined') {
      outUri = URL.createObjectURL(
        new Blob([plainBytes.slice().buffer], { type: pointer.mimeType || 'application/octet-stream' })
      );
    } else {
      outUri = `data:${pointer.mimeType || 'application/octet-stream'};base64,${bytesToBase64(plainBytes)}`;
    }
    this.decryptedUriCache.set(cacheKey, outUri);
    return outUri;
  }

  async getSafetyNumber(
    api: MessengerApiClient,
    localUserId: string,
    peerUserId: string
  ): Promise<string | null> {
    const localBundle = await getSecureJson<LocalDeviceKeyBundle | null>(
      `${BUNDLE_KEY_PREFIX}${localUserId}`,
      null
    );
    if (!localBundle) return null;
    try {
      const res = await api.getUserPreKeyBundles(peerUserId);
      const peer = (res.data || [])[0];
      if (!peer) return null;
      return computeSafetyNumber(
        localBundle.identityDhPublicKeyB64,
        peer.identityDhPublicKeyB64
      );
    } catch {
      return null;
    }
  }

  async getLocalDeviceId(userId: string): Promise<string | undefined> {
    try {
      const id = await getStorageItem(`${DEVICE_ID_KEY}_${userId}`);
      if (id) return id;
      const b = await getSecureJson<LocalDeviceKeyBundle | null>(`${BUNDLE_KEY_PREFIX}${userId}`, null);
      return b?.deviceId;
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
    const selfRemote = buildSelfRemoteBundle(localBundle, localUserId);
    targetBundles.push(selfRemote);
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

  /**
   * Fetches encrypted call key envelopes addressed to this user/device and decrypts
   * the current epoch's call media key. Fails closed if decryption fails.
   */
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
        // Check archived bundles from multi-login backups if rotated recently
        const archived = await this.getArchivedBundles(localUserId);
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

export const mobileE2ee = new MobileE2eeManager();
