import { z } from 'zod';
import {
  MAX_GROUP_MEMBERS_LIMIT,
  MAX_MESSAGE_LENGTH,
  ACCOUNT_DELETION_CONFIRM_PHRASE,
  MessageType,
} from '../constants/index.js';

// Phone number E.164 standard regex: starts with +, followed by 7 to 15 digits
const E164_PHONE_REGEX = /^\+[1-9]\d{6,14}$/;

// Username regex: lowercase letters, numbers, and underscores, 3-30 chars
const USERNAME_REGEX = /^[a-z0-9_]{3,30}$/;

export const phoneAuthSchema = z.object({
  phoneNumber: z
    .string()
    .trim()
    .regex(E164_PHONE_REGEX, {
      message: 'Phone number must be in E.164 format (e.g., +1234567890)',
    }),
  purpose: z.string().optional(),
});

export const verifyOtpSchema = z.object({
  phoneNumber: z
    .string()
    .trim()
    .regex(E164_PHONE_REGEX, {
      message: 'Phone number must be in E.164 format',
    }),
  otp: z
    .string()
    .trim()
    .length(6, { message: 'OTP must be exactly 6 digits' })
    .regex(/^\d+$/, { message: 'OTP must contain only digits' }),
  deviceInfo: z
    .object({
      deviceId: z.string().optional(),
      deviceName: z.string().optional(),
      platform: z.enum(['android', 'ios', 'web']).optional(),
    })
    .optional(),
});

// Phone + Password Login Schema
export const loginPasswordSchema = z.object({
  phoneNumber: z
    .string()
    .trim()
    .regex(E164_PHONE_REGEX, {
      message: 'Phone number must be in E.164 format (e.g. +1234567890)',
    }),
  password: z
    .string()
    .min(6, { message: 'Password must be at least 6 characters' })
    .max(100, { message: 'Password cannot exceed 100 characters' }),
  deviceInfo: z
    .object({
      deviceId: z.string().optional(),
      deviceName: z.string().optional(),
      platform: z.enum(['android', 'ios', 'web']).optional(),
    })
    .optional(),
});

// Signup with Phone + OTP + Password Schema
export const signupWithPasswordSchema = z.object({
  phoneNumber: z
    .string()
    .trim()
    .regex(E164_PHONE_REGEX, {
      message: 'Phone number must be in E.164 format',
    }),
  otp: z
    .string()
    .trim()
    .length(6, { message: 'OTP must be exactly 6 digits' })
    .regex(/^\d+$/, { message: 'OTP must contain only digits' }),
  password: z
    .string()
    .min(6, { message: 'Password must be at least 6 characters' })
    .max(100, { message: 'Password cannot exceed 100 characters' }),
  displayName: z
    .string()
    .trim()
    .min(1)
    .max(50)
    .optional(),
  deviceInfo: z
    .object({
      deviceId: z.string().optional(),
      deviceName: z.string().optional(),
      platform: z.enum(['android', 'ios', 'web']).optional(),
    })
    .optional(),
});

// Reset Password with OTP Schema
export const resetPasswordSchema = z.object({
  phoneNumber: z
    .string()
    .trim()
    .regex(E164_PHONE_REGEX, {
      message: 'Phone number must be in E.164 format',
    }),
  otp: z
    .string()
    .trim()
    .length(6, { message: 'OTP must be exactly 6 digits' })
    .regex(/^\d+$/, { message: 'OTP must contain only digits' }),
  newPassword: z
    .string()
    .min(6, { message: 'New password must be at least 6 characters' })
    .max(100, { message: 'New password cannot exceed 100 characters' }),
});

