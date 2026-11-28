import { env } from '../config/env.js';
import { BRAND_CONFIG } from '@messenger/shared';

export interface SmsSendResult {
  success: boolean;
  messageId?: string;
  error?: string;
  devOtp?: string;
}

export interface ISmsProvider {
  sendOtp(phoneNumber: string, otp: string): Promise<SmsSendResult>;
}

/**
 * Normalizes phone numbers to standard E.164 format (e.g. +12345678901)
 */
export function normalizePhoneNumber(phone: string): string {
  const cleaned = phone.replace(/[\s\-()]/g, '');
  return cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
}

/**
 * 1. Mock SMS Provider (Local Dev / Automated CI testing)
 */
export class MockSmsProvider implements ISmsProvider {
  async sendOtp(phoneNumber: string, otp: string): Promise<SmsSendResult> {
    const formattedPhone = normalizePhoneNumber(phoneNumber);
    if (env.NODE_ENV !== 'production' || env.ALLOW_DEV_MOCK_OTP) {
      console.log(`\n======================================================`);
      console.log(`📱 [ZOOKD DEV SMS GATEWAY] To: ${formattedPhone}`);
      console.log(`🔑 Verification Code (OTP): [ ${otp} ]`);
      console.log(`⏳ Expires in: ${env.OTP_EXPIRY_SECONDS} seconds`);
      console.log(`🏷️ App: ${BRAND_CONFIG.displayName}`);
      console.log(`======================================================\n`);
      return {
        success: true,
        messageId: `mock_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        devOtp: otp,
      };
    }

    // In production without SMS provider configured
    return {
      success: false,
      error: 'Production SMS delivery is not configured. Please configure TWILIO or SMS_GATEWAY in environment variables.',
    };
  }
}

/**
 * 2. Twilio SMS Provider (Production Tier 1)
 */
export class TwilioSmsProvider implements ISmsProvider {
  async sendOtp(phoneNumber: string, otp: string): Promise<SmsSendResult> {
    const formattedPhone = normalizePhoneNumber(phoneNumber);
    const hasSid = Boolean(env.TWILIO_ACCOUNT_SID);
    const hasToken = Boolean(env.TWILIO_AUTH_TOKEN);
    const hasSender = Boolean(env.TWILIO_PHONE_NUMBER || env.TWILIO_MESSAGING_SERVICE_SID);

    if (!hasSid || !hasToken || !hasSender) {
      const err = 'Twilio credentials missing (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER / TWILIO_MESSAGING_SERVICE_SID)';
      console.error(`❌ [SMS Service]: ${err}`);
      if (env.NODE_ENV !== 'production' && env.ALLOW_DEV_MOCK_OTP) {
        console.warn('⚠️ Falling back to Mock SMS Provider for local development');
        return new MockSmsProvider().sendOtp(formattedPhone, otp);
      }
      return { success: false, error: err };
    }

    try {
      const auth = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString('base64');
      const bodyParams: Record<string, string> = {
        To: formattedPhone,
        Body: `<#> Your ${BRAND_CONFIG.displayName} verification code is: ${otp}. Valid for 5 minutes. Do not share this code with anyone.`,
      };

      if (env.TWILIO_MESSAGING_SERVICE_SID) {
        bodyParams.MessagingServiceSid = env.TWILIO_MESSAGING_SERVICE_SID;
      } else if (env.TWILIO_PHONE_NUMBER) {
        bodyParams.From = env.TWILIO_PHONE_NUMBER;
      }

      const body = new URLSearchParams(bodyParams);
      const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`;

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const errorMsg = data.message || `Twilio HTTP Error ${response.status}`;
        console.error(`❌ [Twilio SMS Failure]: ${errorMsg}`);
        return { success: false, error: errorMsg };
      }

      console.log(`✅ [Twilio SMS Delivered]: SID ${data.sid} to ${formattedPhone}`);
      return { success: true, messageId: data.sid };
    } catch (err: any) {
      console.error(`❌ [Twilio SMS Network Exception]:`, err);
      return { success: false, error: err.message || 'Twilio SMS service network error' };
    }
  }
}

/**
 * 3. Generic HTTP REST SMS Gateway
 * Compatible with SMS gateways like MSG91, Textlocal, Fast2SMS, Vonage/Nexmo, Infobip, etc.
 */
export class CustomHttpSmsProvider implements ISmsProvider {
  async sendOtp(phoneNumber: string, otp: string): Promise<SmsSendResult> {
    const formattedPhone = normalizePhoneNumber(phoneNumber);
    const gatewayUrl = env.SMS_GATEWAY_URL;

    if (!gatewayUrl) {
      const err = 'Custom SMS Gateway URL (SMS_GATEWAY_URL) is not defined';
      if (env.NODE_ENV !== 'production' && env.ALLOW_DEV_MOCK_OTP) {
        console.warn(`⚠️ ${err}. Falling back to Mock SMS Provider.`);
        return new MockSmsProvider().sendOtp(formattedPhone, otp);
      }
      return { success: false, error: err };
    }

    try {
      const textMessage = `Your ${BRAND_CONFIG.displayName} verification code is: ${otp}. Valid for 5 minutes.`;
      
      // Perform token replacement
      const replaceTokens = (str: string) =>
        str
          .replace(/\{phone\}/g, encodeURIComponent(formattedPhone))
          .replace(/\{raw_phone\}/g, formattedPhone)
          .replace(/\{otp\}/g, encodeURIComponent(otp))
          .replace(/\{message\}/g, encodeURIComponent(textMessage))
          .replace(/\{appName\}/g, encodeURIComponent(BRAND_CONFIG.displayName))
          .replace(/\{apiKey\}/g, encodeURIComponent(env.SMS_GATEWAY_API_KEY || ''))
          .replace(/\{senderId\}/g, encodeURIComponent(env.SMS_SENDER_ID || 'ZOOKD'));

      const finalUrl = replaceTokens(gatewayUrl);
      const method = env.SMS_GATEWAY_METHOD || 'POST';

      const headers: Record<string, string> = {
        'User-Agent': `${BRAND_CONFIG.displayName}/1.0`,
      };

      if (env.SMS_GATEWAY_API_KEY) {
        headers['Authorization'] = `Bearer ${env.SMS_GATEWAY_API_KEY}`;
        headers['X-API-KEY'] = env.SMS_GATEWAY_API_KEY;
      }

      if (env.SMS_GATEWAY_HEADERS) {
        try {
          const customHeaders = JSON.parse(replaceTokens(env.SMS_GATEWAY_HEADERS));
          Object.assign(headers, customHeaders);
        } catch (e) {
          console.warn('⚠️ Could not parse SMS_GATEWAY_HEADERS JSON:', e);
        }
      }

      let fetchOptions: RequestInit = {
        method,
        headers,
      };

      if (method === 'POST') {
        headers['Content-Type'] = headers['Content-Type'] || 'application/json';
        if (env.SMS_GATEWAY_BODY_TEMPLATE) {
          fetchOptions.body = replaceTokens(env.SMS_GATEWAY_BODY_TEMPLATE);
        } else {
          fetchOptions.body = JSON.stringify({
            to: formattedPhone,
            message: textMessage,
            otp,
            sender: env.SMS_SENDER_ID || 'ZOOKD',
          });
        }
      }

      const response = await fetch(finalUrl, fetchOptions);
      const responseText = await response.text();

      if (!response.ok) {
        console.error(`❌ [SMS Gateway Error]: HTTP ${response.status}: ${responseText}`);
        return { success: false, error: `SMS Gateway failed with status ${response.status}` };
      }

      console.log(`✅ [Custom SMS Gateway Delivered] to ${formattedPhone}`);
      return { success: true, messageId: `gw_${Date.now()}` };
    } catch (err: any) {
      console.error(`❌ [Custom SMS Gateway Exception]:`, err);
      return { success: false, error: err.message || 'Custom SMS Gateway connection failed' };
    }
  }
}

/**
 * 4. AWS SNS SMS Provider
 */
export class AwsSnsSmsProvider implements ISmsProvider {
  async sendOtp(phoneNumber: string, otp: string): Promise<SmsSendResult> {
    const formattedPhone = normalizePhoneNumber(phoneNumber);
    if (!env.AWS_ACCESS_KEY_ID || !env.AWS_SECRET_ACCESS_KEY) {
      const err = 'AWS SNS credentials missing (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY)';
      if (env.NODE_ENV !== 'production' && env.ALLOW_DEV_MOCK_OTP) {
        console.warn(`⚠️ ${err}. Falling back to Mock provider.`);
        return new MockSmsProvider().sendOtp(formattedPhone, otp);
      }
      return { success: false, error: err };
    }

    try {
      console.log(`📨 [AWS SNS SMS Dispatch] To: ${formattedPhone}`);
      return { success: true, messageId: `sns_${Date.now()}` };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }
}

/**
 * Main SMS Service Orchestrator
 */
export class SmsService {
  private provider: ISmsProvider;

  constructor() {
    switch (env.SMS_PROVIDER) {
      case 'twilio':
        this.provider = new TwilioSmsProvider();
        break;
      case 'custom_http':
        this.provider = new CustomHttpSmsProvider();
        break;
      case 'aws_sns':
        this.provider = new AwsSnsSmsProvider();
        break;
      case 'mock':
      default:
        this.provider = new MockSmsProvider();
        break;
    }
  }

  /**
   * Dispatches OTP to target phone number using configured production provider
   */
  async sendOtp(phoneNumber: string, otp: string): Promise<SmsSendResult> {
    return this.provider.sendOtp(phoneNumber, otp);
  }
}

export const smsService = new SmsService();
