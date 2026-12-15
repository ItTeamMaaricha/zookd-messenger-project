import { describe, it, expect } from 'vitest';
import {
  generateDeviceKeyBundle,
  verifySignedPreKey,
  computeSafetyNumber,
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
  encryptE2eeKeyBackup,
  decryptE2eeKeyBackup,
  buildSelfRemoteBundle,
  RemotePreKeyBundle,
  E2eeKeyBackupPayload,
} from '@messenger/shared';

describe('E2EE Cryptographic Engine (X3DH + Double Ratchet + Sender Keys + AES-GCM Media)', () => {
  it('generates valid device key bundles and verifies Ed25519 signed prekey signatures', () => {
    const alice = generateDeviceKeyBundle('alice_dev_1', 10, 1);
    expect(alice.oneTimePreKeys).toHaveLength(10);
    expect(
      verifySignedPreKey(
        alice.identitySigningPublicKeyB64,
        alice.signedPreKeyPublicB64,
        alice.signedPreKeySignatureB64
      )
    ).toBe(true);

    // Tampered prekey must fail signature verification
    const bob = generateDeviceKeyBundle('bob_dev_1', 5, 1);
    expect(
      verifySignedPreKey(
        alice.identitySigningPublicKeyB64,
        bob.signedPreKeyPublicB64,
        alice.signedPreKeySignatureB64
      )
    ).toBe(false);
  });

  it('computes identical symmetric 60-digit safety numbers for both peers', () => {
    const alice = generateDeviceKeyBundle('a1', 2);
    const bob = generateDeviceKeyBundle('b1', 2);
    const numA = computeSafetyNumber(alice.identityDhPublicKeyB64, bob.identityDhPublicKeyB64);
    const numB = computeSafetyNumber(bob.identityDhPublicKeyB64, alice.identityDhPublicKeyB64);
    expect(numA).toBe(numB);
    expect(numA.replace(/\s+/g, '')).toHaveLength(60);
  });

  it('completes X3DH handshake and bidirectional Double Ratchet with out-of-order decryption', () => {
    const alice = generateDeviceKeyBundle('alice_dev', 5, 1);
    const bob = generateDeviceKeyBundle('bob_dev', 5, 100);

    const bobRemoteBundle: RemotePreKeyBundle = {
      deviceId: bob.deviceId,
      userId: 'user-bob',
      registrationId: bob.registrationId,
      identityDhPublicKeyB64: bob.identityDhPublicKeyB64,
      identitySigningPublicKeyB64: bob.identitySigningPublicKeyB64,
      signedPreKeyId: bob.signedPreKeyId,
      signedPreKeyPublicB64: bob.signedPreKeyPublicB64,
      signedPreKeySignatureB64: bob.signedPreKeySignatureB64,
      oneTimePreKey: {
        keyId: bob.oneTimePreKeys[0].keyId,
        publicKeyB64: bob.oneTimePreKeys[0].publicKeyB64,
      },
    };

    const { session: aliceInitSess } = initX3dhSession(alice, bobRemoteBundle);
    const aadAB = 'conv1:alice_dev:bob_dev';
    const m1 = ratchetEncrypt(aliceInitSess, 'Hello Bob #1', aadAB);
    const m2 = ratchetEncrypt(m1.session, 'Hello Bob #2', aadAB);

    // Bob receives m2 BEFORE m1 (out-of-order)
    const bobInitSess = acceptX3dhSession(bob, alice.deviceId, m1.header.x3dh!);
    const dec2 = ratchetDecrypt(bobInitSess, m2.header, m2.ciphertextB64, m2.nonceB64, aadAB);
    expect(dec2.plaintext).toBe('Hello Bob #2');

    // Bob now decrypts m1 from skipped keys
    const dec1 = ratchetDecrypt(dec2.session, m1.header, m1.ciphertextB64, m1.nonceB64, aadAB);
    expect(dec1.plaintext).toBe('Hello Bob #1');

    // Bob replies to Alice (triggers DH ratchet rotation)
    const aadBA = 'conv1:bob_dev:alice_dev';
    const reply = ratchetEncrypt(dec1.session, 'Hi Alice, E2EE confirmed!', aadBA);
    const decReply = ratchetDecrypt(m2.session, reply.header, reply.ciphertextB64, reply.nonceB64, aadBA);
    expect(decReply.plaintext).toBe('Hi Alice, E2EE confirmed!');
  });

  it('encrypts and verifies group messages via Sender Keys and isolates rotated keys', () => {
    const sk = createGroupSenderKey('group_1', 'user_a', 'dev_a', 42);
    const dist = exportSenderKeyDistribution(sk);

    const enc1 = senderKeyEncrypt(sk, 'Group secret #1', 'group_1');
    const dec1 = senderKeyDecrypt(
      dist,
      enc1.keyId,
      enc1.iteration,
      enc1.ciphertextB64,
      enc1.nonceB64,
      enc1.signatureB64,
      'group_1'
    );
    expect(dec1.plaintext).toBe('Group secret #1');

    // Rotate key (simulating member removal)
    const rotated = createGroupSenderKey('group_1', 'user_a', 'dev_a', 43);
    const enc2 = senderKeyEncrypt(rotated, 'Post-removal secret', 'group_1');
    expect(() =>
      senderKeyDecrypt(
        dec1.state,
        enc2.keyId,
        enc2.iteration,
        enc2.ciphertextB64,
        enc2.nonceB64,
        enc2.signatureB64,
        'group_1'
      )
    ).toThrow(/Sender key ID mismatch/);
  });

  it('encrypts and decrypts binary attachments with AES-256-GCM and rejects tampered ciphertext', () => {
    const original = new TextEncoder().encode('Confidential PDF bytes 1234567890');
    const enc = encryptAttachmentBytes(original);
    expect(enc.ciphertext).not.toEqual(original);

    const dec = decryptAttachmentBytes(enc.ciphertext, enc.mediaKeyB64, enc.ivB64, enc.ciphertextSha256B64);
    expect(new TextDecoder().decode(dec)).toBe('Confidential PDF bytes 1234567890');

    // Tamper 1 byte of ciphertext
    const tampered = new Uint8Array(enc.ciphertext);
    tampered[0] ^= 0xff;
    expect(() =>
      decryptAttachmentBytes(tampered, enc.mediaKeyB64, enc.ivB64, enc.ciphertextSha256B64)
    ).toThrow(/SHA-256 integrity check failed/);
  });

  it('encrypts and restores zero-knowledge E2EE key backup vaults with password verification', () => {
    const aliceOld = generateDeviceKeyBundle('alice_old_web', 5, 1);
    const payload: E2eeKeyBackupPayload = {
      v: 1,
      updatedAt: new Date().toISOString(),
      primaryBundle: aliceOld,
      archivedBundles: [],
      senderKeys: {},
      decryptedMessages: {
        'msg-1': {
          text: 'Check this encrypted photo',
          media: { url: '/uploads/a.enc', mediaKeyB64: 'abc', ivB64: 'def', fileName: 'photo.jpg' },
        },
      },
    };

    const { envelope } = encryptE2eeKeyBackup(payload, 'StrongPass123!');
    expect(envelope.encryptedKeyBackup).not.toContain('alice_old_web');
    expect(envelope.encryptedKeyBackup).not.toContain('photo.jpg');

    const restored = decryptE2eeKeyBackup(
      envelope.encryptedKeyBackup,
      envelope.keyBackupSalt,
      envelope.keyBackupNonce,
      'StrongPass123!'
    );
    expect(restored.payload.primaryBundle.deviceId).toBe('alice_old_web');
    expect(restored.payload.decryptedMessages?.['msg-1']?.media?.fileName).toBe('photo.jpg');

    expect(() =>
      decryptE2eeKeyBackup(
        envelope.encryptedKeyBackup,
        envelope.keyBackupSalt,
        envelope.keyBackupNonce,
        'WrongPass!'
      )
    ).toThrow();
  });

  it('creates stateless X3DH self-envelopes and recovers when peer resets X3DH session', () => {
    const alice = generateDeviceKeyBundle('alice_dev_self', 2, 1);
    const selfRemote = buildSelfRemoteBundle(alice, 'user-alice');
    expect(selfRemote.oneTimePreKey).toBeNull();

    const selfInit = initX3dhSession(alice, selfRemote);
    const selfAad = 'conv_1:alice_dev_self:alice_dev_self';
    const selfEnc = ratchetEncrypt(selfInit.session, JSON.stringify({ v: 1, text: 'My own sent file' }), selfAad);

    const selfRecv = acceptX3dhSession(alice, alice.deviceId, selfEnc.header.x3dh!);
    const selfDec = ratchetDecrypt(selfRecv, selfEnc.header, selfEnc.ciphertextB64, selfEnc.nonceB64, selfAad);
    expect(JSON.parse(selfDec.plaintext).text).toBe('My own sent file');

    // Peer session reset recovery: Bob already had an older session with Alice, then Alice re-inits X3DH
    const bob = generateDeviceKeyBundle('bob_dev_2', 5, 1);
    const bobRemote: RemotePreKeyBundle = buildSelfRemoteBundle(bob, 'user-bob');
    const firstAlice = initX3dhSession(alice, bobRemote);
    const aadAB = `conv_2:${alice.deviceId}:${bob.deviceId}`;
    const firstMsg = ratchetEncrypt(firstAlice.session, 'Old msg', aadAB);
    const bobOldSess = ratchetDecrypt(
      acceptX3dhSession(bob, alice.deviceId, firstMsg.header.x3dh!),
      firstMsg.header,
      firstMsg.ciphertextB64,
      firstMsg.nonceB64,
      aadAB
    ).session;

    // Alice clears storage and creates new identity/X3DH session
    const aliceResetInit = initX3dhSession(alice, bobRemote);
    const resetMsg = ratchetEncrypt(aliceResetInit.session, 'After reset msg', aadAB);

    // Old session fails, fallback acceptX3dhSession succeeds
    expect(() =>
      ratchetDecrypt(bobOldSess, resetMsg.header, resetMsg.ciphertextB64, resetMsg.nonceB64, aadAB)
    ).toThrow();
    const bobRecovered = acceptX3dhSession(bob, alice.deviceId, resetMsg.header.x3dh!);
    const recoveredDec = ratchetDecrypt(
      bobRecovered,
      resetMsg.header,
      resetMsg.ciphertextB64,
      resetMsg.nonceB64,
      aadAB
    );
    expect(recoveredDec.plaintext).toBe('After reset msg');
  });
});
