import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  DEFAULT_PRIMARY_COLOR,
  DEFAULT_THEME_MODE,
  THEME_PRIMARY_COLORS,
  getPrimaryColorOption,
  getThemePalette,
  updateAppearanceSchema,
} from '@messenger/shared';
import { UsersService } from '../src/modules/users/users.service.js';
import { prisma } from '../src/database/prisma.js';

describe('Appearance Preferences (Dark/Light Theme & Primary Colors)', () => {
  const usersService = new UsersService();

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('validates themeMode (DARK, LIGHT, SYSTEM) and primaryColor via updateAppearanceSchema', () => {
    expect(updateAppearanceSchema.safeParse({ themeMode: 'LIGHT', primaryColor: 'ocean' }).success).toBe(true);
    expect(updateAppearanceSchema.safeParse({ themeMode: 'DARK' }).success).toBe(true);
    expect(updateAppearanceSchema.safeParse({ themeMode: 'SYSTEM' }).success).toBe(true);
    expect(updateAppearanceSchema.safeParse({ primaryColor: 'rose' }).success).toBe(true);
    expect(updateAppearanceSchema.safeParse({ primaryColor: 'teal' }).success).toBe(true);
    expect(updateAppearanceSchema.safeParse({ primaryColor: 'coral' }).success).toBe(true);
    expect(updateAppearanceSchema.safeParse({}).success).toBe(false);
    expect(updateAppearanceSchema.safeParse({ themeMode: 'SEPIA' }).success).toBe(false);
    expect(updateAppearanceSchema.safeParse({ primaryColor: 'neon-pink' }).success).toBe(false);
  });

  it('generates distinct palettes for dark, light, and system modes with all 12 primary color options', () => {
    expect(THEME_PRIMARY_COLORS).toHaveLength(12);
    const defaultPalette = getThemePalette();
    expect(defaultPalette.mode).toBe(DEFAULT_THEME_MODE);
    expect(defaultPalette.primaryColor.id).toBe(DEFAULT_PRIMARY_COLOR);
    expect(defaultPalette.bgPanel).toBe('#131c22');

    const lightOcean = getThemePalette('LIGHT', 'ocean');
    expect(lightOcean.isDark).toBe(false);
    expect(lightOcean.bgPanel).toBe('#fbfcfd');
    expect(lightOcean.bgChat).toBe('#f2f5f7');
    expect(lightOcean.primaryColor.primary).toBe(getPrimaryColorOption('ocean').primary);
    expect(lightOcean.bubbleOut).toBe('#dbeafe');
    expect(lightOcean.bubbleOutText).toBe('#111b21');

    const systemLight = getThemePalette('SYSTEM', 'violet', false);
    expect(systemLight.mode).toBe('SYSTEM');
    expect(systemLight.resolvedMode).toBe('LIGHT');
    expect(systemLight.isDark).toBe(false);
    expect(systemLight.bgPanel).toBe('#fbfcfd');

    const systemDark = getThemePalette('SYSTEM', 'violet', true);
    expect(systemDark.mode).toBe('SYSTEM');
    expect(systemDark.resolvedMode).toBe('DARK');
    expect(systemDark.isDark).toBe(true);
    expect(systemDark.bgPanel).toBe('#131c22');
  });

  it('persists and maps user appearance preferences (including SYSTEM) in UsersService', async () => {
    const mockUpdatedProfile = {
      id: 'prof-1',
      userId: 'user-1',
      displayName: 'Alice',
      username: 'alice',
      bio: 'Hi',
      avatarUrl: null,
      isOnline: true,
      lastSeenAt: null,
      isOnlineVisible: true,
      lastSeenPrivacy: 'EVERYONE',
      readReceiptsEnabled: true,
      themeMode: 'SYSTEM',
      primaryColor: 'indigo',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    vi.spyOn(prisma.userProfile, 'findUnique').mockResolvedValueOnce(mockUpdatedProfile as any);
    const updateSpy = vi
      .spyOn(prisma.userProfile, 'update')
      .mockResolvedValueOnce(mockUpdatedProfile as any);

    const updated = await usersService.updateAppearance('user-1', {
      themeMode: 'SYSTEM',
      primaryColor: 'indigo',
    });

    expect(updateSpy).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      data: {
        themeMode: 'SYSTEM',
        primaryColor: 'indigo',
      },
    });
    expect(updated.themeMode).toBe('SYSTEM');
    expect(updated.primaryColor).toBe('indigo');
  });
});
