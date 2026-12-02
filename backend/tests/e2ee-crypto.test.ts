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
  RemotePreKeyBundle,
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
});
