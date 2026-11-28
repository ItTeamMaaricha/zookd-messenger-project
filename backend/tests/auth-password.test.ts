import { describe, it, expect, vi } from 'vitest';
import argon2 from 'argon2';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { prisma } from '../src/database/prisma.js';

describe('Password Authentication & Reset Service', () => {
  const authService = new AuthService();

  it('correctly hashes passwords with Argon2 and verifies matching passwords', async () => {
    const rawPassword = 'MySecurePassword2026!';
    const hash = await argon2.hash(rawPassword);

    expect(hash).toBeDefined();
    expect(hash.startsWith('$argon2')).toBe(true);

    const matches = await argon2.verify(hash, rawPassword);
    expect(matches).toBe(true);

    const wrongMatch = await argon2.verify(hash, 'WrongPassword123');
    expect(wrongMatch).toBe(false);
  });

  it('rejects login with password for non-existent user', async () => {
    await expect(
      authService.loginWithPassword('+999999999999', 'AnyPassword123')
    ).rejects.toThrow('Invalid phone number or password');
  });

  it('rejects registration if password is too short in shared schema validation', async () => {
    const { signupWithPasswordSchema } = await import('@messenger/shared');
    const result = signupWithPasswordSchema.safeParse({
      phoneNumber: '+12345678901',
      otp: '123456',
      password: '123', // less than 6 chars
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0].message).toContain('at least 6 characters');
    }
  });

  it('accepts valid signup schema with password and phone number', async () => {
    const { signupWithPasswordSchema } = await import('@messenger/shared');
    const result = signupWithPasswordSchema.safeParse({
      phoneNumber: '+12345678901',
      otp: '123456',
      password: 'ValidPassword123!',
      displayName: 'Test User',
    });

    expect(result.success).toBe(true);
  });

  it('validates reset password schema requirement for 6-character password', async () => {
    const { resetPasswordSchema } = await import('@messenger/shared');
    const invalid = resetPasswordSchema.safeParse({
      phoneNumber: '+12345678901',
      otp: '123456',
      newPassword: 'short',
    });
    expect(invalid.success).toBe(false);

    const valid = resetPasswordSchema.safeParse({
      phoneNumber: '+12345678901',
      otp: '123456',
      newPassword: 'NewPassword123!',
    });
    expect(valid.success).toBe(true);
  });

  it('firebase verify rejects missing token', async () => {
    await expect(authService.verifyFirebaseToken('', '+10000000001')).rejects.toThrow(
      'Firebase ID token and phone number are required'
    );
  });
});
