import {
  LocalDeviceKeyBundle,
  RemotePreKeyBundle,
  DoubleRatchetSessionState,
  SenderKeyState,
  SenderKeyDistributionPayload,
  E2eeEnvelopePayload,
  DecryptedMediaPointer,
  Message,
  ConversationType,
  generateDeviceKeyBundle,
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
} from '@messenger/shared';
import { MessengerApiClient } from '@messenger/api-client';

const STORAGE_DEVICE_PREFIX = 'zookd_e2ee_bundle_';
const STORAGE_SESSIONS_PREFIX = 'zookd_e2ee_sessions_';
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

  async ensureDeviceRegistered(api: MessengerApiClient, userId: string): Promise<LocalDeviceKeyBundle> {
    let bundle = this.getLocalBundle(userId);
    if (!bundle) {
      const deviceId = this.getOrCreateDeviceId(userId);
      bundle = generateDeviceKeyBundle(deviceId, 20, 1);
      saveJson(`${STORAGE_DEVICE_PREFIX}${userId}`, bundle);
    }

    await api.registerDevice({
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

    return bundle;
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

    // Also store a self-envelope encrypted with own public identity or keep local decrypted cache
    this.saveSessions(userId, sessions);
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

    const envForDevice = (msg.envelopes || []).find((e) => e.recipientDeviceId === localBundle.deviceId);
    if (!envForDevice) {
      if (msg.senderId === userId) {
        return { v: 1, text: '🔒 Sent from another device' };
      }
      return { v: 1, text: '🔒 Encrypted for another device' };
    }

    try {
      const sessions = this.getSessions(userId);
      const senderDeviceKey = msg.senderDeviceId || `sender_${msg.senderId}`;
      let sess = sessions[senderDeviceKey];

      if (!sess && envForDevice.x3dhHeader) {
        sess = acceptX3dhSession(localBundle, senderDeviceKey, envForDevice.x3dhHeader);
      }

      if (sess && envForDevice.dhPublicKey) {
        const aad = `${msg.conversationId}:${senderDeviceKey}:${localBundle.deviceId}`;
        const dec = ratchetDecrypt(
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
        sessions[senderDeviceKey] = dec.session;
        this.saveSessions(userId, sessions);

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
}

export const webE2ee = new WebE2eeManager();