// Firebase Token Verification Schema
export const firebaseVerifySchema = z.object({
  idToken: z.string().min(1, 'Firebase ID token is required'),
  phoneNumber: z
    .string()
    .trim()
    .regex(E164_PHONE_REGEX, {
      message: 'Phone number must be in E.164 format',
    }),
  password: z.string().min(6).max(100).optional(),
  deviceInfo: z
    .object({
      deviceId: z.string().optional(),
      deviceName: z.string().optional(),
      platform: z.enum(['android', 'ios', 'web']).optional(),
    })
    .optional(),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

export const updateProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Display name is required')
    .max(50, 'Display name cannot exceed 50 characters'),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(USERNAME_REGEX, {
      message: 'Username must be 3-30 alphanumeric characters or underscores',
    }),
  bio: z
    .string()
    .trim()
    .max(250, 'Bio cannot exceed 250 characters')
    .optional()
    .nullable(),
  avatarUrl: z
    .string()
    .trim()
    .refine(
      (val) => val === '' || val.startsWith('/uploads/') || /^https?:\/\//i.test(val),
      { message: 'Invalid avatar URL' }
    )
    .optional()
    .nullable(),
  isOnlineVisible: z.boolean().optional(),
  lastSeenPrivacy: z.enum(['EVERYONE', 'FRIENDS_ONLY', 'NOBODY']).optional(),
  phoneNumberPrivacy: z.enum(['EVERYONE', 'FRIENDS_ONLY', 'NOBODY']).optional(),
  readReceiptsEnabled: z.boolean().optional(),
  themeMode: z.enum(['DARK', 'LIGHT', 'SYSTEM']).optional(),
  primaryColor: z
    .enum([
      'emerald',
      'teal',
      'ocean',
      'sky',
      'indigo',
      'violet',
      'fuchsia',
      'pink',
      'rose',
      'coral',
      'amber',
      'slate',
    ])
    .optional(),
});

export const updateAppearanceSchema = z
  .object({
    themeMode: z.enum(['DARK', 'LIGHT', 'SYSTEM']).optional(),
    primaryColor: z
      .enum([
        'emerald',
        'teal',
        'ocean',
        'sky',
        'indigo',
        'violet',
        'fuchsia',
        'pink',
        'rose',
        'coral',
        'amber',
        'slate',
      ])
      .optional(),
  })
  .refine((d) => d.themeMode !== undefined || d.primaryColor !== undefined, {
    message: 'Either themeMode or primaryColor is required',
  });

export const friendRequestSchema = z.object({
  recipientId: z.string().uuid({ message: 'Valid recipient ID is required' }),
});

export const searchUserSchema = z.object({
  query: z.string().trim().min(1, 'Search query cannot be empty'),
});

export const createConversationSchema = z.object({
  recipientId: z.string().uuid({ message: 'Valid recipient ID is required' }),
});

export const encryptedEnvelopeSchema = z.object({
  recipientUserId: z.string().uuid(),
  recipientDeviceId: z.string().min(1).max(128),
  ciphertext: z.string().min(1),
  nonce: z.string().min(1),
  dhPublicKey: z.string().optional().nullable(),
  pn: z.number().int().nonnegative().optional().nullable(),
  n: z.number().int().nonnegative().optional().nullable(),
  x3dhHeader: z.any().optional().nullable(),
  senderKeyId: z.number().int().optional().nullable(),
  senderKeyIteration: z.number().int().nonnegative().optional().nullable(),
  senderKeySignature: z.string().optional().nullable(),
});

export const sendMessageSchema = z.object({
  conversationId: z.string().uuid({ message: 'Valid conversation ID is required' }),
  content: z
    .string()
    .max(MAX_MESSAGE_LENGTH * 4, `Payload cannot exceed ${MAX_MESSAGE_LENGTH * 4} characters`)
    .default(''),
  type: z.nativeEnum(MessageType).default(MessageType.TEXT),
  clientGeneratedId: z.string().min(1, 'Client generated ID is required for idempotency'),
  replyToId: z.string().uuid().optional().nullable(),
  forwardedFromId: z.string().uuid().optional().nullable(),
  isEncrypted: z.boolean().optional().default(false),
  protocolVersion: z.number().int().min(1).optional().default(1),
  senderDeviceId: z.string().min(1).max(128).optional().nullable(),
  envelopes: z.array(encryptedEnvelopeSchema).optional(),
  mediaUrl: z.string().min(1).optional().nullable(),
  mediaFileName: z.string().optional().nullable(),
  mediaFileSize: z.number().nonnegative().optional().nullable(),
  mediaMimeType: z.string().optional().nullable(),
  mediaEncrypted: z.boolean().optional().default(false),
  mediaSha256: z.string().optional().nullable(),
}).refine((d) => d.isEncrypted || (d.content && d.content.trim().length > 0) || !!d.mediaUrl, {
  message: 'Message content, encrypted envelopes, or attachment is required',
});

