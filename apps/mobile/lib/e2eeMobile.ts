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
const SESSIONS_KEY_PREFIX = 'zookd_mobile_sessions_';
const LOCAL_SK_PREFIX = 'zookd_mobile_local_sk_';
const REMOTE_SK_PREFIX = 'zookd_mobile_remote_sk_';
const CACHE_KEY_PREFIX = 'zookd_mobile_msg_payload_cache_';
const CONV_INDEX_KEY_PREFIX = 'zookd_mobile_conv_index_';

const SECURE_STORE_CHUNK_SIZE = 1800;
const memJsonCache = new Map<string, any>();
const MAX_DECRYPTED_CACHE_ENTRIES = 150;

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

  async ensureDeviceRegistered(api: MessengerApiClient, userId: string): Promise<LocalDeviceKeyBundle> {
    let bundle = await getSecureJson<LocalDeviceKeyBundle | null>(`${BUNDLE_KEY_PREFIX}${userId}`, null);
    if (!bundle) {
      let deviceId = await getStorageItem(`${DEVICE_ID_KEY}_${userId}`);
      if (!deviceId) {
        deviceId = `${Platform.OS}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        await setStorageItem(`${DEVICE_ID_KEY}_${userId}`, deviceId);
      }
      bundle = generateDeviceKeyBundle(deviceId, 20, 1);
      await setSecureJson(`${BUNDLE_KEY_PREFIX}${userId}`, bundle);
    }

    await api.registerDevice({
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

    return bundle;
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

    await setSecureJson(`${SESSIONS_KEY_PREFIX}${userId}`, sessions);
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

    const env = (msg.envelopes || []).find((e) => e.recipientDeviceId === bundle.deviceId);
    if (!env) {
      return {
        v: 1,
        text: msg.senderId === userId ? '🔒 Sent from another device' : '🔒 Encrypted for another device',
      };
    }

    try {
      const sessions = await getSecureJson<Record<string, DoubleRatchetSessionState>>(
        `${SESSIONS_KEY_PREFIX}${userId}`,
        {}
      );
      const senderKey = msg.senderDeviceId || `sender_${msg.senderId}`;
      let sess = sessions[senderKey];
      if (!sess && env.x3dhHeader) {
        sess = acceptX3dhSession(bundle, senderKey, env.x3dhHeader);
      }

      if (sess && env.dhPublicKey) {
        const aad = `${msg.conversationId}:${senderKey}:${bundle.deviceId}`;
        const dec = ratchetDecrypt(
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
        sessions[senderKey] = dec.session;
        await setSecureJson(`${SESSIONS_KEY_PREFIX}${userId}`, sessions);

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
}

export const mobileE2ee = new MobileE2eeManager();
