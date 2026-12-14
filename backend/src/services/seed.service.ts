import argon2 from 'argon2';
import { prisma } from '../database/prisma.js';

const SEEDED_USERS_SUMMARY = [
  { name: 'Alice Johnson', phone: '+10000000001' },
  { name: 'Alice (QA Test)', phone: '+1000000001' },
  { name: 'Bob Smith', phone: '+10000000002' },
  { name: 'Charlie Davis', phone: '+10000000003' },
  { name: 'Shashank', phone: '+918004669175' },
];

export async function seedDemoAccounts(force = false) {
  try {
    if (!force) {
      // Fast-path: avoid Argon2 hashing and multi-table seeding when already initialized
      const [hasAlice, hasAdmin] = await Promise.all([
        prisma.user.findUnique({ where: { phoneNumber: '+10000000001' }, select: { id: true } }),
        prisma.adminUser.findUnique({ where: { email: 'admin@zookd.app' }, select: { id: true } }),
      ]);
      if (hasAlice && hasAdmin) {
        return {
          success: true,
          skipped: true,
          users: SEEDED_USERS_SUMMARY,
          defaultPassword: 'password123 (also accepts Password123!)',
        };
      }
    }

    const defaultPasswordHash = await argon2.hash('password123');

    // Helper to ensure a user exists with profile and password
    const ensureUser = async (data: {
      phoneNumber: string;
      displayName: string;
      username: string;
      bio: string;
      avatarUrl: string;
    }) => {
      let user = await prisma.user.findUnique({
        where: { phoneNumber: data.phoneNumber },
        include: { profile: true },
      });

      if (!user) {
        user = await prisma.user.create({
          data: {
            phoneNumber: data.phoneNumber,
            passwordHash: defaultPasswordHash,
            subscriptionStatus: 'ACTIVE',
            subscriptionPlan: 'Annual Demo',
            subscriptionActivatedAt: new Date(),
            subscriptionExpiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
            profile: {
              create: {
                displayName: data.displayName,
                username: data.username,
                bio: data.bio,
                avatarUrl: data.avatarUrl,
                isOnline: true,
              },
            },
          },
          include: { profile: true },
        });
        console.log(`👤 [SEED] Created demo user: ${data.displayName} (${data.phoneNumber})`);
      } else if (!user.passwordHash || force || user.subscriptionStatus === 'NONE') {
        user = await prisma.user.update({
          where: { id: user.id },
          data: {
            ...(!user.passwordHash || force ? { passwordHash: defaultPasswordHash } : {}),
            ...(user.subscriptionStatus === 'NONE'
              ? {
                  subscriptionStatus: 'ACTIVE',
                  subscriptionPlan: 'Annual Demo',
                  subscriptionActivatedAt: new Date(),
                  subscriptionExpiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
                }
              : {}),
          },
          include: { profile: true },
        });
      }

      return user;
    };

    // 1. Ensure all 5 demo users exist
    const alice = await ensureUser({
      phoneNumber: '+10000000001',
      displayName: 'Alice Johnson',
      username: 'alice',
      bio: 'Hey there! Available for audio calls.',
      avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150',
    });

    await ensureUser({
      phoneNumber: '+1000000001',
      displayName: 'Alice (QA Test)',
      username: 'alicetest',
      bio: 'QA testing account for Zookd Messenger',
      avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150',
    });

    const bob = await ensureUser({
      phoneNumber: '+10000000002',
      displayName: 'Bob Smith',
      username: 'bob',
      bio: 'Building awesome apps with React Native & Expo.',
      avatarUrl: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
    });

    const charlie = await ensureUser({
      phoneNumber: '+10000000003',
      displayName: 'Charlie Davis',
      username: 'charlie',
      bio: 'Coffee, code, and cross-platform communication.',
      avatarUrl: 'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?w=150',
    });

    const shashank = await ensureUser({
      phoneNumber: '+918004669175',
      displayName: 'Shashank',
      username: 'shashank',
      bio: 'Zookd Messenger developer.',
      avatarUrl: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
    });

    // 2. Ensure Friendships exist
    const ensureFriendship = async (userId: string, friendId: string) => {
      const existing = await prisma.friendship.findUnique({
        where: { userId_friendId: { userId, friendId } },
      });
      if (!existing) {
        await prisma.friendship.create({ data: { userId, friendId } });
      }
    };

    await ensureFriendship(alice.id, bob.id);
    await ensureFriendship(bob.id, alice.id);
    await ensureFriendship(shashank.id, alice.id);
    await ensureFriendship(alice.id, shashank.id);
    await ensureFriendship(shashank.id, bob.id);
    await ensureFriendship(bob.id, shashank.id);

    // 3. Ensure Pending Friend Request: Charlie -> Alice
    const existingReq = await prisma.friendRequest.findFirst({
      where: { senderId: charlie.id, recipientId: alice.id },
    });
    if (!existingReq) {
      await prisma.friendRequest.create({
        data: {
          senderId: charlie.id,
          recipientId: alice.id,
          status: 'PENDING',
        },
      });
    }

    // 4. Ensure Private Conversation between Alice and Bob
    let aliceBobConv = await prisma.conversation.findFirst({
      where: {
        type: 'PRIVATE',
        AND: [
          { participants: { some: { userId: alice.id } } },
          { participants: { some: { userId: bob.id } } },
        ],
      },
    });

    if (!aliceBobConv) {
      aliceBobConv = await prisma.conversation.create({
        data: {
          type: 'PRIVATE',
          participants: {
            create: [{ userId: alice.id }, { userId: bob.id }],
          },
        },
      });

      await prisma.message.create({
        data: {
          conversationId: aliceBobConv.id,
          senderId: bob.id,
          content: 'Hey Alice! Glad we connected as friends on Messenger.',
          clientGeneratedId: 'seed-msg-bob-1',
          receipts: {
            create: [
              { userId: bob.id, status: 'SENT' },
              { userId: alice.id, status: 'READ' },
            ],
          },
        },
      });
    }

    // 5. Ensure Private Conversation between Shashank and Alice
    let shashankAliceConv = await prisma.conversation.findFirst({
      where: {
        type: 'PRIVATE',
        AND: [
          { participants: { some: { userId: shashank.id } } },
          { participants: { some: { userId: alice.id } } },
        ],
      },
    });

    if (!shashankAliceConv) {
      shashankAliceConv = await prisma.conversation.create({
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
    }

    // 6. Ensure Group Conversation "Project Architects"
    let groupConv = await prisma.conversation.findFirst({
      where: {
        type: 'GROUP',
        name: 'Project Architects',
      },
    });

    if (!groupConv) {
      groupConv = await prisma.conversation.create({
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
    }

    // 7. Ensure default multi-role Admin Panel accounts exist
    const defaultAdminPasswordHash = await argon2.hash('Admin123!');
    const defaultAdmins = [
      { email: 'admin@zookd.app', name: 'Shashank (Super Admin)', role: 'SUPER_ADMIN' },
      { email: 'mod@zookd.app', name: 'Zookd Moderator', role: 'MODERATOR' },
      { email: 'support@zookd.app', name: 'Zookd Support', role: 'SUPPORT' },
      { email: 'auditor@zookd.app', name: 'Zookd Auditor', role: 'AUDITOR' },
    ];
    for (const adm of defaultAdmins) {
      const existingAdm = await prisma.adminUser.findUnique({ where: { email: adm.email } });
      if (!existingAdm) {
        await prisma.adminUser.create({
          data: {
            email: adm.email,
            name: adm.name,
            role: adm.role,
            passwordHash: defaultAdminPasswordHash,
            isActive: true,
          },
        });
      }
    }

    console.log('✅ [SEED] Demo accounts verified in database.');
    return {
      success: true,
      users: SEEDED_USERS_SUMMARY,
      defaultPassword: 'password123 (also accepts Password123!)',
    };
  } catch (err: any) {
    console.error('⚠️ [SEED] Could not complete demo account seed:', err.message);
    throw err;
  }
}
