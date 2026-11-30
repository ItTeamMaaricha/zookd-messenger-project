import dotenv from 'dotenv';
dotenv.config();
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding development database...');

  const defaultPasswordHash = await argon2.hash('password123');

  // 1. Clean existing test data
  await prisma.accountDeletionAudit.deleteMany();
  await prisma.callRecord.deleteMany();
  await prisma.messageReceipt.deleteMany();
  await prisma.messageAttachment.deleteMany();
  await prisma.messageDeletedForUser.deleteMany();
  await prisma.message.deleteMany();
  await prisma.conversationParticipant.deleteMany();
  await prisma.groupMember.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.friendship.deleteMany();
  await prisma.friendRequest.deleteMany();
  await prisma.blockedUser.deleteMany();
  await prisma.userSession.deleteMany();
  await prisma.userProfile.deleteMany();
  await prisma.user.deleteMany();

  // 2. Create Users
  const alice = await prisma.user.create({
    data: {
      phoneNumber: '+10000000001',
      passwordHash: defaultPasswordHash,
      profile: {
        create: {
          displayName: 'Alice Johnson',
          username: 'alice',
          bio: 'Hey there! Available for audio calls.',
          avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150',
          isOnline: true,
        },
      },
    },
    include: { profile: true },
  });

  // Also support 9-digit US test number +1000000001 (8 zeros) for fast manual QA
  await prisma.user.create({
    data: {
      phoneNumber: '+1000000001',
      passwordHash: defaultPasswordHash,
      profile: {
        create: {
          displayName: 'Alice (QA Test)',
          username: 'alicetest',
          bio: 'QA testing account for Zookd Messenger',
          avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150',
          isOnline: true,
        },
      },
    },
  });

  const bob = await prisma.user.create({
    data: {
      phoneNumber: '+10000000002',
      passwordHash: defaultPasswordHash,
      profile: {
        create: {
          displayName: 'Bob Smith',
          username: 'bob',
          bio: 'Building awesome apps with React Native & Expo.',
          avatarUrl: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
          isOnline: false,
        },
      },
    },
    include: { profile: true },
  });

  const charlie = await prisma.user.create({
    data: {
      phoneNumber: '+10000000003',
      passwordHash: defaultPasswordHash,
      profile: {
        create: {
          displayName: 'Charlie Davis',
          username: 'charlie',
          bio: 'Coffee, code, and cross-platform communication.',
          avatarUrl: 'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?w=150',
          isOnline: true,
        },
      },
    },
    include: { profile: true },
  });

  const shashank = await prisma.user.create({
    data: {
      phoneNumber: '+918004669175',
      passwordHash: defaultPasswordHash,
      profile: {
        create: {
          displayName: 'Shashank',
          username: 'shashank',
          bio: 'Zookd Messenger developer.',
          avatarUrl: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
          isOnline: true,
        },
      },
    },
    include: { profile: true },
  });

  console.log(`👤 Created Users: Alice (${alice.id}), Bob (${bob.id}), Charlie (${charlie.id})`);

  // 3. Create Friendships between Alice, Bob, and Shashank
  await prisma.friendship.createMany({
    data: [
      { userId: alice.id, friendId: bob.id },
      { userId: bob.id, friendId: alice.id },
      { userId: shashank.id, friendId: alice.id },
      { userId: alice.id, friendId: shashank.id },
      { userId: shashank.id, friendId: bob.id },
      { userId: bob.id, friendId: shashank.id },
    ],
  });
  console.log('🤝 Created Friendships between Alice, Bob, and Shashank');

  // 4. Create Pending Friend Request: Charlie -> Alice
  await prisma.friendRequest.create({
    data: {
      senderId: charlie.id,
      recipientId: alice.id,
      status: 'PENDING',
    },
  });
  console.log('📩 Created Friend Request from Charlie to Alice');

  // 5. Create Private Conversation between Alice and Bob
  const privateConv = await prisma.conversation.create({
    data: {
      type: 'PRIVATE',
      participants: {
        create: [{ userId: alice.id }, { userId: bob.id }],
      },
    },
  });

  // Seed sample messages
  const msg1 = await prisma.message.create({
    data: {
      conversationId: privateConv.id,
      senderId: bob.id,
      content: 'Hey Alice! Glad we connected as friends on Messenger.',
      clientGeneratedId: 'seed-msg-1',
      receipts: {
        create: [
          { userId: bob.id, status: 'SENT' },
          { userId: alice.id, status: 'READ' },
        ],
      },
    },
  });

  const msg2 = await prisma.message.create({
    data: {
      conversationId: privateConv.id,
      senderId: alice.id,
      content: 'Hey Bob! The audio calling and real-time messaging work smoothly.',
      clientGeneratedId: 'seed-msg-2',
      receipts: {
        create: [
          { userId: alice.id, status: 'SENT' },
          { userId: bob.id, status: 'DELIVERED' },
        ],
      },
    },
  });

  console.log(`💬 Created sample conversation with 2 messages`);

  // 6. Create Group Conversation
  const groupConv = await prisma.conversation.create({
    data: {
      type: 'GROUP',
      name: 'Project Architects',
      description: 'Production-ready messenger team discussion.',
      participants: {
        create: [{ userId: alice.id }, { userId: bob.id }, { userId: shashank.id }],
      },
      groupMembers: {
        create: [
          { userId: alice.id, role: 'ADMIN' },
          { userId: bob.id, role: 'MEMBER' },
          { userId: shashank.id, role: 'ADMIN' },
        ],
      },
    },
  });

  // 7. Create Private Conversation between Shashank and Alice
  const shashankAliceConv = await prisma.conversation.create({
    data: {
      type: 'PRIVATE',
      participants: {
        create: [{ userId: shashank.id }, { userId: alice.id }],
      },
    },
  });

  await prisma.message.create({
    data: {
      conversationId: shashankAliceConv.id,
      senderId: alice.id,
      content: 'Welcome back Shashank! Ready for testing messages and audio calls.',
      clientGeneratedId: 'seed-msg-shashank-1',
      receipts: {
        create: [
          { userId: alice.id, status: 'SENT' },
          { userId: shashank.id, status: 'DELIVERED' },
        ],
      },
    },
  });

  console.log(`👥 Created Group Conversation: ${groupConv.name}`);
  console.log('✅ Seed completed successfully!');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

