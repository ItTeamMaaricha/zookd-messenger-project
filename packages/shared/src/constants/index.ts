/**
 * Messenger Constants & Business Logic Constraints
 */

// Strict friend limit per user - MANDATORY business rule
export const MAX_FRIENDS_LIMIT = 100;

// Maximum members permitted in a single group
export const MAX_GROUP_MEMBERS_LIMIT = 200;

// OTP configuration
export const OTP_LENGTH = 6;
export const OTP_EXPIRY_SECONDS = 300; // 5 minutes
export const OTP_RESEND_COOLDOWN_SECONDS = 60; // 1 minute
export const MAX_OTP_ATTEMPTS = 5;

// Message rules
export const MESSAGE_EDIT_WINDOW_MINUTES = 15;
export const MESSAGE_DELETE_EVERYONE_WINDOW_HOURS = 24;
export const MAX_MESSAGE_LENGTH = 4000;

// Voice Calling & E2EE Media Rules
export const DEFAULT_CALL_RING_TIMEOUT_SECONDS = 45;
export const LIVEKIT_DEFAULT_MAX_PARTICIPANTS = 8;
export const CALL_QUALITY_THRESHOLDS = {
  GOOD_RTT_MS: 150,
  DEGRADED_RTT_MS: 300,
  GOOD_JITTER_MS: 30,
  DEGRADED_JITTER_MS: 60,
  GOOD_LOSS_PCT: 1,
  DEGRADED_LOSS_PCT: 5,
} as const;

// Brand & Identity Configuration
export * from './brand.js';

// Country & International Dial Codes
export * from './countries.js';

