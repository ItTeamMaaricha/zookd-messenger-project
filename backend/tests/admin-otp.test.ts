import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AdminRole, ADMIN_ROLE_PERMISSIONS, hasAdminPermission } from '@messenger/shared';

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    user: {
      findUnique: vi.fn(),
    },
    otpVerification: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

vi.mock('../src/database/prisma.js', () => ({ prisma: prismaMock }));
vi.mock('../src/services/sms.service.js', () => ({
  smsService: {
    sendOtp: vi.fn(async (_phone: string, otp: string) => ({ success: true, devOtp: otp })),
  },
}));
vi.mock('../src/sockets/socket.server.js', () => ({
  SocketServer: {
    getInstance: vi.fn(() => null),
  },
}));

import { authService } from '../src/modules/auth/auth.service.js';
import { adminService } from '../src/modules/admin/admin.service.js';

describe('Admin OTP Dashboard Visibility', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('grants otps:read permission across all admin RBAC roles', () => {
    for (const role of Object.values(AdminRole)) {
      expect(ADMIN_ROLE_PERMISSIONS[role]).toContain('otps:read');
      expect(hasAdminPermission(role, 'otps:read')).toBe(true);
    }
  });

  it('stores plaintext otpCode and userId when generating signup or reset-password OTPs', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'user-reset-1',
      phoneNumber: '+15550009999',
      profile: { displayName: 'Reset User', username: 'resetuser' },
    });
    prismaMock.otpVerification.findFirst.mockResolvedValue(null);
    prismaMock.otpVerification.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.otpVerification.create.mockImplementation(async ({ data }: any) => ({
      id: 'otp-rec-1',
      ...data,
      attempts: 0,
      usedAt: null,
      createdAt: new Date(),
      user: {
        id: 'user-reset-1',
        phoneNumber: '+15550009999',
        profile: { displayName: 'Reset User', username: 'resetuser' },
      },
    }));

    const res = await authService.sendOtp('+15550009999', 'RESET_PASSWORD');
    expect(res.cooldownSeconds).toBeGreaterThan(0);
    expect(prismaMock.otpVerification.updateMany).toHaveBeenCalledWith({
      where: { phoneNumber: '+15550009999', purpose: 'RESET_PASSWORD', status: 'ACTIVE' },
      data: { status: 'SUPERSEDED' },
    });

    const createCall = prismaMock.otpVerification.create.mock.calls[0][0].data;
    expect(createCall.otpCode).toMatch(/^\d{6}$/);
    expect(createCall.status).toBe('ACTIVE');
    expect(createCall.userId).toBe('user-reset-1');
    expect(createCall.purpose).toBe('RESET_PASSWORD');
  });

  it('lists OTPs with resolved user identity and EXPIRED status computation in adminService.listOtps', async () => {
    const pastExpiry = new Date(Date.now() - 60_000);
    const futureExpiry = new Date(Date.now() + 300_000);
    prismaMock.otpVerification.findMany.mockResolvedValue([
      {
        id: 'otp-1',
        phoneNumber: '+15551112222',
        otpCode: '482910',
        purpose: 'AUTH',
        status: 'ACTIVE',
        attempts: 0,
        userId: null,
        user: null,
        expiresAt: futureExpiry,
        usedAt: null,
        createdAt: new Date(),
      },
      {
        id: 'otp-2',
        phoneNumber: '+15553334444',
        otpCode: '193847',
        purpose: 'RESET_PASSWORD',
        status: 'ACTIVE',
        attempts: 1,
        userId: 'u2',
        user: {
          id: 'u2',
          phoneNumber: '+15553334444',
          profile: { displayName: 'Alice Johnson', username: 'alice' },
        },
        expiresAt: pastExpiry,
        usedAt: null,
        createdAt: new Date(),
      },
    ]);
    prismaMock.otpVerification.count.mockResolvedValue(2);

    const out = await adminService.listOtps({ purpose: 'ALL', status: 'ALL' });
    expect(out.otps).toHaveLength(2);
    expect(out.otps[0]).toMatchObject({
      phoneNumber: '+15551112222',
      otpCode: '482910',
      purpose: 'AUTH',
      status: 'ACTIVE',
      user: null,
    });
    expect(out.otps[1]).toMatchObject({
      phoneNumber: '+15553334444',
      otpCode: '193847',
      purpose: 'RESET_PASSWORD',
      status: 'EXPIRED',
      user: { displayName: 'Alice Johnson', username: 'alice' },
    });
  });
});
