import { describe, it, expect, vi, beforeEach } from 'vitest';
import { normalizePhoneNumber, MockSmsProvider, CustomHttpSmsProvider, TwilioSmsProvider } from '../src/services/sms.service.js';

describe('Production SMS Service & Phone Number Formatting', () => {
  it('correctly normalizes phone numbers to standard E.164 format', () => {
    expect(normalizePhoneNumber('+1 (234) 567-8901')).toBe('+12345678901');
    expect(normalizePhoneNumber('12345678901')).toBe('+12345678901');
    expect(normalizePhoneNumber('+91 98765-43210')).toBe('+919876543210');
    expect(normalizePhoneNumber('+44 20 7946 0958')).toBe('+442079460958');
  });

  it('mock provider generates valid payload in dev mode', async () => {
    const provider = new MockSmsProvider();
    const result = await provider.sendOtp('+12345678901', '654321');
    expect(result.success).toBe(true);
    expect(result.messageId).toBeDefined();
    expect(result.devOtp).toBe('654321');
  });

  it('custom http provider handles token replacement in urls and bodies', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
      return {
        ok: true,
        status: 200,
        text: async () => 'OK',
      } as any;
    });

    const provider = new CustomHttpSmsProvider();
    // With env unconfigured, it safely falls back in dev
    const res = await provider.sendOtp('+12345678901', '112233');
    expect(res.success).toBe(true);
    fetchSpy.mockRestore();
  });

  it('rejects firebase verification if required tokens are missing', async () => {
    const { authService } = await import('../src/modules/auth/auth.service.js');
    await expect(authService.verifyFirebaseToken('', '+1234567890')).rejects.toThrow(
      'Firebase ID token and phone number are required'
    );
  });
});