export const editMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Message content cannot be empty')
    .max(MAX_MESSAGE_LENGTH * 4, `Message cannot exceed ${MAX_MESSAGE_LENGTH * 4} characters`),
  isEncrypted: z.boolean().optional(),
  envelopes: z.array(encryptedEnvelopeSchema).optional(),
});

export const registerDeviceSchema = z.object({
  deviceId: z.string().min(3).max(128),
  deviceName: z.string().min(1).max(128).default('Zookd Client'),
  platform: z.enum(['web', 'android', 'ios', 'desktop']).default('web'),
  registrationId: z.number().int().positive(),
  identityDhPublicKey: z.string().min(16),
  identitySigningPublicKey: z.string().min(16),
  signedPreKeyId: z.number().int().positive(),
  signedPreKeyPublic: z.string().min(16),
  signedPreKeySignature: z.string().min(16),
  oneTimePreKeys: z
    .array(
      z.object({
        keyId: z.number().int().positive(),
        publicKey: z.string().min(16),
      })
    )
    .max(200)
    .default([]),
});

export const replenishPreKeysSchema = z.object({
  signedPreKeyId: z.number().int().positive().optional(),
  signedPreKeyPublic: z.string().min(16).optional(),
  signedPreKeySignature: z.string().min(16).optional(),
  oneTimePreKeys: z
    .array(
      z.object({
        keyId: z.number().int().positive(),
        publicKey: z.string().min(16),
      })
    )
    .min(1)
    .max(200),
});

export const upsertKeyBackupSchema = z.object({
  encryptedKeyBackup: z.string().min(16).max(8_000_000),
  keyBackupSalt: z.string().min(8).max(255),
  keyBackupNonce: z.string().min(8).max(255),
});

export const syncEnvelopesSchema = z.object({
  conversationId: z.string().uuid(),
  envelopes: z
    .array(
      encryptedEnvelopeSchema.extend({
        messageId: z.string().uuid(),
        senderDeviceId: z.string().min(3).max(128).optional().nullable(),
      })
    )
    .min(1)
    .max(200),
});

export const toggleReactionSchema = z.object({
  emoji: z.string().trim().min(1).max(16),
});

export const escalateCallSchema = z.object({
  inviteeUserIds: z.array(z.string().uuid()).min(1).max(20),
});

export const inviteToCallSchema = z.object({
  userId: z.string().uuid(),
});

export const registerPushTokenSchema = z.object({
  token: z.string().min(8).max(255),
  platform: z.enum(['expo', 'fcm', 'apns', 'voip_apns', 'web']),
  deviceId: z.string().max(128).optional().nullable(),
  deviceName: z.string().max(128).optional().nullable(),
  notificationProvider: z.enum(['expo', 'fcm', 'apns', 'webpush']).optional(),
});

export const updateNotificationPreferencesSchema = z.object({
  preferences: z
    .array(
      z.object({
        category: z.enum([
          'ALL',
          'MESSAGES',
          'GROUPS',
          'FRIENDS',
          'CALLS',
          'MISSED_CALLS',
          'SECURITY',
          'SYSTEM',
        ]),
        enabled: z.boolean().optional(),
        soundEnabled: z.boolean().optional(),
        vibrationEnabled: z.boolean().optional(),
        showPreview: z.boolean().optional(),
        lockScreenPrivacy: z.enum(['SHOW_ALL', 'HIDE_CONTENT', 'HIDE_ALL']).optional(),
      })
    )
    .min(1),
});