// Subtitle & Speech Languages
export const CALL_SUBTITLE_LANGUAGES = [
  { code: 'en', bcp47: 'en-US', label: 'English (US)', nativeLabel: 'English (US)' },
  { code: 'en', bcp47: 'en-IN', label: 'English (India)', nativeLabel: 'English (India)' },
  { code: 'hi', bcp47: 'hi-IN', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'es', bcp47: 'es-ES', label: 'Spanish', nativeLabel: 'Español' },
  { code: 'fr', bcp47: 'fr-FR', label: 'French', nativeLabel: 'Français' },
  { code: 'de', bcp47: 'de-DE', label: 'German', nativeLabel: 'Deutsch' },
  { code: 'ar', bcp47: 'ar-SA', label: 'Arabic', nativeLabel: 'العربية' },
  { code: 'bn', bcp47: 'bn-IN', label: 'Bengali', nativeLabel: 'বাংলা' },
  { code: 'ta', bcp47: 'ta-IN', label: 'Tamil', nativeLabel: 'தமிழ்' },
  { code: 'te', bcp47: 'te-IN', label: 'Telugu', nativeLabel: 'తెలుగు' },
  { code: 'mr', bcp47: 'mr-IN', label: 'Marathi', nativeLabel: 'मराठी' },
  { code: 'gu', bcp47: 'gu-IN', label: 'Gujarati', nativeLabel: 'ગુજરાતી' },
  { code: 'kn', bcp47: 'kn-IN', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ' },
  { code: 'ur', bcp47: 'ur-PK', label: 'Urdu', nativeLabel: 'اردو' },
  { code: 'pt', bcp47: 'pt-BR', label: 'Portuguese', nativeLabel: 'Português' },
  { code: 'ru', bcp47: 'ru-RU', label: 'Russian', nativeLabel: 'Русский' },
  { code: 'ja', bcp47: 'ja-JP', label: 'Japanese', nativeLabel: '日本語' },
  { code: 'ko', bcp47: 'ko-KR', label: 'Korean', nativeLabel: '한국어' },
  { code: 'zh', bcp47: 'zh-CN', label: 'Chinese', nativeLabel: '中文' },
  { code: 'id', bcp47: 'id-ID', label: 'Indonesian', nativeLabel: 'Bahasa Indonesia' },
  { code: 'tr', bcp47: 'tr-TR', label: 'Turkish', nativeLabel: 'Türkçe' },
] as const;

// Admin RBAC Roles & Permissions
export * from './admin.js';

// Account Deletion confirmation phrase
export const ACCOUNT_DELETION_CONFIRM_PHRASE = "DELETE MY ACCOUNT PERMANENTLY";

// Socket Events
export const SOCKET_EVENTS = {
  // Connection & Presence
  CONNECT: 'connect',
  DISCONNECT: 'disconnect',
  AUTHENTICATE: 'authenticate',
  USER_ONLINE: 'user:online',
  USER_OFFLINE: 'user:offline',
  HEARTBEAT: 'user:heartbeat',

  // Messaging
  MESSAGE_SEND: 'message:send',
  MESSAGE_NEW: 'message:new',
  MESSAGE_DELIVERED: 'message:delivered',
  MESSAGE_READ: 'message:read',
  MESSAGE_EDITED: 'message:edited',
  MESSAGE_DELETED: 'message:deleted',
  MESSAGE_REACTION: 'message:reaction',
  MESSAGE_PINNED: 'message:pinned',
  MESSAGE_STARRED: 'message:starred',

  // Devices & Encryption
  DEVICE_REGISTERED: 'device:registered',
  DEVICE_REVOKED: 'device:revoked',
  GROUP_KEY_ROTATED: 'group:key:rotated',
  E2EE_KEY_SYNC_REQUEST: 'e2ee:key:sync:request',
  E2EE_KEY_SYNC_FULFILLED: 'e2ee:key:sync:fulfilled',

  // Typing
  TYPING_START: 'typing:start',
  TYPING_STOP: 'typing:stop',
  ADMIN_LOG: 'admin:log',
  ADMIN_OTP: 'admin:otp',
  SUBSCRIPTION_UPDATED: 'subscription:updated',

  // Friends & Relationship
  FRIEND_REQUEST_SENT: 'friend:request:sent',
  FRIEND_REQUEST_RECEIVED: 'friend:request:received',
  FRIEND_REQUEST_ACCEPTED: 'friend:request:accepted',
  FRIEND_REQUEST_REJECTED: 'friend:request:rejected',
  FRIEND_REMOVED: 'friend:removed',
  USER_BLOCKED: 'user:blocked',
  USER_UNBLOCKED: 'user:unblocked',
  USER_FRIEND_LIMIT_UPDATED: 'user:friend_limit_updated',

  // Conversations
  CONVERSATION_DELETED_PERMANENTLY: 'conversation:deleted_permanently',
  CONVERSATION_PREFERENCES_UPDATED: 'conversation:preferences_updated',

  // Groups
  GROUP_CREATED: 'group:created',
  GROUP_UPDATED: 'group:updated',
  GROUP_MEMBER_ADDED: 'group:member:added',
  GROUP_MEMBER_REMOVED: 'group:member:removed',
  GROUP_ADMIN_PROMOTED: 'group:admin:promoted',

  // Audio & Video Calls (WebRTC & LiveKit SFU signaling)
  CALL_INITIATE: 'call:initiate',
  CALL_INCOMING: 'call:incoming',
  CALL_RINGING: 'call:ringing',
  CALL_ACCEPT: 'call:accept',
  CALL_REJECT: 'call:reject',
  CALL_CANCEL: 'call:cancel',
  CALL_BUSY: 'call:busy',
  CALL_OFFER: 'call:offer',
  CALL_ANSWER: 'call:answer',
  CALL_ICE_CANDIDATE: 'call:ice-candidate',
  CALL_MUTE: 'call:mute',
  CALL_MEDIA_STATE: 'call:media-state',
  CALL_MEDIA_RELAY: 'call:media-relay',
  CALL_SUBTITLE: 'call:subtitle',
  CALL_UPGRADE_VIDEO: 'call:upgrade-video',
  CALL_END: 'call:end',
  CALL_MISSED: 'call:missed',
  CALL_STATE_CHANGE: 'call:state-change',
  CALL_ESCALATED: 'call:escalated',
  CALL_PARTICIPANT_INVITED: 'call:participant:invited',
  CALL_PARTICIPANT_JOINED: 'call:participant:joined',
  CALL_PARTICIPANT_LEFT: 'call:participant:left',
  CALL_PARTICIPANT_REMOVED: 'call:participant:removed',
  CALL_KEY_ROTATED: 'call:key:rotated',
  CALL_SETTINGS_UPDATED: 'call:settings:updated',

  // Account Eviction (when account is permanently deleted)
  ACCOUNT_DELETED: 'account:deleted',

  // Notifications & Preferences Sync
  NOTIFICATION_NEW: 'notification:new',
  NOTIFICATION_READ: 'notification:read',
  NOTIFICATION_DELETED: 'notification:deleted',
  NOTIFICATION_PREFERENCES_UPDATED: 'notification:preferences_updated',

  // App Releases & Self-Update
  APP_UPDATE_AVAILABLE: 'app:update_available',
} as const;

export type SocketEventName = typeof SOCKET_EVENTS[keyof typeof SOCKET_EVENTS];

// Call Status
export enum CallStatus {
  INITIATING = 'INITIATING',
  RINGING = 'RINGING',
  CONNECTING = 'CONNECTING',
  CONNECTED = 'CONNECTED',
  RECONNECTING = 'RECONNECTING',
  ENDED = 'ENDED',
  REJECTED = 'REJECTED',
  CANCELED = 'CANCELED',
  BUSY = 'BUSY',
  MISSED = 'MISSED',
  FAILED = 'FAILED',
}

export enum CallMode {
  P2P = 'P2P',
  SFU_GROUP = 'SFU_GROUP',
  SFU_DIRECT = 'SFU_DIRECT',
}

export enum CallType {
  AUDIO = 'AUDIO',
  VIDEO = 'VIDEO',
}

// Message Status
export enum MessageStatus {
  SENDING = 'SENDING',
  SENT = 'SENT',
  DELIVERED = 'DELIVERED',
  READ = 'READ',
  FAILED = 'FAILED',
}

// Message Type
export enum MessageType {
  TEXT = 'TEXT',
  IMAGE = 'IMAGE',
  VIDEO = 'VIDEO',
  FILE = 'FILE',
  AUDIO = 'AUDIO',
  VOICE = 'VOICE',
  SYSTEM = 'SYSTEM',
}

// Conversation Type
export enum ConversationType {
  PRIVATE = 'PRIVATE',
  GROUP = 'GROUP',
}

// Friend Request Status
export enum FriendRequestStatus {
  PENDING = 'PENDING',
  ACCEPTED = 'ACCEPTED',
  REJECTED = 'REJECTED',
  CANCELED = 'CANCELED',
}

// Group Member Role
export enum GroupRole {
  ADMIN = 'ADMIN',
  MEMBER = 'MEMBER',
}

// Subscription Status
export enum SubscriptionStatus {
  NONE = 'NONE',
  REQUESTED = 'REQUESTED',
  ACTIVE = 'ACTIVE',
  EXPIRED = 'EXPIRED',
  DISABLED = 'DISABLED',
}

export enum NotificationCategory {
  ALL = 'ALL',
  CALLS = 'CALLS',
  MISSED_CALLS = 'MISSED_CALLS',
  MESSAGES = 'MESSAGES',
  GROUPS = 'GROUPS',
  FRIENDS = 'FRIENDS',
  SECURITY = 'SECURITY',
  SYSTEM = 'SYSTEM',
}

export enum NotificationType {
  CALL_INCOMING = 'CALL_INCOMING',
  CALL_MISSED = 'CALL_MISSED',
  CALL_REJECTED = 'CALL_REJECTED',
  CALL_ENDED = 'CALL_ENDED',
  CALL_GROUP_INVITE = 'CALL_GROUP_INVITE',
  CALL_PARTICIPANT_JOINED = 'CALL_PARTICIPANT_JOINED',
  CALL_PARTICIPANT_LEFT = 'CALL_PARTICIPANT_LEFT',
  MESSAGE_DIRECT = 'MESSAGE_DIRECT',
  MESSAGE_GROUP = 'MESSAGE_GROUP',
  MESSAGE_REPLY = 'MESSAGE_REPLY',
  MESSAGE_MENTION = 'MESSAGE_MENTION',
  MESSAGE_REACTION = 'MESSAGE_REACTION',
  FRIEND_REQUEST = 'FRIEND_REQUEST',
  FRIEND_ACCEPTED = 'FRIEND_ACCEPTED',
  FRIEND_REJECTED = 'FRIEND_REJECTED',
  GROUP_ADDED = 'GROUP_ADDED',
  GROUP_REMOVED = 'GROUP_REMOVED',
  GROUP_INVITE = 'GROUP_INVITE',
  GROUP_ADMIN_CHANGED = 'GROUP_ADMIN_CHANGED',
  GROUP_UPDATED = 'GROUP_UPDATED',
  SECURITY_NEW_LOGIN = 'SECURITY_NEW_LOGIN',
  SECURITY_ALERT = 'SECURITY_ALERT',
  SECURITY_OTP = 'SECURITY_OTP',
  SYSTEM_ANNOUNCEMENT = 'SYSTEM_ANNOUNCEMENT',
  APP_UPDATE = 'APP_UPDATE',
}

