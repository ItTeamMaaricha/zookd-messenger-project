import { describe, it, expect, vi, beforeEach } from 'vitest';
import { updateProfileSchema } from '@messenger/shared';
import {
  DUPLICATE_USERNAME_MESSAGE,
  UsersService,
  canViewerSeePhoneNumber,
} from '../src/modules/users/users.service.js';
import { prisma } from '../src/database/prisma.js';
import { storageService } from '../src/services/storage.service.js';

describe('Profile Settings, Username Uniqueness & Avatar APIs', () => {
  const usersService = new UsersService();

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('validates username format and avatarUrl paths in updateProfileSchema', () => {
    expect(
      updateProfileSchema.partial().safeParse({
        displayName: 'Alice Johnson',
        username: 'alice_01',
        avatarUrl: '/uploads/avatar_123.jpg',
      }).success
    ).toBe(true);

    expect(
      updateProfileSchema.partial().safeParse({
        avatarUrl: 'https://cdn.example.com/avatar.jpg',
      }).success
    ).toBe(true);

    expect(
      updateProfileSchema.partial().safeParse({
        username: 'ab', // too short
      }).success
    ).toBe(false);

    expect(
      updateProfileSchema.partial().safeParse({
        username: 'bad username!', // invalid chars
      }).success
    ).toBe(false);
  });

  it('reports duplicate username as unavailable (case-insensitive) and unused username as available', async () => {
    const findFirstSpy = vi
      .spyOn(prisma.userProfile, 'findFirst')
      .mockResolvedValueOnce({ id: 'other-profile-id' } as any)
      .mockResolvedValueOnce(null);

    const taken = await usersService.checkUsernameAvailability('user-1', 'Alice');
    expect(taken.available).toBe(false);
    expect(taken.username).toBe('alice');
    expect(taken.message).toBe(DUPLICATE_USERNAME_MESSAGE);

    const available = await usersService.checkUsernameAvailability('user-1', 'Alice_New');
    expect(available.available).toBe(true);
    expect(available.username).toBe('alice_new');
    expect(findFirstSpy).toHaveBeenCalledTimes(2);
  });

  it('rejects updating profile with a duplicate username with 409 Conflict', async () => {
    vi.spyOn(prisma.userProfile, 'findFirst').mockResolvedValueOnce({
      id: 'other-profile-id',
      userId: 'user-2',
      username: 'bob',
    } as any);

    await expect(
      usersService.updateProfile('user-1', { username: 'Bob', displayName: 'Alice' })
    ).rejects.toMatchObject({
      statusCode: 409,
      message: DUPLICATE_USERNAME_MESSAGE,
    });
  });

  it('updates avatar via storageService, cleans up previous avatar, and supports removeAvatar', async () => {
    vi.spyOn(prisma.userProfile, 'findUnique').mockResolvedValue({
      userId: 'user-1',
      avatarUrl: '/uploads/old_avatar.jpg',
    } as any);

    const saveSpy = vi.spyOn(storageService, 'saveFile').mockResolvedValue({
      url: '/uploads/new_avatar.jpg',
      storageKey: 'new_avatar.jpg',
      size: 1024,
      mimeType: 'image/jpeg',
    } as any);
    const deleteSpy = vi.spyOn(storageService, 'deleteFile').mockResolvedValue(true);

    vi.spyOn(prisma.userProfile, 'upsert').mockResolvedValue({
      id: 'prof-1',
      userId: 'user-1',
      displayName: 'Alice',
      username: 'alice',
      avatarUrl: '/uploads/new_avatar.jpg',
      lastSeenPrivacy: 'FRIENDS_ONLY',
      isOnlineVisible: true,
      readReceiptsEnabled: true,
      themeMode: 'DARK',
      primaryColor: 'emerald',
    } as any);

    const updated = await usersService.updateAvatar('user-1', {
      originalname: 'avatar.jpg',
      buffer: Buffer.from('fake-img'),
      mimetype: 'image/jpeg',
    });

    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(deleteSpy).toHaveBeenCalledWith('/uploads/old_avatar.jpg');
    expect(updated.avatarUrl).toBe('/uploads/new_avatar.jpg');

    await expect(
      usersService.updateAvatar('user-1', {
        originalname: 'doc.pdf',
        buffer: Buffer.from('pdf'),
        mimetype: 'application/pdf',
      })
    ).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it('enforces phoneNumberPrivacy on phone discovery, UUID search, and profile visibility', async () => {
    expect(canViewerSeePhoneNumber('EVERYONE', false)).toBe(true);
    expect(canViewerSeePhoneNumber('FRIENDS_ONLY', false)).toBe(false);
    expect(canViewerSeePhoneNumber('FRIENDS_ONLY', true)).toBe(true);
    expect(canViewerSeePhoneNumber('NOBODY', true)).toBe(false);

    expect(updateProfileSchema.partial().safeParse({ phoneNumberPrivacy: 'NOBODY' }).success).toBe(true);
    expect(updateProfileSchema.partial().safeParse({ phoneNumberPrivacy: 'INVALID' }).success).toBe(false);

    const targetUuid = '11111111-1111-1111-1111-111111111111';
    vi.spyOn(prisma.user, 'findMany').mockResolvedValueOnce([
      {
        id: targetUuid,
        phoneNumber: '+10000000002',
        createdAt: new Date(),
        friendships: [], // not friends
        recvFriendRequests: [],
        sentFriendRequests: [],
        profile: {
          displayName: 'Bob Smith',
          username: 'bob',
          bio: null,
          avatarUrl: null,
          isOnline: true,
          isOnlineVisible: true,
          phoneNumberPrivacy: 'FRIENDS_ONLY',
        },
      },
      {
        id: '22222222-2222-2222-2222-222222222222',
        phoneNumber: '+10000000003',
        createdAt: new Date(),
        friendships: [],
        recvFriendRequests: [],
        sentFriendRequests: [],
        profile: {
          displayName: 'Charlie Davis',
          username: 'charlie',
          bio: null,
          avatarUrl: null,
          isOnline: false,
          isOnlineVisible: true,
          phoneNumberPrivacy: 'EVERYONE',
        },
      },
    ] as any);

    // Search by phone prefix: Bob (FRIENDS_ONLY, stranger) must be excluded; Charlie (EVERYONE) included with phoneNumber
    const phoneResults = await usersService.searchUsers('user-1', '+100000000');
    expect(phoneResults).toHaveLength(1);
    expect(phoneResults[0].profile?.username).toBe('charlie');
    expect(phoneResults[0].phoneNumber).toBe('+10000000003');

    // Search by UUID: Bob IS returned by User ID, but phoneNumber is masked (null)
    vi.spyOn(prisma.user, 'findMany').mockResolvedValueOnce([
      {
        id: targetUuid,
        phoneNumber: '+10000000002',
        createdAt: new Date(),
        friendships: [],
        recvFriendRequests: [],
        sentFriendRequests: [],
        profile: {
          displayName: 'Bob Smith',
          username: 'bob',
          bio: null,
          avatarUrl: null,
          isOnline: true,
          isOnlineVisible: true,
          phoneNumberPrivacy: 'FRIENDS_ONLY',
        },
      },
    ] as any);
    const uuidResults = await usersService.searchUsers('user-1', targetUuid);
    expect(uuidResults).toHaveLength(1);
    expect(uuidResults[0].id).toBe(targetUuid);
    expect(uuidResults[0].phoneNumber).toBeNull();
  });
});
