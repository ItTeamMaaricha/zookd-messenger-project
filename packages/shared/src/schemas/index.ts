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
  avatarUrl: z.string().url().optional().nullable(),
  isOnlineVisible: z.boolean().optional(),
  lastSeenPrivacy: z.enum(['EVERYONE', 'FRIENDS_ONLY', 'NOBODY']).optional(),
  readReceiptsEnabled: z.boolean().optional(),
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

export const sendMessageSchema = z.object({
  conversationId: z.string().uuid({ message: 'Valid conversation ID is required' }),
  content: z
    .string()
    .trim()
    .min(1, 'Message content cannot be empty')
    .max(MAX_MESSAGE_LENGTH, `Message cannot exceed ${MAX_MESSAGE_LENGTH} characters`),
  type: z.nativeEnum(MessageType).default(MessageType.TEXT),
  clientGeneratedId: z.string().min(1, 'Client generated ID is required for idempotency'),
  replyToId: z.string().uuid().optional().nullable(),
  mediaUrl: z.string().url().optional().nullable(),
  mediaFileName: z.string().optional().nullable(),
  mediaFileSize: z.number().nonnegative().optional().nullable(),
});

export const editMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Message content cannot be empty')
    .max(MAX_MESSAGE_LENGTH, `Message cannot exceed ${MAX_MESSAGE_LENGTH} characters`),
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
  avatarUrl: z.string().url().optional().nullable(),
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
  avatarUrl: z.string().url().optional().nullable(),
});

export const callInitiateSchema = z.object({
  recipientId: z.string().uuid({ message: 'Valid recipient ID is required' }),
  conversationId: z.string().uuid().optional().nullable(),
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

export const paginationSchema = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().min(1).max(100).default(30),
});

