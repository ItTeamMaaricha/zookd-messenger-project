import { env } from '../config/env.js';

export interface SmsSendResult {
  success: boolean;
  messageId?: string;
  error?: string;
  devOtp?: string;
}

export interface ISmsProvider {
  sendOtp(phoneNumber: string, otp: string): Promise<SmsSendResult>;
}

export class MockSmsProvider implements ISmsProvider {
  async sendOtp(phoneNumber: string, otp: string): Promise<SmsSendResult> {
    if (env.NODE_ENV !== 'production' || env.ALLOW_DEV_MOCK_OTP) {
      console.log(`\n======================================================`);
      console.log(`📱 [DEV SMS GATEWAY] To: ${phoneNumber}`);
      console.log(`🔑 Verification Code (OTP): [ ${otp} ]`);
      console.log(`⏳ Expires in ${env.OTP_EXPIRY_SECONDS} seconds`);
      console.log(`======================================================\n`);
      return { success: true, messageId: `mock_${Date.now()}`, devOtp: otp };
    }
    return { success: true, messageId: `mock_${Date.now()}` };
  }
}

export class TwilioSmsProvider implements ISmsProvider {
  async sendOtp(phoneNumber: string, otp: string): Promise<SmsSendResult> {
    if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN || !env.TWILIO_PHONE_NUMBER) {
      console.warn('⚠️ Twilio credentials missing; falling back to Mock provider');
      return new MockSmsProvider().sendOtp(phoneNumber, otp);
    }
    try {
      // Twilio integration
      const auth = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString('base64');
      const body = new URLSearchParams({
        To: phoneNumber,
        From: env.TWILIO_PHONE_NUMBER,
        Body: `Your verification code is: ${otp}. Valid for 5 minutes. Never share this code.`,
      });

      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: body.toString(),
        }
      );

      const json = await res.json();
      if (!res.ok) {
        return { success: false, error: json.message || 'Twilio send error' };
      }
      return { success: true, messageId: json.sid };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }
}

export class SmsService {
  private provider: ISmsProvider;

  constructor() {
    switch (env.SMS_PROVIDER) {
      case 'twilio':
        this.provider = new TwilioSmsProvider();
        break;
      case 'mock':
      default:
        this.provider = new MockSmsProvider();
        break;
    }
  }

  async sendOtp(phoneNumber: string, otp: string): Promise<SmsSendResult> {
    return this.provider.sendOtp(phoneNumber, otp);
  }
}

export const smsService = new SmsService();

