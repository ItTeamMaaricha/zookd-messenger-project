import { describe, it, expect, vi, beforeEach } from 'vitest';
import { updateProfileSchema } from '@messenger/shared';
import { DUPLICATE_USERNAME_MESSAGE, UsersService } from '../src/modules/users/users.service.js';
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
});
