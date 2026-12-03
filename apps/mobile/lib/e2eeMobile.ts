import 'react-native-get-random-values';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import {
  LocalDeviceKeyBundle,
  RemotePreKeyBundle,
  DoubleRatchetSessionState,
  E2eeEnvelopePayload,
  Message,
  ConversationType,
  generateDeviceKeyBundle,
  initX3dhSession,
  acceptX3dhSession,
  ratchetEncrypt,
  ratchetDecrypt,
} from '@messenger/shared';
import { MessengerApiClient } from '@messenger/api-client';

const DEVICE_ID_KEY = 'zookd_mobile_device_id';
const BUNDLE_KEY_PREFIX = 'zookd_mobile_bundle_';
const SESSIONS_KEY_PREFIX = 'zookd_mobile_sessions_';
const CACHE_KEY_PREFIX = 'zookd_mobile_msg_cache_';

async function getSecureJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await SecureStore.getItemAsync(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

async function setSecureJson(key: string, value: any): Promise<void> {
  try {
    await SecureStore.setItemAsync(key, JSON.stringify(value));
  } catch {}
}

export class MobileE2eeManager {
  async ensureDeviceRegistered(api: MessengerApiClient, userId: string): Promise<LocalDeviceKeyBundle> {
    let bundle = await getSecureJson<LocalDeviceKeyBundle | null>(`${BUNDLE_KEY_PREFIX}${userId}`, null);
    if (!bundle) {
      let deviceId = await SecureStore.getItemAsync(`${DEVICE_ID_KEY}_${userId}`);
      if (!deviceId) {
        deviceId = `${Platform.OS}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        await SecureStore.setItemAsync(`${DEVICE_ID_KEY}_${userId}`, deviceId);
      }
      bundle = generateDeviceKeyBundle(deviceId, 20, 1);
      await setSecureJson(`${BUNDLE_KEY_PREFIX}${userId}`, bundle);
    }

    await api.registerDevice({
      deviceId: bundle.deviceId,
      deviceName: Platform.OS === 'ios' ? 'iOS Device' : 'Android Device',
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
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

  async encryptMessage(
    api: MessengerApiClient,
    userId: string,
    conversationId: string,
    _conversationType: ConversationType,
    text: string,
    replyToId?: string | null
  ): Promise<{ senderDeviceId: string; envelopes: any[]; payload: E2eeEnvelopePayload }> {
    const localBundle = await this.ensureDeviceRegistered(api, userId);
    const bundlesRes = await api.getGroupPreKeyBundles(conversationId);
    const remoteBundles: RemotePreKeyBundle[] = (bundlesRes.data || []).filter(
      (b: RemotePreKeyBundle) => b.deviceId !== localBundle.deviceId
    );

    const sessions = await getSecureJson<Record<string, DoubleRatchetSessionState>>(
      `${SESSIONS_KEY_PREFIX}${userId}`,
      {}
    );
    const payload: E2eeEnvelopePayload = { v: 1, text, replyToId: replyToId || null };
    const envelopes: any[] = [];

    for (const remote of remoteBundles) {
      let sess = sessions[remote.deviceId];
      if (!sess) {
        sess = initX3dhSession(localBundle, remote).session;
      }
      const aad = `${conversationId}:${localBundle.deviceId}:${remote.deviceId}`;
      const enc = ratchetEncrypt(sess, JSON.stringify(payload), aad);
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

    await setSecureJson(`${SESSIONS_KEY_PREFIX}${userId}`, sessions);
    return { senderDeviceId: localBundle.deviceId, envelopes, payload };
  }

  async decryptMessage(userId: string, msg: Message): Promise<string> {
    if (!msg.isEncrypted) return msg.content;
    const cache = await getSecureJson<Record<string, string>>(`${CACHE_KEY_PREFIX}${userId}`, {});
    const versionKey = msg.updatedAt ? `${msg.id}@${msg.updatedAt}` : msg.id;
    if (cache[versionKey]) {
      return cache[versionKey];
    }
    if (!msg.isEdited && (cache[msg.id] || cache[msg.clientGeneratedId])) {
      return cache[msg.id] || cache[msg.clientGeneratedId];
    }

    const bundle = await getSecureJson<LocalDeviceKeyBundle | null>(`${BUNDLE_KEY_PREFIX}${userId}`, null);
    if (!bundle) return '🔒 Encrypted message';

    const env = (msg.envelopes || []).find((e) => e.recipientDeviceId === bundle.deviceId);
    if (!env || !env.dhPublicKey) return '🔒 Encrypted for another device';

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
      if (!sess) return '🔒 Session unavailable';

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
      cache[versionKey] = parsed.text;
      cache[msg.id] = parsed.text;
      await setSecureJson(`${CACHE_KEY_PREFIX}${userId}`, cache);
      return parsed.text;
    } catch {
      return '🔒 Unable to decrypt';
    }
  }
}

export const mobileE2ee = new MobileE2eeManager();