export const createGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Group name is required')
    .max(100, 'Group name cannot exceed 100 characters'),
  description: z
    .string()
    .trim()
    .max(300, 'Description cannot exceed 300 characters')
    .optional()
    .nullable(),
  avatarUrl: z
    .string()
    .trim()
    .refine(
      (val) => val === '' || val.startsWith('/uploads/') || /^https?:\/\//i.test(val),
      { message: 'Invalid avatar URL' }
    )
    .optional()
    .nullable(),
  memberIds: z
    .array(z.string().uuid())
    .min(1, 'At least 1 friend must be added to create a group')
    .max(MAX_GROUP_MEMBERS_LIMIT - 1, `Maximum group members is ${MAX_GROUP_MEMBERS_LIMIT}`),
});

export const addGroupMemberSchema = z.object({
  memberId: z.string().uuid({ message: 'Valid member ID is required' }),
});

export const updateGroupSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(300).optional().nullable(),
  avatarUrl: z
    .string()
    .trim()
    .refine(
      (val) => val === '' || val.startsWith('/uploads/') || /^https?:\/\//i.test(val),
      { message: 'Invalid avatar URL' }
    )
    .optional()
    .nullable(),
});

export const callInitiateSchema = z.object({
  recipientId: z.string().uuid({ message: 'Valid recipient ID is required' }),
  conversationId: z.string().uuid().optional().nullable(),
  clientRequestId: z.string().trim().min(1).max(128).optional(),
  callType: z.enum(['AUDIO', 'VIDEO']).optional().default('AUDIO'),
});

export const callGroupInitiateSchema = z.object({
  conversationId: z.string().uuid({ message: 'Valid conversation ID is required' }),
  callType: z.enum(['AUDIO', 'VIDEO']).optional().default('AUDIO'),
});

export const callTokenRequestSchema = z.object({
  deviceId: z.string().trim().min(1).max(128).optional(),
});

export const callKeyPublishSchema = z.object({
  epoch: z.number().int().min(1),
  senderDeviceId: z.string().trim().min(1).max(128),
  algorithm: z.string().trim().min(1).max(48).default('AES-256-GCM-X3DH'),
  reason: z.string().trim().max(64).optional(),
  envelopes: z
    .array(
      z.object({
        recipientUserId: z.string().uuid(),
        recipientDeviceId: z.string().trim().min(1).max(128),
        ciphertext: z.string().min(1),
        nonce: z.string().min(1).max(64),
        x3dhHeader: z.any().optional(),
      })
    )
    .min(1),
});

export const callSettingsUpdateSchema = z.object({
  allowCallsFrom: z.enum(['FRIENDS_ONLY', 'NOBODY']).optional(),
  allowGroupInvites: z.boolean().optional(),
  lowDataMode: z.boolean().optional(),
  subtitlesEnabled: z.boolean().optional(),
  spokenLanguage: z.string().trim().min(2).max(16).optional(),
  subtitleLanguage: z.string().trim().min(2).max(16).optional(),
  showOriginalSubtitles: z.boolean().optional(),
  subtitleTextSize: z.enum(['SMALL', 'MEDIUM', 'LARGE']).optional(),
});

export const callSignalingSchema = z.object({
  callId: z.string().uuid(),
  targetUserId: z.string().uuid(),
  payload: z.any(),
});

export const deleteAccountRequestSchema = z.object({
  reason: z.string().max(500).optional(),
});

export const deleteAccountConfirmSchema = z.object({
  otp: z.string().length(6, 'Valid 6-digit OTP is required'),
  confirmationPhrase: z.literal(ACCOUNT_DELETION_CONFIRM_PHRASE, {
    errorMap: () => ({
      message: `Must exactly enter "${ACCOUNT_DELETION_CONFIRM_PHRASE}" to confirm permanent deletion`,
    }),
  }),
});

export const adminUpdateFriendLimitSchema = z.object({
  maxFriends: z
    .number()
    .int('Friend limit must be a whole number')
    .min(0, 'Friend limit cannot be negative')
    .max(10000, 'Friend limit cannot exceed 10,000'),
});

export const paginationSchema = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().min(1).max(100).default(30),
});

