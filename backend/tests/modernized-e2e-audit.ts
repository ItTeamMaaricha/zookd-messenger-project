import fs from 'fs';
import path from 'path';
import { io, Socket } from 'socket.io-client';
import {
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
  SOCKET_EVENTS,
  ACCOUNT_DELETION_CONFIRM_PHRASE,
} from '@messenger/shared';

const BASE_URL = 'http://127.0.0.1:4000';
const API_URL = `${BASE_URL}/api/v1`;

function assert(cond: any, msg: string) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

async function req(endpoint: string, options: RequestInit = {}, token?: string) {
  const res = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function connectSocket(token: string, deviceId: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = io(BASE_URL, {
      auth: { token, deviceId },
      transports: ['websocket'],
    });
    const t = setTimeout(() => reject(new Error(`Socket connect timeout for ${deviceId}`)), 6000);
    s.on('connect', () => {
      clearTimeout(t);
      resolve(s);
    });
    s.on('connect_error', (err) => {
      clearTimeout(t);
      reject(err);
    });
  });
}

function waitForEvent<T = any>(socket: Socket, event: string, timeoutMs = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for socket event '${event}'`));
    }, timeoutMs);
    const handler = (payload: T) => {
      clearTimeout(t);
      resolve(payload);
    };
    socket.once(event, handler);
  });
}

async function run() {
  console.log('\n========================================================');
  console.log('🔐 ZOOKD MODERNIZED E2E, SOCKET & SFU LIVE AUDIT');
  console.log('========================================================\n');

  // 1. Login seeded users
  const aliceAuth = (await req('/auth/login', { method: 'POST', body: JSON.stringify({ phoneNumber: '+10000000001', password: 'password123' }) })).data.data;
  const bobAuth = (await req('/auth/login', { method: 'POST', body: JSON.stringify({ phoneNumber: '+10000000002', password: 'password123' }) })).data.data;
  const shashankAuth = (await req('/auth/login', { method: 'POST', body: JSON.stringify({ phoneNumber: '+918004669175', password: 'password123' }) })).data.data;

  // 2. Register E2EE device key bundles
  const aBundle = generateDeviceKeyBundle(`e2ee_a_${Date.now()}`, 10, 1);
  const bBundle = generateDeviceKeyBundle(`e2ee_b_${Date.now()}`, 10, 1);
  const sBundle = generateDeviceKeyBundle(`e2ee_s_${Date.now()}`, 10, 1);

  const registerDev = async (token: string, b: any) => {
    const r = await req('/devices/register', {
      method: 'POST',
      body: JSON.stringify({
        deviceId: b.deviceId,
        deviceName: 'AuditDevice',
        platform: 'web',
        registrationId: b.registrationId,
        identityDhPublicKey: b.identityDhPublicKeyB64,
        identitySigningPublicKey: b.identitySigningPublicKeyB64,
        signedPreKeyId: b.signedPreKeyId,
        signedPreKeyPublic: b.signedPreKeyPublicB64,
        signedPreKeySignature: b.signedPreKeySignatureB64,
        oneTimePreKeys: b.oneTimePreKeys.map((k: any) => ({ keyId: k.keyId, publicKey: k.publicKeyB64 })),
      }),
    }, token);
    assert(r.status === 201, `Device register failed: ${JSON.stringify(r.data)}`);
  };

  await registerDev(aliceAuth.accessToken, aBundle);
  await registerDev(bobAuth.accessToken, bBundle);
  await registerDev(shashankAuth.accessToken, sBundle);
  console.log('✅ PASS: Registered E2EE devices for Alice, Bob, and Shashank');

  // 3. Connect Socket.IO for Alice, Bob, and Shashank
  const sockA = await connectSocket(aliceAuth.accessToken, aBundle.deviceId);
  const sockB = await connectSocket(bobAuth.accessToken, bBundle.deviceId);
  const sockS = await connectSocket(shashankAuth.accessToken, sBundle.deviceId);
  console.log('✅ PASS: Connected authenticated Socket.IO clients');

  try {
    // 4. 1-on-1 E2EE real-time message + reaction + pin + edit + delete
    const convId = (await req('/conversations/private', { method: 'POST', body: JSON.stringify({ recipientId: bobAuth.user.id }) }, aliceAuth.accessToken)).data.data.id;
    sockA.emit('conversation:join', { conversationId: convId });
    sockB.emit('conversation:join', { conversationId: convId });

    const bobRemote = (await req(`/devices/user/${bobAuth.user.id}/bundles`, {}, aliceAuth.accessToken)).data.data.find((d: any) => d.deviceId === bBundle.deviceId);
    assert(bobRemote, 'Bob remote prekey bundle found');

    const { session: aSess } = initX3dhSession(aBundle, bobRemote);
    const enc1 = ratchetEncrypt(aSess, JSON.stringify({ v: 1, text: 'Secret RT Hello' }), `${convId}:${aBundle.deviceId}:${bBundle.deviceId}`);

    const bobNewMsgPromise = waitForEvent<any>(sockB, SOCKET_EVENTS.MESSAGE_NEW);
    const sendRes = await req('/messages', {
      method: 'POST',
      body: JSON.stringify({
        conversationId: convId,
        content: 'SHOULD_NEVER_BE_STORED',
        clientGeneratedId: `rt_e2ee_${Date.now()}`,
        isEncrypted: true,
        senderDeviceId: aBundle.deviceId,
        envelopes: [
          {
            recipientUserId: bobAuth.user.id,
            recipientDeviceId: bBundle.deviceId,
            ciphertext: enc1.ciphertextB64,
            nonce: enc1.nonceB64,
            dhPublicKey: enc1.header.dhPublicKeyB64,
            pn: enc1.header.pn,
            n: enc1.header.n,
            x3dhHeader: enc1.header.x3dh,
          },
        ],
      }),
    }, aliceAuth.accessToken);
    assert(sendRes.status === 201, 'Encrypted message sent');
    assert(sendRes.data.data.content === '[Encrypted Message]', 'Server stored opaque placeholder instead of plaintext');

    const deliveredMsg = await bobNewMsgPromise;
    assert(deliveredMsg.envelopes.every((e: any) => e.recipientUserId === bobAuth.user.id), 'Bob only received Bob envelopes');
    const bSess = acceptX3dhSession(bBundle, aBundle.deviceId, deliveredMsg.envelopes[0].x3dhHeader);
    const dec1 = ratchetDecrypt(
      bSess,
      { dhPublicKeyB64: deliveredMsg.envelopes[0].dhPublicKey, pn: deliveredMsg.envelopes[0].pn, n: deliveredMsg.envelopes[0].n },
      deliveredMsg.envelopes[0].ciphertext,
      deliveredMsg.envelopes[0].nonce,
      `${convId}:${aBundle.deviceId}:${bBundle.deviceId}`
    );
    assert(JSON.parse(dec1.plaintext).text === 'Secret RT Hello', 'Bob decrypted real-time Socket.IO E2EE message');
    console.log('✅ PASS: Real-time 1-on-1 E2EE Socket.IO delivery & decryption verified');

    // Reaction + Pin + Edit + Delete broadcast
    const reactEventPromise = waitForEvent<any>(sockA, SOCKET_EVENTS.MESSAGE_REACTION);
    await req(`/messages/${deliveredMsg.id}/reactions`, { method: 'POST', body: JSON.stringify({ emoji: '🔥' }) }, bobAuth.accessToken);
    const reactEvt = await reactEventPromise;
    assert(reactEvt.reactions.some((r: any) => r.emoji === '🔥'), 'Alice received real-time emoji reaction');

    const pinEventPromise = waitForEvent<any>(sockB, SOCKET_EVENTS.MESSAGE_PINNED);
    await req(`/messages/${deliveredMsg.id}/pin`, { method: 'POST', body: JSON.stringify({ pinned: true }) }, aliceAuth.accessToken);
    const pinEvt = await pinEventPromise;
    assert(pinEvt.isPinned === true, 'Bob received real-time pin event');

    // Edit E2EE message and verify Bob receives his own envelope & decrypts updated text
    const encEdit = ratchetEncrypt(enc1.session, JSON.stringify({ v: 1, text: 'Secret RT Edited!' }), `${convId}:${aBundle.deviceId}:${bBundle.deviceId}`);
    const editEventPromise = waitForEvent<any>(sockB, SOCKET_EVENTS.MESSAGE_EDITED);
    const editRes = await req(`/messages/${deliveredMsg.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        content: '[Encrypted Message]',
        isEncrypted: true,
        envelopes: [
          {
            recipientUserId: bobAuth.user.id,
            recipientDeviceId: bBundle.deviceId,
            ciphertext: encEdit.ciphertextB64,
            nonce: encEdit.nonceB64,
            dhPublicKey: encEdit.header.dhPublicKeyB64,
            pn: encEdit.header.pn,
            n: encEdit.header.n,
            x3dhHeader: encEdit.header.x3dh,
          },
        ],
      }),
    }, aliceAuth.accessToken);
    assert(editRes.status === 200 && editRes.data.data.isEdited === true, 'Encrypted message edited via HTTP');
    const editedEvt = await editEventPromise;
    assert(editedEvt.isEdited === true && editedEvt.envelopes.some((e: any) => e.recipientUserId === bobAuth.user.id), 'Bob received his edited envelope over Socket.IO');
    const decEdit = ratchetDecrypt(
      dec1.session,
      { dhPublicKeyB64: editedEvt.envelopes[0].dhPublicKey, pn: editedEvt.envelopes[0].pn, n: editedEvt.envelopes[0].n },
      editedEvt.envelopes[0].ciphertext,
      editedEvt.envelopes[0].nonce,
      `${convId}:${aBundle.deviceId}:${bBundle.deviceId}`
    );
    assert(JSON.parse(decEdit.plaintext).text === 'Secret RT Edited!', 'Bob decrypted real-time edited E2EE message');

    const delEventPromise = waitForEvent<any>(sockB, SOCKET_EVENTS.MESSAGE_DELETED);
    await req(`/messages/${deliveredMsg.id}?deleteForEveryone=true`, { method: 'DELETE' }, aliceAuth.accessToken);
    const delEvt = await delEventPromise;
    assert(delEvt.deleteForEveryone === true, 'Bob received real-time delete-for-everyone');
    console.log('✅ PASS: Real-time Reaction, Pin, E2EE Edit, and Delete-for-Everyone broadcasts verified');

    // 5. Group E2EE Sender Keys
    const grpRes = await req('/groups', {
      method: 'POST',
      body: JSON.stringify({ name: 'E2EE Audit Group', memberIds: [bobAuth.user.id, shashankAuth.user.id] }),
    }, aliceAuth.accessToken);
    assert(grpRes.status === 201, 'Created group for E2EE test');
    const groupId = grpRes.data.data.id;

    const sk = createGroupSenderKey(groupId, aliceAuth.user.id, aBundle.deviceId, 999);
    const dist = exportSenderKeyDistribution(sk);
    const grpEnc = senderKeyEncrypt(sk, JSON.stringify({ v: 1, text: 'Group E2EE Secret' }), groupId);

    // Pairwise distribute to Shashank's audit device
    const sRemote = (await req(`/devices/user/${shashankAuth.user.id}/bundles`, {}, aliceAuth.accessToken)).data.data.find((d: any) => d.deviceId === sBundle.deviceId);
    const { session: aToS } = initX3dhSession(aBundle, sRemote);
    const pwS = ratchetEncrypt(aToS, JSON.stringify({ v: 1, text: 'Group E2EE Secret', senderKeyDistribution: dist }), `${groupId}:${aBundle.deviceId}:${sBundle.deviceId}`);

    const grpMsgRes = await req('/messages', {
      method: 'POST',
      body: JSON.stringify({
        conversationId: groupId,
        content: 'Group E2EE Secret',
        clientGeneratedId: `grp_${Date.now()}`,
        isEncrypted: true,
        senderDeviceId: aBundle.deviceId,
        envelopes: [
          {
            recipientUserId: shashankAuth.user.id,
            recipientDeviceId: sBundle.deviceId,
            ciphertext: pwS.ciphertextB64,
            nonce: pwS.nonceB64,
            dhPublicKey: pwS.header.dhPublicKeyB64,
            pn: pwS.header.pn,
            n: pwS.header.n,
            x3dhHeader: pwS.header.x3dh,
            senderKeyId: grpEnc.keyId,
            senderKeyIteration: grpEnc.iteration,
            senderKeySignature: grpEnc.signatureB64,
          },
        ],
      }),
    }, aliceAuth.accessToken);
    assert(grpMsgRes.data.data.content === '[Encrypted Message]', 'Group message stored server-blind');
    const sMsgs = (await req(`/messages/${groupId}`, {}, shashankAuth.accessToken)).data.data.messages;
    const sEnv = sMsgs[0].envelopes[0];
    const sSess = acceptX3dhSession(sBundle, aBundle.deviceId, sEnv.x3dhHeader);
    const sDec = ratchetDecrypt(sSess, { dhPublicKeyB64: sEnv.dhPublicKey, pn: sEnv.pn, n: sEnv.n }, sEnv.ciphertext, sEnv.nonce, `${groupId}:${aBundle.deviceId}:${sBundle.deviceId}`);
    const parsedDist = JSON.parse(sDec.plaintext).senderKeyDistribution;
    const grpEnc2 = senderKeyEncrypt(grpEnc.state, 'Second group message via SenderKey', groupId);
    const decByS = senderKeyDecrypt(parsedDist, grpEnc2.keyId, grpEnc2.iteration, grpEnc2.ciphertextB64, grpEnc2.nonceB64, grpEnc2.signatureB64, groupId);
    assert(decByS.plaintext === 'Second group message via SenderKey', 'Shashank decrypted subsequent group message using Sender Key');
    console.log('✅ PASS: Group E2EE Sender Keys + Pairwise Distribution verified');

    // 6. Real-time WebRTC P2P Call Signaling -> Live SFU Escalation
    const incomingPromise = waitForEvent<any>(sockB, SOCKET_EVENTS.CALL_INCOMING);
    const callRes = await req('/calls', { method: 'POST', body: JSON.stringify({ recipientId: bobAuth.user.id, conversationId: convId }) }, aliceAuth.accessToken);
    const callId = callRes.data.data.id;
    sockA.emit(SOCKET_EVENTS.CALL_INITIATE, { callId, recipientId: bobAuth.user.id, conversationId: convId });
    const incoming = await incomingPromise;
    assert(incoming.id === callId, 'Bob received real-time call:incoming');

    const acceptPromise = waitForEvent<any>(sockA, SOCKET_EVENTS.CALL_ACCEPT);
    sockB.emit(SOCKET_EVENTS.CALL_ACCEPT, { callId, targetUserId: aliceAuth.user.id });
    await acceptPromise;

    const offerPromise = waitForEvent<any>(sockB, SOCKET_EVENTS.CALL_OFFER);
    sockA.emit(SOCKET_EVENTS.CALL_OFFER, { callId, targetUserId: bobAuth.user.id, payload: { type: 'offer', sdp: 'v=0' } });
    assert((await offerPromise).payload.type === 'offer', 'Bob received SDP offer');

    const escA = waitForEvent<any>(sockA, SOCKET_EVENTS.CALL_ESCALATED);
    const escB = waitForEvent<any>(sockB, SOCKET_EVENTS.CALL_ESCALATED);
    const invS = waitForEvent<any>(sockS, SOCKET_EVENTS.CALL_PARTICIPANT_INVITED);
    await req(`/calls/${callId}/escalate`, { method: 'POST', body: JSON.stringify({ inviteeUserIds: [shashankAuth.user.id] }) }, aliceAuth.accessToken);

    const [evtA, evtB, evtS] = await Promise.all([escA, escB, invS]);
    assert(evtA.roomName && evtA.roomName === evtB.roomName && evtS.roomName === evtA.roomName, 'All 3 participants received matching SFU room');
    console.log('✅ PASS: Live WebRTC P2P signaling + Active Call SFU Escalation verified');

    // 7. Encrypted media upload + Master Account Deletion physical blob & socket eviction
    const tempPhone = `+1888${Math.floor(1000000 + Math.random() * 9000000)}`;
    const otpR = await req('/auth/send-otp', { method: 'POST', body: JSON.stringify({ phoneNumber: tempPhone }) });
    const tempAuth = (await req('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ phoneNumber: tempPhone, otp: otpR.data.data.devOtp || '123456', password: 'password123', displayName: 'DeleteAuditUser' }),
    })).data.data;

    // Activate subscription via Admin API before testing media upload + deletion
    const adminAuth = (await req('/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@zookd.app', password: 'Admin123!' }),
    })).data.data;
    await req(`/admin/subscriptions/${tempAuth.user.id}/activate`, {
      method: 'POST',
      body: JSON.stringify({ durationType: 'MONTH', planName: 'Audit Media Plan' }),
    }, adminAuth.accessToken);

    const tempSock = await connectSocket(tempAuth.accessToken, 'temp_del_dev');
    const encBlob = encryptAttachmentBytes(new TextEncoder().encode('Temp Encrypted Attachment'));
    const fd = new FormData();
    fd.append('file', new Blob([encBlob.ciphertext], { type: 'application/octet-stream' }), 'temp.bin.enc');
    fd.append('isEncrypted', 'true');
    fd.append('ciphertextSha256', encBlob.ciphertextSha256B64);
    fd.append('originalName', 'temp.bin');
    fd.append('mimeType', 'application/octet-stream');
    const up = (await req('/media/upload', { method: 'POST', body: fd }, tempAuth.accessToken)).data.data;
    const dlUrlRes = await req(`/media/${up.mediaId}/download-url`, {}, tempAuth.accessToken);
    assert(dlUrlRes.status === 200 && dlUrlRes.data.data.isEncrypted === true, 'Media download URL returned');

    const localFilePath = path.resolve(process.cwd(), 'uploads', path.basename(up.url));
    assert(fs.existsSync(localFilePath), 'Encrypted blob exists on disk before account deletion');

    const evictedPromise = waitForEvent<any>(tempSock, SOCKET_EVENTS.ACCOUNT_DELETED);
    const delOtp = (await req('/account-deletion/request', { method: 'POST' }, tempAuth.accessToken)).data.data.devOtp || '123456';
    const delConf = await req('/account-deletion/confirm', {
      method: 'POST',
      body: JSON.stringify({ otp: delOtp, confirmationPhrase: ACCOUNT_DELETION_CONFIRM_PHRASE }),
    }, tempAuth.accessToken);
    assert(delConf.status === 200 && delConf.data.data.status === 'COMPLETED', 'Account deletion completed');
    await evictedPromise;
    assert(!fs.existsSync(localFilePath), 'Encrypted attachment physically purged on Master Account Deletion');
    console.log('✅ PASS: Encrypted Media + Master Account Deletion physical purge & socket eviction verified');

    // 8. User Appearance Preference (Dark/Light/System themeMode + Primary Color) persistence
    const setLightRes = await req('/users/me/appearance', {
      method: 'PATCH',
      body: JSON.stringify({ themeMode: 'LIGHT', primaryColor: 'ocean' }),
    }, aliceAuth.accessToken);
    assert(setLightRes.status === 200 && setLightRes.data.data.themeMode === 'LIGHT' && setLightRes.data.data.primaryColor === 'ocean', 'PATCH /users/me/appearance updated preferences to LIGHT');
    const setSystemRes = await req('/users/me/appearance', {
      method: 'PATCH',
      body: JSON.stringify({ themeMode: 'SYSTEM', primaryColor: 'violet' }),
    }, aliceAuth.accessToken);
    assert(setSystemRes.status === 200 && setSystemRes.data.data.themeMode === 'SYSTEM' && setSystemRes.data.data.primaryColor === 'violet', 'PATCH /users/me/appearance updated preferences to SYSTEM');
    const meCheck = await req('/users/me', {}, aliceAuth.accessToken);
    assert(meCheck.status === 200 && meCheck.data.data.profile.themeMode === 'SYSTEM' && meCheck.data.data.profile.primaryColor === 'violet', 'GET /users/me reflects persisted SYSTEM themeMode & primaryColor');
    await req('/users/me/appearance', {
      method: 'PATCH',
      body: JSON.stringify({ themeMode: 'DARK', primaryColor: 'emerald' }),
    }, aliceAuth.accessToken);
    console.log('✅ PASS: Backend appearance preference (LIGHT/SYSTEM + primaryColor) persisted & restored');
  } finally {
    await req(`/devices/${aBundle.deviceId}`, { method: 'DELETE' }, aliceAuth.accessToken).catch(() => {});
    await req(`/devices/${bBundle.deviceId}`, { method: 'DELETE' }, bobAuth.accessToken).catch(() => {});
    await req(`/devices/${sBundle.deviceId}`, { method: 'DELETE' }, shashankAuth.accessToken).catch(() => {});
    sockA.disconnect();
    sockB.disconnect();
    sockS.disconnect();
  }

  console.log('\n🎉 ALL MODERNIZED LIVE E2EE, MEDIA, SOCKET & SFU CHECKS PASSED!\n');
}

run().catch((err) => {
  console.error('❌ E2E AUDIT FAILED:', err);
  process.exit(1);
});
