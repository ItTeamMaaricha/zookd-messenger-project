import { x25519, ed25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { pbkdf2 } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { gcm } from '@noble/ciphers/aes.js';
import { randomBytes } from '@noble/ciphers/utils.js';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const MAX_SKIP = 100;
const X3DH_INFO = textEncoder.encode('Zookd_X3DH_v1');
const ROOT_RATCHET_INFO = textEncoder.encode('Zookd_RootRatchet_v1');
const CHAIN_STEP_INFO = textEncoder.encode('Zookd_ChainStep_v1');
const SENDER_KEY_STEP_INFO = textEncoder.encode('Zookd_SenderKeyStep_v1');
const ZERO_SALT = new Uint8Array(32);

export function toBase64(bytes: Uint8Array): string {
  const globalBuf = (globalThis as any).Buffer;
  if (typeof globalBuf !== 'undefined') {
    return globalBuf.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function fromBase64(b64: string): Uint8Array {
  const globalBuf = (globalThis as any).Buffer;
  if (typeof globalBuf !== 'undefined') {
    return new Uint8Array(globalBuf.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

export interface OneTimePreKeyPair {
  keyId: number;
  privateKeyB64: string;
  publicKeyB64: string;
}

export interface LocalDeviceKeyBundle {
  deviceId: string;
  registrationId: number;
  identityDhPrivateKeyB64: string;
  identityDhPublicKeyB64: string;
  identitySigningPrivateKeyB64: string;
  identitySigningPublicKeyB64: string;
  signedPreKeyId: number;
  signedPreKeyPrivateB64: string;
  signedPreKeyPublicB64: string;
  signedPreKeySignatureB64: string;
  oneTimePreKeys: OneTimePreKeyPair[];
}

export interface RemotePreKeyBundle {
  deviceId: string;
  userId: string;
  registrationId: number;
  identityDhPublicKeyB64: string;
  identitySigningPublicKeyB64: string;
  signedPreKeyId: number;
  signedPreKeyPublicB64: string;
  signedPreKeySignatureB64: string;
  oneTimePreKey?: {
    keyId: number;
    publicKeyB64: string;
  } | null;
}

export interface X3dhInitHeader {
  senderIdentityDhPublicKeyB64: string;
  senderIdentitySigningPublicKeyB64: string;
  senderEphemeralPublicKeyB64: string;
  recipientSignedPreKeyId: number;
  recipientOneTimePreKeyId?: number | null;
}

export interface RatchetMessageHeader {
  dhPublicKeyB64: string;
  pn: number;
  n: number;
  x3dh?: X3dhInitHeader | null;
}

export interface DoubleRatchetSessionState {
  remoteDeviceId: string;
  remoteIdentityDhPublicKeyB64: string;
  remoteIdentitySigningPublicKeyB64: string;
  rootKeyB64: string;
  sendChainKeyB64: string | null;
  recvChainKeyB64: string | null;
  dhSelfPrivateKeyB64: string;
  dhSelfPublicKeyB64: string;
  dhRemotePublicKeyB64: string | null;
  ns: number;
  nr: number;
  pn: number;
  skippedKeys: Record<string, string>; // "<dhPubB64>:<n>" -> msgKeyB64
  pendingX3dhHeader?: X3dhInitHeader | null;
}

export interface SenderKeyState {
  conversationId: string;
  senderUserId: string;
  senderDeviceId: string;
  keyId: number;
  chainKeyB64: string;
  iteration: number;
  signingPrivateKeyB64?: string;
  signingPublicKeyB64: string;
}

export interface SenderKeyDistributionPayload {
  conversationId: string;
  senderUserId: string;
  senderDeviceId: string;
  keyId: number;
  chainKeyB64: string;
  iteration: number;
  signingPublicKeyB64: string;
}

export interface DecryptedMediaPointer {
  mediaId?: string;
  url: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  mediaKeyB64: string;
  ivB64: string;
  ciphertextSha256B64: string;
  durationSeconds?: number;
  waveform?: number[];
}

export interface E2eeEnvelopePayload {
  v: 1;
  text: string;
  replyToId?: string | null;
  forwardedFromId?: string | null;
  media?: DecryptedMediaPointer | null;
  senderKeyDistribution?: SenderKeyDistributionPayload | null;
}

export function generateDeviceKeyBundle(
  deviceId: string,
  oneTimePreKeyCount = 20,
  startKeyId = 1
): LocalDeviceKeyBundle {
  const idDhPriv = x25519.utils.randomSecretKey();
  const idDhPub = x25519.getPublicKey(idDhPriv);

  const idSignPriv = ed25519.utils.randomSecretKey();
  const idSignPub = ed25519.getPublicKey(idSignPriv);

  const spkPriv = x25519.utils.randomSecretKey();
  const spkPub = x25519.getPublicKey(spkPriv);
  const spkSig = ed25519.sign(spkPub, idSignPriv);

  const oneTimePreKeys: OneTimePreKeyPair[] = [];
  for (let i = 0; i < oneTimePreKeyCount; i++) {
    const priv = x25519.utils.randomSecretKey();
    const pub = x25519.getPublicKey(priv);
    oneTimePreKeys.push({
      keyId: startKeyId + i,
      privateKeyB64: toBase64(priv),
      publicKeyB64: toBase64(pub),
    });
  }

  const regBytes = randomBytes(4);
  const registrationId =
    ((regBytes[0] << 24) | (regBytes[1] << 16) | (regBytes[2] << 8) | regBytes[3]) & 0x7fffffff;

  return {
    deviceId,
    registrationId: registrationId || 1,
    identityDhPrivateKeyB64: toBase64(idDhPriv),
    identityDhPublicKeyB64: toBase64(idDhPub),
    identitySigningPrivateKeyB64: toBase64(idSignPriv),
    identitySigningPublicKeyB64: toBase64(idSignPub),
    signedPreKeyId: 1,
    signedPreKeyPrivateB64: toBase64(spkPriv),
    signedPreKeyPublicB64: toBase64(spkPub),
    signedPreKeySignatureB64: toBase64(spkSig),
    oneTimePreKeys,
  };
}

export function generateOneTimePreKeys(count: number, startKeyId: number): OneTimePreKeyPair[] {
  const keys: OneTimePreKeyPair[] = [];
  for (let i = 0; i < count; i++) {
    const priv = x25519.utils.randomSecretKey();
    const pub = x25519.getPublicKey(priv);
    keys.push({
      keyId: startKeyId + i,
      privateKeyB64: toBase64(priv),
      publicKeyB64: toBase64(pub),
    });
  }
  return keys;
}

export function verifySignedPreKey(
  identitySigningPublicKeyB64: string,
  signedPreKeyPublicB64: string,
  signedPreKeySignatureB64: string
): boolean {
  try {
    return ed25519.verify(
      fromBase64(signedPreKeySignatureB64),
      fromBase64(signedPreKeyPublicB64),
      fromBase64(identitySigningPublicKeyB64)
    );
  } catch {
    return false;
  }
}

/**
 * Generates a symmetric 60-digit safety number (12 groups of 5 digits)
 * so two users can verify each other's identity keys out-of-band.
 */
export function computeSafetyNumber(identityA_B64: string, identityB_B64: string): string {
  const ordered = [identityA_B64, identityB_B64].sort();
  let digest = sha256(concatBytes(fromBase64(ordered[0]), fromBase64(ordered[1])));
  let digits = '';
  while (digits.length < 60) {
    for (let i = 0; i + 1 < digest.length && digits.length < 60; i += 2) {
      const val = ((digest[i] << 8) | digest[i + 1]) % 100000;
      digits += val.toString().padStart(5, '0');
    }
    digest = sha256(digest);
  }
  return digits.slice(0, 60).match(/.{1,5}/g)?.join(' ') || digits.slice(0, 60);
}

function kdfRootKey(rootKey: Uint8Array, dhOut: Uint8Array): { rootKey: Uint8Array; chainKey: Uint8Array } {
  const derived = hkdf(sha256, dhOut, rootKey, ROOT_RATCHET_INFO, 64);
  return {
    rootKey: derived.slice(0, 32),
    chainKey: derived.slice(32, 64),
  };
}

function kdfChainKey(chainKey: Uint8Array): { nextChainKey: Uint8Array; messageKey: Uint8Array } {
  const derived = hkdf(sha256, chainKey, ZERO_SALT, CHAIN_STEP_INFO, 64);
  return {
    nextChainKey: derived.slice(0, 32),
    messageKey: derived.slice(32, 64),
  };
}

/**
 * Initiator side of X3DH + Double Ratchet initialization.
 */
export function initX3dhSession(
  localBundle: LocalDeviceKeyBundle,
  remoteBundle: RemotePreKeyBundle
): { session: DoubleRatchetSessionState; x3dhHeader: X3dhInitHeader } {
  const validSig = verifySignedPreKey(
    remoteBundle.identitySigningPublicKeyB64,
    remoteBundle.signedPreKeyPublicB64,
    remoteBundle.signedPreKeySignatureB64
  );
  if (!validSig) {
    throw new Error('Remote device signed prekey signature verification failed');
  }

  const ikAPriv = fromBase64(localBundle.identityDhPrivateKeyB64);
  const ikBPub = fromBase64(remoteBundle.identityDhPublicKeyB64);
  const spkBPub = fromBase64(remoteBundle.signedPreKeyPublicB64);

  const ekAPriv = x25519.utils.randomSecretKey();
  const ekAPub = x25519.getPublicKey(ekAPriv);

  const dh1 = x25519.getSharedSecret(ikAPriv, spkBPub);
  const dh2 = x25519.getSharedSecret(ekAPriv, ikBPub);
  const dh3 = x25519.getSharedSecret(ekAPriv, spkBPub);

  let ikm: Uint8Array;
  if (remoteBundle.oneTimePreKey) {
    const dh4 = x25519.getSharedSecret(ekAPriv, fromBase64(remoteBundle.oneTimePreKey.publicKeyB64));
    ikm = concatBytes(dh1, dh2, dh3, dh4);
  } else {
    ikm = concatBytes(dh1, dh2, dh3);
  }

  const sk = hkdf(sha256, ikm, ZERO_SALT, X3DH_INFO, 32);

  // Initialize Double Ratchet sender state: perform first DH ratchet against SPK_B
  const dhSelfPriv = x25519.utils.randomSecretKey();
  const dhSelfPub = x25519.getPublicKey(dhSelfPriv);
  const { rootKey, chainKey } = kdfRootKey(sk, x25519.getSharedSecret(dhSelfPriv, spkBPub));

  const x3dhHeader: X3dhInitHeader = {
    senderIdentityDhPublicKeyB64: localBundle.identityDhPublicKeyB64,
    senderIdentitySigningPublicKeyB64: localBundle.identitySigningPublicKeyB64,
    senderEphemeralPublicKeyB64: toBase64(ekAPub),
    recipientSignedPreKeyId: remoteBundle.signedPreKeyId,
    recipientOneTimePreKeyId: remoteBundle.oneTimePreKey?.keyId ?? null,
  };

  const session: DoubleRatchetSessionState = {
    remoteDeviceId: remoteBundle.deviceId,
    remoteIdentityDhPublicKeyB64: remoteBundle.identityDhPublicKeyB64,
    remoteIdentitySigningPublicKeyB64: remoteBundle.identitySigningPublicKeyB64,
    rootKeyB64: toBase64(rootKey),
    sendChainKeyB64: toBase64(chainKey),
    recvChainKeyB64: null,
    dhSelfPrivateKeyB64: toBase64(dhSelfPriv),
    dhSelfPublicKeyB64: toBase64(dhSelfPub),
    dhRemotePublicKeyB64: remoteBundle.signedPreKeyPublicB64,
    ns: 0,
    nr: 0,
    pn: 0,
    skippedKeys: {},
    pendingX3dhHeader: x3dhHeader,
  };

  return { session, x3dhHeader };
}

/**
 * Responder side of X3DH + Double Ratchet initialization.
 */
export function acceptX3dhSession(
  localBundle: LocalDeviceKeyBundle,
  remoteDeviceId: string,
  x3dhHeader: X3dhInitHeader
): DoubleRatchetSessionState {
  const ikBPriv = fromBase64(localBundle.identityDhPrivateKeyB64);
  const spkBPriv = fromBase64(localBundle.signedPreKeyPrivateB64);
  const ikAPub = fromBase64(x3dhHeader.senderIdentityDhPublicKeyB64);
  const ekAPub = fromBase64(x3dhHeader.senderEphemeralPublicKeyB64);

  const dh1 = x25519.getSharedSecret(spkBPriv, ikAPub);
  const dh2 = x25519.getSharedSecret(ikBPriv, ekAPub);
  const dh3 = x25519.getSharedSecret(spkBPriv, ekAPub);

  let ikm: Uint8Array;
  if (x3dhHeader.recipientOneTimePreKeyId != null) {
    const otk = localBundle.oneTimePreKeys.find((k) => k.keyId === x3dhHeader.recipientOneTimePreKeyId);
    if (!otk) {
      throw new Error(`Missing local one-time prekey #${x3dhHeader.recipientOneTimePreKeyId}`);
    }
    const dh4 = x25519.getSharedSecret(fromBase64(otk.privateKeyB64), ekAPub);
    ikm = concatBytes(dh1, dh2, dh3, dh4);
  } else {
    ikm = concatBytes(dh1, dh2, dh3);
  }

  const sk = hkdf(sha256, ikm, ZERO_SALT, X3DH_INFO, 32);

  return {
    remoteDeviceId,
    remoteIdentityDhPublicKeyB64: x3dhHeader.senderIdentityDhPublicKeyB64,
    remoteIdentitySigningPublicKeyB64: x3dhHeader.senderIdentitySigningPublicKeyB64,
    rootKeyB64: toBase64(sk),
    sendChainKeyB64: null,
    recvChainKeyB64: null,
    dhSelfPrivateKeyB64: localBundle.signedPreKeyPrivateB64,
    dhSelfPublicKeyB64: localBundle.signedPreKeyPublicB64,
    dhRemotePublicKeyB64: null,
    ns: 0,
    nr: 0,
    pn: 0,
    skippedKeys: {},
    pendingX3dhHeader: null,
  };
}

function cloneSession(s: DoubleRatchetSessionState): DoubleRatchetSessionState {
  return {
    ...s,
    skippedKeys: { ...s.skippedKeys },
  };
}

export function ratchetEncrypt(
  sessionState: DoubleRatchetSessionState,
  plaintext: string,
  associatedData = ''
): {
  session: DoubleRatchetSessionState;
  header: RatchetMessageHeader;
  ciphertextB64: string;
  nonceB64: string;
} {
  const s = cloneSession(sessionState);

  if (!s.sendChainKeyB64) {
    if (!s.dhRemotePublicKeyB64) {
      throw new Error('Cannot encrypt: Double Ratchet has no remote DH key');
    }
    s.pn = s.ns;
    s.ns = 0;
    const newDhPriv = x25519.utils.randomSecretKey();
    const newDhPub = x25519.getPublicKey(newDhPriv);
    s.dhSelfPrivateKeyB64 = toBase64(newDhPriv);
    s.dhSelfPublicKeyB64 = toBase64(newDhPub);
    const { rootKey, chainKey } = kdfRootKey(
      fromBase64(s.rootKeyB64),
      x25519.getSharedSecret(newDhPriv, fromBase64(s.dhRemotePublicKeyB64))
    );
    s.rootKeyB64 = toBase64(rootKey);
    s.sendChainKeyB64 = toBase64(chainKey);
  }

  const { nextChainKey, messageKey } = kdfChainKey(fromBase64(s.sendChainKeyB64));
  s.sendChainKeyB64 = toBase64(nextChainKey);

  const header: RatchetMessageHeader = {
    dhPublicKeyB64: s.dhSelfPublicKeyB64,
    pn: s.pn,
    n: s.ns,
    x3dh: s.pendingX3dhHeader ?? null,
  };
  s.ns += 1;
  s.pendingX3dhHeader = null;

  const nonce = randomBytes(12);
  const aad = textEncoder.encode(`${associatedData}|${header.dhPublicKeyB64}|${header.pn}|${header.n}`);
  const ciphertext = gcm(messageKey, nonce, aad).encrypt(textEncoder.encode(plaintext));

  return {
    session: s,
    header,
    ciphertextB64: toBase64(ciphertext),
    nonceB64: toBase64(nonce),
  };
}

function skipMessageKeys(s: DoubleRatchetSessionState, until: number): void {
  if (!s.recvChainKeyB64 || !s.dhRemotePublicKeyB64) return;
  if (s.nr + MAX_SKIP < until) {
    throw new Error('Too many skipped messages in Double Ratchet');
  }
  let chainKey = fromBase64(s.recvChainKeyB64);
  while (s.nr < until) {
    const step = kdfChainKey(chainKey);
    chainKey = step.nextChainKey;
    s.skippedKeys[`${s.dhRemotePublicKeyB64}:${s.nr}`] = toBase64(step.messageKey);
    s.nr += 1;
  }
  s.recvChainKeyB64 = toBase64(chainKey);
}

export function ratchetDecrypt(
  sessionState: DoubleRatchetSessionState,
  header: RatchetMessageHeader,
  ciphertextB64: string,
  nonceB64: string,
  associatedData = ''
): { session: DoubleRatchetSessionState; plaintext: string } {
  const s = cloneSession(sessionState);
  const aad = textEncoder.encode(`${associatedData}|${header.dhPublicKeyB64}|${header.pn}|${header.n}`);
  const ciphertext = fromBase64(ciphertextB64);
  const nonce = fromBase64(nonceB64);

  // 1. Check skipped keys for out-of-order delivery
  const skipKeyId = `${header.dhPublicKeyB64}:${header.n}`;
  if (s.skippedKeys[skipKeyId]) {
    const mk = fromBase64(s.skippedKeys[skipKeyId]);
    delete s.skippedKeys[skipKeyId];
    const pt = gcm(mk, nonce, aad).decrypt(ciphertext);
    return { session: s, plaintext: textDecoder.decode(pt) };
  }

  // 2. DH ratchet step if sender rotated DH key
  if (header.dhPublicKeyB64 !== s.dhRemotePublicKeyB64) {
    skipMessageKeys(s, header.pn);
    s.pn = s.ns;
    s.ns = 0;
    s.nr = 0;
    s.dhRemotePublicKeyB64 = header.dhPublicKeyB64;

    // Derive new receiving chain
    const recvDerived = kdfRootKey(
      fromBase64(s.rootKeyB64),
      x25519.getSharedSecret(fromBase64(s.dhSelfPrivateKeyB64), fromBase64(s.dhRemotePublicKeyB64))
    );
    s.rootKeyB64 = toBase64(recvDerived.rootKey);
    s.recvChainKeyB64 = toBase64(recvDerived.chainKey);
    // Clear sendChainKey so next outgoing message triggers a fresh DH send ratchet
    s.sendChainKeyB64 = null;
  }

  // 3. Advance receiving chain to header.n
  skipMessageKeys(s, header.n);
  if (!s.recvChainKeyB64) {
    throw new Error('Receiving chain key not initialized');
  }
  const { nextChainKey, messageKey } = kdfChainKey(fromBase64(s.recvChainKeyB64));
  s.recvChainKeyB64 = toBase64(nextChainKey);
  s.nr += 1;

  const pt = gcm(messageKey, nonce, aad).decrypt(ciphertext);
  return { session: s, plaintext: textDecoder.decode(pt) };
}

// -----------------------------------------------------------------------------
// GROUP SENDER KEYS
// -----------------------------------------------------------------------------

export function createGroupSenderKey(
  conversationId: string,
  senderUserId: string,
  senderDeviceId: string,
  keyId = Math.floor(Date.now() % 2147483647) || 1
): SenderKeyState {
  const chainKey = randomBytes(32);
  const signPriv = ed25519.utils.randomSecretKey();
  const signPub = ed25519.getPublicKey(signPriv);

  return {
    conversationId,
    senderUserId,
    senderDeviceId,
    keyId,
    chainKeyB64: toBase64(chainKey),
    iteration: 0,
    signingPrivateKeyB64: toBase64(signPriv),
    signingPublicKeyB64: toBase64(signPub),
  };
}

export function exportSenderKeyDistribution(state: SenderKeyState): SenderKeyDistributionPayload {
  return {
    conversationId: state.conversationId,
    senderUserId: state.senderUserId,
    senderDeviceId: state.senderDeviceId,
    keyId: state.keyId,
    chainKeyB64: state.chainKeyB64,
    iteration: state.iteration,
    signingPublicKeyB64: state.signingPublicKeyB64,
  };
}

function kdfSenderChain(chainKey: Uint8Array): { nextChainKey: Uint8Array; messageKey: Uint8Array } {
  const derived = hkdf(sha256, chainKey, ZERO_SALT, SENDER_KEY_STEP_INFO, 64);
  return {
    nextChainKey: derived.slice(0, 32),
    messageKey: derived.slice(32, 64),
  };
}

export function senderKeyEncrypt(
  state: SenderKeyState,
  plaintext: string,
  associatedData = ''
): {
  state: SenderKeyState;
  keyId: number;
  iteration: number;
  ciphertextB64: string;
  nonceB64: string;
  signatureB64: string;
} {
  if (!state.signingPrivateKeyB64) {
    throw new Error('Cannot encrypt with a read-only remote SenderKeyState');
  }

  const { nextChainKey, messageKey } = kdfSenderChain(fromBase64(state.chainKeyB64));
  const iteration = state.iteration;
  const nonce = randomBytes(12);
  const aad = textEncoder.encode(`${associatedData}|${state.conversationId}|${state.keyId}|${iteration}`);
  const ciphertext = gcm(messageKey, nonce, aad).encrypt(textEncoder.encode(plaintext));
  const signature = ed25519.sign(
    concatBytes(ciphertext, nonce, textEncoder.encode(`${state.keyId}:${iteration}`)),
    fromBase64(state.signingPrivateKeyB64)
  );

  return {
    state: {
      ...state,
      chainKeyB64: toBase64(nextChainKey),
      iteration: iteration + 1,
    },
    keyId: state.keyId,
    iteration,
    ciphertextB64: toBase64(ciphertext),
    nonceB64: toBase64(nonce),
    signatureB64: toBase64(signature),
  };
}

export function senderKeyDecrypt(
  remoteState: SenderKeyDistributionPayload,
  keyId: number,
  iteration: number,
  ciphertextB64: string,
  nonceB64: string,
  signatureB64: string,
  associatedData = ''
): { state: SenderKeyDistributionPayload; plaintext: string } {
  if (remoteState.keyId !== keyId) {
    throw new Error(`Sender key ID mismatch (expected ${remoteState.keyId}, got ${keyId})`);
  }
  if (iteration < remoteState.iteration || iteration - remoteState.iteration > MAX_SKIP) {
    throw new Error(`Invalid sender key iteration ${iteration} (current ${remoteState.iteration})`);
  }

  const ciphertext = fromBase64(ciphertextB64);
  const nonce = fromBase64(nonceB64);
  const signature = fromBase64(signatureB64);
  const signedPayload = concatBytes(ciphertext, nonce, textEncoder.encode(`${keyId}:${iteration}`));

  if (!ed25519.verify(signature, signedPayload, fromBase64(remoteState.signingPublicKeyB64))) {
    throw new Error('Group message signature verification failed');
  }

  let chainKey = fromBase64(remoteState.chainKeyB64);
  let curIter = remoteState.iteration;
  let messageKey: Uint8Array = new Uint8Array(32);

  while (curIter <= iteration) {
    const step = kdfSenderChain(chainKey);
    chainKey = step.nextChainKey;
    messageKey = step.messageKey;
    curIter += 1;
  }

  const aad = textEncoder.encode(`${associatedData}|${remoteState.conversationId}|${keyId}|${iteration}`);
  const plaintextBytes = gcm(messageKey, nonce, aad).decrypt(ciphertext);

  return {
    state: {
      ...remoteState,
      chainKeyB64: toBase64(chainKey),
      iteration: curIter,
    },
    plaintext: textDecoder.decode(plaintextBytes),
  };
}

// -----------------------------------------------------------------------------
// CLIENT-SIDE AUTHENTICATED ATTACHMENT ENCRYPTION (AES-256-GCM)
// -----------------------------------------------------------------------------

export function encryptAttachmentBytes(plainBytes: Uint8Array): {
  ciphertext: Uint8Array;
  mediaKeyB64: string;
  ivB64: string;
  ciphertextSha256B64: string;
} {
  const mediaKey = randomBytes(32);
  const iv = randomBytes(12);
  const ciphertext = gcm(mediaKey, iv).encrypt(plainBytes);
  const digest = sha256(ciphertext);
  return {
    ciphertext: new Uint8Array(ciphertext),
    mediaKeyB64: toBase64(mediaKey),
    ivB64: toBase64(iv),
    ciphertextSha256B64: toBase64(digest),
  };
}

export function decryptAttachmentBytes(
  ciphertext: Uint8Array,
  mediaKeyB64: string,
  ivB64: string,
  expectedSha256B64?: string
): Uint8Array {
  if (expectedSha256B64) {
    const actualHash = toBase64(sha256(ciphertext));
    if (actualHash !== expectedSha256B64) {
      throw new Error('Encrypted attachment SHA-256 integrity check failed');
    }
  }
  return new Uint8Array(gcm(fromBase64(mediaKeyB64), fromBase64(ivB64)).decrypt(ciphertext));
}

// -----------------------------------------------------------------------------
// ZERO-KNOWLEDGE ENCRYPTED KEY BACKUP VAULT (PBKDF2-SHA256 + AES-256-GCM)
// -----------------------------------------------------------------------------

const KEY_BACKUP_AAD = textEncoder.encode('Zookd_KeyBackup_v1');
const KEY_BACKUP_PBKDF2_ITERATIONS = 15000;

export interface DecryptedMessageVaultEntry {
  text: string;
  media?: any;
  updatedAt?: string;
}

export interface E2eeKeyBackupPayload {
  v: 1;
  updatedAt: string;
  primaryBundle: LocalDeviceKeyBundle;
  archivedBundles: LocalDeviceKeyBundle[];
  senderKeys: Record<string, Record<string, SenderKeyState>>;
  remoteSenderKeys?: Record<string, SenderKeyDistributionPayload>;
  decryptedMessages?: Record<string, DecryptedMessageVaultEntry>;
}

export interface EncryptedKeyBackupEnvelope {
  encryptedKeyBackup: string;
  keyBackupSalt: string;
  keyBackupNonce: string;
}

/**
 * Derive a deterministic 256-bit AES-GCM vault key from the user's password + random salt.
 * Used purely client-side so the server never learns the key or plaintext backup.
 */
export function deriveBackupVaultKey(
  password: string,
  saltB64?: string
): { vaultKeyB64: string; saltB64: string } {
  const saltBytes = saltB64 ? fromBase64(saltB64) : randomBytes(16);
  const keyBytes = pbkdf2(sha256, textEncoder.encode(password), saltBytes, {
    c: KEY_BACKUP_PBKDF2_ITERATIONS,
    dkLen: 32,
  });
  return {
    vaultKeyB64: toBase64(keyBytes),
    saltB64: toBase64(saltBytes),
  };
}

export function encryptE2eeKeyBackupWithKey(
  payload: E2eeKeyBackupPayload,
  vaultKeyB64: string,
  saltB64: string
): EncryptedKeyBackupEnvelope {
  const nonce = randomBytes(12);
  const plaintext = textEncoder.encode(JSON.stringify(payload));
  const ciphertext = gcm(fromBase64(vaultKeyB64), nonce, KEY_BACKUP_AAD).encrypt(plaintext);
  return {
    encryptedKeyBackup: toBase64(ciphertext),
    keyBackupSalt: saltB64,
    keyBackupNonce: toBase64(nonce),
  };
}

export function encryptE2eeKeyBackup(
  payload: E2eeKeyBackupPayload,
  password: string,
  existingSaltB64?: string
): { envelope: EncryptedKeyBackupEnvelope; vaultKeyB64: string } {
  const { vaultKeyB64, saltB64 } = deriveBackupVaultKey(password, existingSaltB64);
  const envelope = encryptE2eeKeyBackupWithKey(payload, vaultKeyB64, saltB64);
  return { envelope, vaultKeyB64 };
}

export function decryptE2eeKeyBackupWithKey(
  encryptedKeyBackup: string,
  keyBackupNonce: string,
  vaultKeyB64: string
): E2eeKeyBackupPayload {
  const plaintext = gcm(
    fromBase64(vaultKeyB64),
    fromBase64(keyBackupNonce),
    KEY_BACKUP_AAD
  ).decrypt(fromBase64(encryptedKeyBackup));
  return JSON.parse(textDecoder.decode(plaintext)) as E2eeKeyBackupPayload;
}

export function decryptE2eeKeyBackup(
  encryptedKeyBackup: string,
  keyBackupSalt: string,
  keyBackupNonce: string,
  password: string
): { payload: E2eeKeyBackupPayload; vaultKeyB64: string } {
  const { vaultKeyB64 } = deriveBackupVaultKey(password, keyBackupSalt);
  const payload = decryptE2eeKeyBackupWithKey(encryptedKeyBackup, keyBackupNonce, vaultKeyB64);
  return { payload, vaultKeyB64 };
}

/**
 * Construct a RemotePreKeyBundle for the sender's own local device without consuming a One-Time PreKey,
 * allowing stateless X3DH self-envelopes so sent messages remain decryptable after re-login.
 */
export function buildSelfRemoteBundle(
  localBundle: LocalDeviceKeyBundle,
  userId: string
): RemotePreKeyBundle {
  return {
    deviceId: localBundle.deviceId,
    userId,
    registrationId: localBundle.registrationId,
    identityDhPublicKeyB64: localBundle.identityDhPublicKeyB64,
    identitySigningPublicKeyB64: localBundle.identitySigningPublicKeyB64,
    signedPreKeyId: localBundle.signedPreKeyId,
    signedPreKeyPublicB64: localBundle.signedPreKeyPublicB64,
    signedPreKeySignatureB64: localBundle.signedPreKeySignatureB64,
    oneTimePreKey: null,
  };
}

// -----------------------------------------------------------------------------
// DEDICATED CALL MEDIA KEY E2EE (DOMAIN-SEPARATED FROM MESSAGING KEYS)
// -----------------------------------------------------------------------------

const CALL_MEDIA_KEY_INFO = textEncoder.encode('ZOOKD_CALL_MEDIA_KEY_V1');

export interface EncryptedCallKeyEnvelopeData {
  recipientUserId: string;
  recipientDeviceId: string;
  ciphertext: string;
  nonce: string;
  x3dhHeader: X3dhInitHeader;
}

/**
 * Generates a fresh 256-bit random media encryption key specifically for one call epoch.
 * Never reused from messaging keys.
 */
export function generateCallMediaKey(): string {
  return toBase64(randomBytes(32));
}

/**
 * Encrypts a call media key for a single target device using X3DH key agreement
 * and domain-separated HKDF ("ZOOKD_CALL_MEDIA_KEY_V1") + AES-256-GCM.
 */
export function encryptCallKeyForDevice(
  callKeyB64: string,
  callId: string,
  epoch: number,
  localBundle: LocalDeviceKeyBundle,
  remoteBundle: RemotePreKeyBundle
): EncryptedCallKeyEnvelopeData {
  const validSig = verifySignedPreKey(
    remoteBundle.identitySigningPublicKeyB64,
    remoteBundle.signedPreKeyPublicB64,
    remoteBundle.signedPreKeySignatureB64
  );
  if (!validSig) {
    throw new Error(`Signed prekey verification failed for device ${remoteBundle.deviceId}`);
  }

  const ikAPriv = fromBase64(localBundle.identityDhPrivateKeyB64);
  const ikBPub = fromBase64(remoteBundle.identityDhPublicKeyB64);
  const spkBPub = fromBase64(remoteBundle.signedPreKeyPublicB64);

  const ekAPriv = x25519.utils.randomSecretKey();
  const ekAPub = x25519.getPublicKey(ekAPriv);

  const dh1 = x25519.getSharedSecret(ikAPriv, spkBPub);
  const dh2 = x25519.getSharedSecret(ekAPriv, ikBPub);
  const dh3 = x25519.getSharedSecret(ekAPriv, spkBPub);

  const ikm = remoteBundle.oneTimePreKey
    ? concatBytes(
        dh1,
        dh2,
        dh3,
        x25519.getSharedSecret(ekAPriv, fromBase64(remoteBundle.oneTimePreKey.publicKeyB64))
      )
    : concatBytes(dh1, dh2, dh3);

  const wrapKey = hkdf(sha256, ikm, ZERO_SALT, CALL_MEDIA_KEY_INFO, 32);
  const nonce = randomBytes(12);
  const aad = textEncoder.encode(`${callId}|${epoch}|${remoteBundle.deviceId}`);
  const plaintextPayload = textEncoder.encode(
    JSON.stringify({ v: 1, callId, epoch, callKeyB64 })
  );
  const ciphertextBytes = gcm(wrapKey, nonce, aad).encrypt(plaintextPayload);

  return {
    recipientUserId: remoteBundle.userId,
    recipientDeviceId: remoteBundle.deviceId,
    ciphertext: toBase64(ciphertextBytes),
    nonce: toBase64(nonce),
    x3dhHeader: {
      senderIdentityDhPublicKeyB64: localBundle.identityDhPublicKeyB64,
      senderIdentitySigningPublicKeyB64: localBundle.identitySigningPublicKeyB64,
      senderEphemeralPublicKeyB64: toBase64(ekAPub),
      recipientSignedPreKeyId: remoteBundle.signedPreKeyId,
      recipientOneTimePreKeyId: remoteBundle.oneTimePreKey?.keyId ?? null,
    },
  };
}

/**
 * Decrypts a device-specific CallKeyEnvelope using the local device's identity & signed prekey.
 */
export function decryptCallKeyFromEnvelope(
  envelope: {
    callId?: string;
    callSessionId?: string;
    epoch: number;
    recipientDeviceId: string;
    ciphertext: string;
    nonce: string;
    x3dhHeader?: X3dhInitHeader | null;
  },
  callId: string,
  localBundle: LocalDeviceKeyBundle
): { callKeyB64: string; epoch: number } {
  const header = envelope.x3dhHeader;
  if (!header?.senderIdentityDhPublicKeyB64 || !header?.senderEphemeralPublicKeyB64) {
    throw new Error('Missing X3DH header on call key envelope');
  }
  if (envelope.recipientDeviceId !== localBundle.deviceId) {
    throw new Error('Call key envelope belongs to a different device');
  }

  const ikBPriv = fromBase64(localBundle.identityDhPrivateKeyB64);
  const spkBPriv = fromBase64(localBundle.signedPreKeyPrivateB64);
  const ikAPub = fromBase64(header.senderIdentityDhPublicKeyB64);
  const ekAPub = fromBase64(header.senderEphemeralPublicKeyB64);

  const dh1 = x25519.getSharedSecret(spkBPriv, ikAPub);
  const dh2 = x25519.getSharedSecret(ikBPriv, ekAPub);
  const dh3 = x25519.getSharedSecret(spkBPriv, ekAPub);

  let ikm: Uint8Array;
  if (header.recipientOneTimePreKeyId != null) {
    const otpk = localBundle.oneTimePreKeys.find((k) => k.keyId === header.recipientOneTimePreKeyId);
    if (!otpk) {
      throw new Error(`One-time prekey #${header.recipientOneTimePreKeyId} missing locally`);
    }
    ikm = concatBytes(dh1, dh2, dh3, x25519.getSharedSecret(fromBase64(otpk.privateKeyB64), ekAPub));
  } else {
    ikm = concatBytes(dh1, dh2, dh3);
  }

  const wrapKey = hkdf(sha256, ikm, ZERO_SALT, CALL_MEDIA_KEY_INFO, 32);
  const aad = textEncoder.encode(`${callId}|${envelope.epoch}|${localBundle.deviceId}`);
  const pt = gcm(wrapKey, fromBase64(envelope.nonce), aad).decrypt(fromBase64(envelope.ciphertext));
  const parsed = JSON.parse(textDecoder.decode(pt)) as {
    v: number;
    callId: string;
    epoch: number;
    callKeyB64: string;
  };
  if (!parsed?.callKeyB64 || parsed.callId !== callId) {
    throw new Error('Call key envelope payload verification failed');
  }
  return { callKeyB64: parsed.callKeyB64, epoch: parsed.epoch };
}

/**
 * Encrypts a UTF-8/Base64 call relay media chunk (audio or video frame) using AES-256-GCM
 * keyed by the session's verified E2EE call key.
 */
export function encryptCallRelayChunk(
  callKeyB64: string | null | undefined,
  callId: string,
  plainText: string
): { payload: string; iv?: string; enc: boolean } {
  if (!callKeyB64) {
    return { payload: plainText, enc: false };
  }
  try {
    const key = fromBase64(callKeyB64);
    if (key.length !== 32) {
      return { payload: plainText, enc: false };
    }
    const iv = randomBytes(12);
    const aad = textEncoder.encode(`relay|${callId}`);
    const ct = gcm(key, iv, aad).encrypt(textEncoder.encode(plainText));
    return { payload: toBase64(ct), iv: toBase64(iv), enc: true };
  } catch {
    return { payload: plainText, enc: false };
  }
}

/**
 * Decrypts a call relay media chunk received over WebSocket fallback.
 */
export function decryptCallRelayChunk(
  callKeyB64: string | null | undefined,
  callId: string,
  payload: string,
  iv?: string,
  enc?: boolean
): string | null {
  if (!enc || !iv) {
    return payload;
  }
  if (!callKeyB64) {
    return null;
  }
  try {
    const key = fromBase64(callKeyB64);
    if (key.length !== 32) return null;
    const aad = textEncoder.encode(`relay|${callId}`);
    const pt = gcm(key, fromBase64(iv), aad).decrypt(fromBase64(payload));
    return textDecoder.decode(pt);
  } catch {
    return null;
  }
}
