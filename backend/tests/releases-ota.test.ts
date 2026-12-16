import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ReleasesService } from '../src/modules/releases/releases.service.js';
import { prisma } from '../src/database/prisma.js';
import { storageService } from '../src/services/storage.service.js';
import { notificationsService } from '../src/modules/notifications/notifications.service.js';
import { NotificationType, SOCKET_EVENTS } from '@messenger/shared';
import { SocketServer } from '../src/sockets/socket.server.js';

describe('ReleasesService (F-Droid Style Android OTA & Neon Releases)', () => {
  let releasesService: ReleasesService;

  beforeEach(() => {
    vi.restoreAllMocks();
    releasesService = new ReleasesService();
  });

  it('detects when a newer Android versionCode exists in Neon PostgreSQL', async () => {
    const mockRow = {
      id: 'rel-2',
      platform: 'ANDROID',
      versionName: '1.1.0',
      versionCode: 2,
      storageKey: 'releases/android/zookd-messenger-v1.1.0-b2.apk',
      fileName: 'zookd-messenger-v1.1.0-b2.apk',
      fileSize: 134_600_000,
      sha256: 'abc123sha256',
      releaseTitle: 'F-Droid OTA Updater',
      features: ['Automatic background update checks', 'Native PackageInstaller launcher'],
      fixes: ['Improved WebRTC reconnect flow'],
      releaseNotes: 'First OTA self-updating release.',
      isMandatory: false,
      isPublished: true,
      publishedById: null,
      publishedAt: new Date('2026-12-16T10:00:00.000Z'),
      createdAt: new Date('2026-12-16T10:00:00.000Z'),
      updatedAt: new Date('2026-12-16T10:00:00.000Z'),
    };

    vi.spyOn(prisma.appRelease, 'findFirst').mockResolvedValue(mockRow as any);
    vi.spyOn(storageService, 'isRemoteEnabled').mockReturnValue(true);
    vi.spyOn(storageService, 'getDownloadUrl').mockResolvedValue(
      'https://storage.neon.tech/uploads/releases/v1.1.0.apk?sig=ok'
    );

    const checkOlder = await releasesService.checkForAndroidUpdate(1);
    expect(checkOlder.updateAvailable).toBe(true);
    expect(checkOlder.currentVersionCode).toBe(1);
    expect(checkOlder.latestRelease?.versionCode).toBe(2);
    expect(checkOlder.latestRelease?.features).toEqual([
      'Automatic background update checks',
      'Native PackageInstaller launcher',
    ]);
    expect(checkOlder.latestRelease?.fixes).toEqual(['Improved WebRTC reconnect flow']);

    const checkSame = await releasesService.checkForAndroidUpdate(2);
    expect(checkSame.updateAvailable).toBe(false);
    expect(checkSame.latestRelease?.versionName).toBe('1.1.0');
  });

  it('publishes a release to Neon DB, emits socket event, and sends APP_UPDATE notifications', async () => {
    const createdRow = {
      id: 'rel-3',
      platform: 'ANDROID',
      versionName: '1.2.0',
      versionCode: 3,
      storageKey: 'releases/android/v1.2.0-b3.apk',
      fileName: 'zookd-messenger-v1.2.0-b3.apk',
      fileSize: 140_000_000,
      sha256: 'deadbeef1234',
      releaseTitle: 'Zookd v1.2.0',
      features: ['Faster E2EE key sync'],
      fixes: ['Fixed notification badge clearing'],
      releaseNotes: 'Smooth update',
      isMandatory: true,
      isPublished: true,
      publishedById: 'admin-1',
      publishedAt: new Date('2026-12-16T12:00:00.000Z'),
      createdAt: new Date('2026-12-16T12:00:00.000Z'),
      updatedAt: new Date('2026-12-16T12:00:00.000Z'),
    };

    vi.spyOn(prisma.appRelease, 'findUnique').mockResolvedValueOnce(null);
    vi.spyOn(prisma.appRelease, 'create').mockResolvedValueOnce(createdRow as any);
    vi.spyOn(storageService, 'isRemoteEnabled').mockReturnValue(false);

    const mockEmit = vi.fn();
    vi.spyOn(SocketServer, 'getInstance').mockReturnValue({
      getIo: () => ({ emit: mockEmit }),
    } as any);

    vi.spyOn(prisma.user, 'findMany').mockResolvedValueOnce([
      { id: 'user-1' },
      { id: 'user-2' },
    ] as any);
    const dispatchSpy = vi
      .spyOn(notificationsService, 'createAndDispatch')
      .mockResolvedValue({} as any);

    const res = await releasesService.publishRelease({
      versionName: '1.2.0',
      versionCode: 3,
      releaseTitle: 'Zookd v1.2.0',
      features: 'Faster E2EE key sync',
      fixes: '- Fixed notification badge clearing',
      releaseNotes: 'Smooth update',
      isMandatory: true,
      storageKey: 'releases/android/v1.2.0-b3.apk',
      fileSize: 140_000_000,
      sha256: 'deadbeef1234',
      publishedById: 'admin-1',
    });

    expect(res.release.versionCode).toBe(3);
    expect(res.release.features).toEqual(['Faster E2EE key sync']);
    expect(res.release.fixes).toEqual(['Fixed notification badge clearing']);
    expect(res.notifiedUsersCount).toBe(2);

    expect(mockEmit).toHaveBeenCalledWith(
      SOCKET_EVENTS.APP_UPDATE_AVAILABLE,
      expect.objectContaining({
        release: expect.objectContaining({ versionCode: 3, versionName: '1.2.0' }),
      })
    );

    expect(dispatchSpy).toHaveBeenCalledTimes(2);
    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: 'user-1',
        type: NotificationType.APP_UPDATE,
      })
    );
  });

  it('deletes unreferenced release objects cleanly', async () => {
    vi.spyOn(prisma.appRelease, 'findUnique').mockResolvedValueOnce({
      id: 'rel-old',
      storageKey: 'releases/android/old.apk',
    } as any);
    vi.spyOn(prisma.appRelease, 'delete').mockResolvedValueOnce({} as any);
    vi.spyOn(prisma.appRelease, 'count').mockResolvedValueOnce(0);
    const deleteFileSpy = vi.spyOn(storageService, 'deleteFile').mockResolvedValueOnce(true);

    await releasesService.deleteRelease('rel-old');
    expect(deleteFileSpy).toHaveBeenCalledWith('releases/android/old.apk');
  });
});
