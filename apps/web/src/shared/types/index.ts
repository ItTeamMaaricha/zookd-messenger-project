import {
  CallStatus,
  CallMode,
  MessageStatus,
  MessageType,
  ConversationType,
  FriendRequestStatus,
  GroupRole,
  SubscriptionStatus,
} from '../constants/index.js';
import { PrimaryColorId, ThemeMode } from '../constants/brand.js';

export interface User {
  id: string;
  phoneNumber: string;
  subscriptionStatus?: SubscriptionStatus;
  subscriptionPlan?: string | null;
  subscriptionRequestedAt?: string | null;
  subscriptionActivatedAt?: string | null;
  subscriptionExpiresAt?: string | null;
  subscriptionDisabledReason?: string | null;
  createdAt: string;
  updatedAt: string;
  profile?: UserProfile | null;
  friendCount?: number;
  maxFriends?: number;
}

export interface UserProfile {
  id: string;
  userId: string;
  displayName: string;
  username: string;
  bio?: string | null;
  avatarUrl?: string | null;
  isOnline: boolean;
  lastSeenAt?: string | null;
  isOnlineVisible: boolean;
  lastSeenPrivacy: 'EVERYONE' | 'FRIENDS_ONLY' | 'NOBODY';
  phoneNumberPrivacy?: 'EVERYONE' | 'FRIENDS_ONLY' | 'NOBODY';
  readReceiptsEnabled: boolean;
  themeMode?: ThemeMode;
  primaryColor?: PrimaryColorId;
}

export interface Friendship {
  id: string;
  userId: string;
  friendId: string;
  friend: {
    id: string;
    phoneNumber?: string | null;
    profile?: UserProfile | null;
  };
  createdAt: string;
}

export interface FriendRequest {
  id: string;
  senderId: string;
  recipientId: string;
  status: FriendRequestStatus;
  createdAt: string;
  sender?: {
    id: string;
    profile?: UserProfile | null;
  };
  recipient?: {
    id: string;
    profile?: UserProfile | null;
  };
}

export interface ConversationParticipant {
  id: string;
  conversationId: string;
  userId: string;
  isArchived: boolean;
  isPinned?: boolean;
  isMuted?: boolean;
  markedUnread?: boolean;
  lastReadMessageId?: string | null;
  joinedAt: string;
  user?: {
    id: string;
    profile?: UserProfile | null;
  };
}

export interface MessageAttachment {
  id: string;
  messageId: string;
  url: string;
  fileName?: string | null;
  fileSize?: number | null;
  mimeType?: string | null;
  isEncrypted?: boolean;
  ciphertextSha256?: string | null;
}

export interface MessageReaction {
  id: string;
  messageId: string;
  userId: string;
  emoji: string;
  createdAt: string;
}

export interface EncryptedDeviceEnvelope {
  id: string;
  messageId: string;
  recipientUserId: string;
  recipientDeviceId: string;
  ciphertext: string;
  nonce: string;
  dhPublicKey?: string | null;
  pn?: number | null;
  n?: number | null;
  x3dhHeader?: any;
  senderKeyId?: number | null;
  senderKeyIteration?: number | null;
  senderKeySignature?: string | null;
}

export interface UserDevice {
  id: string;
  userId: string;
  deviceId: string;
  deviceName: string;
  platform: string;
  registrationId: number;
  identityDhPublicKey: string;
  identitySigningPublicKey: string;
  signedPreKeyId: number;
  signedPreKeyPublic: string;
  signedPreKeySignature: string;
  availablePreKeysCount?: number;
  isRevoked: boolean;
  lastSeenAt: string;
  createdAt: string;
}

export interface MessageReceipt {
  id: string;
  messageId: string;
  userId: string;
  status: MessageStatus;
  timestamp: string;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderDeviceId?: string | null;
  content: string;
  type: MessageType;
  clientGeneratedId: string;
  isEncrypted?: boolean;
  protocolVersion?: number;
  replyToId?: string | null;
  replyTo?: {
    id: string;
    content: string;
    senderId: string;
    isEncrypted?: boolean;
    sender?: {
      profile?: {
        displayName: string;
      } | null;
    };
  } | null;
  forwardedFromId?: string | null;
  isEdited: boolean;
  isDeletedForEveryone: boolean;
  isPinned?: boolean;
  isStarred?: boolean;
  attachments?: MessageAttachment[];
  receipts?: MessageReceipt[];
  reactions?: MessageReaction[];
  envelopes?: EncryptedDeviceEnvelope[];
  status?: MessageStatus;
  createdAt: string;
  updatedAt: string;
  sender?: {
    id: string;
    profile?: UserProfile | null;
  };
}

export type ConversationRelationshipStatus =
  | 'NONE'
  | 'FRIENDS'
  | 'PENDING_SENT'
  | 'PENDING_RECEIVED'
  | 'REJECTED'
  | 'BLOCKED';

export interface Conversation {
  id: string;
  type: ConversationType;
  name?: string | null;
  avatarUrl?: string | null;
  description?: string | null;
  createdAt: string;
  updatedAt: string;
  participants: ConversationParticipant[];
  lastMessage?: Message | null;
  unreadCount?: number;
  isArchived?: boolean;
  isPinned?: boolean;
  isMuted?: boolean;
  markedUnread?: boolean;
  relationshipStatus?: ConversationRelationshipStatus;
  friendRequestId?: string | null;
  friendRequestSenderId?: string | null;
}

export interface GroupMember {
  id: string;
  groupId: string;
  userId: string;
  role: GroupRole;
  joinedAt: string;
  user?: {
    id: string;
    profile?: UserProfile | null;
  };
}

export type CallAppState =
  | 'ringing'
  | 'accepted'
  | 'active'
  | 'ended'
  | 'cancelled'
  | 'missed'
  | 'failed';

export type CallMediaState =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'failed';

export type CallKeyExchangeState = 'pending' | 'exchanging' | 'ready' | 'failed';

export type CallQualityLevel = 'GOOD' | 'DEGRADED' | 'CRITICAL';

export interface CallTelemetryMetrics {
  rttMs: number;
  jitterMs: number;
  packetLossPct: number;
  bitrateKbps: number;
  quality: CallQualityLevel;
  updatedAt: number;
}

export interface CallKeyEnvelopeItem {
  id?: string;
  callSessionId: string;
  epoch: number;
  senderUserId: string;
  senderDeviceId: string;
  recipientUserId: string;
  recipientDeviceId: string;
  ciphertext: string;
  nonce: string;
  x3dhHeader?: any;
  createdAt?: string;
}

export type SubtitleTextSize = 'SMALL' | 'MEDIUM' | 'LARGE';

export interface CallSettings {
  allowCallsFrom: 'FRIENDS_ONLY' | 'NOBODY';
  allowGroupInvites: boolean;
  lowDataMode: boolean;
  subtitlesEnabled?: boolean;
  spokenLanguage?: string;
  subtitleLanguage?: string;
  showOriginalSubtitles?: boolean;
  subtitleTextSize?: SubtitleTextSize;
  updatedAt?: string;
}

export interface CallSubtitleItem {
  id: string;
  callId: string;
  speakerId: string;
  speakerName: string;
  originalText: string;
  translatedText: string;
  sourceLang: string;
  targetLang: string;
  isFinal: boolean;
  timestamp: number;
}

export interface CallParticipantInfo {
  id: string;
  callSessionId: string;
  userId: string;
  role?: string;
  status: string;
  isMuted: boolean;
  isVideoEnabled?: boolean;
  isScreenSharing?: boolean;
  joinedAt?: string | null;
  leftAt?: string | null;
  user?: {
    id: string;
    profile?: UserProfile | null;
  };
}

export interface CallSessionInfo {
  id: string;
  mode: CallMode;
  callType?: 'AUDIO' | 'VIDEO';
  status: CallStatus;
  roomName?: string | null;
  initiatorId: string;
  conversationId?: string | null;
  keyEpoch?: number;
  expiresAt?: string | null;
  e2eeKeySalt?: string | null;
  startedAt?: string | null;
  endedAt?: string | null;
  participants: CallParticipantInfo[];
}

export interface CallRecord {
  id: string;
  callerId: string;
  recipientId: string;
  conversationId?: string | null;
  callSessionId?: string | null;
  clientRequestId?: string | null;
  acceptedDeviceId?: string | null;
  mode?: CallMode;
  callType?: 'AUDIO' | 'VIDEO';
  roomName?: string | null;
  keyEpoch?: number;
  expiresAt?: string | null;
  e2eeKeySalt?: string | null;
  status: CallStatus;
  startedAt?: string | null;
  endedAt?: string | null;
  durationSeconds?: number | null;
  createdAt: string;
  caller?: {
    id: string;
    profile?: UserProfile | null;
  };
  recipient?: {
    id: string;
    profile?: UserProfile | null;
  };
}

export interface AccountDeletionStatus {
  jobId: string;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
  startedAt: string;
  completedAt?: string | null;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: User;
}

export type LockScreenPrivacy = 'SHOW_ALL' | 'HIDE_CONTENT' | 'HIDE_ALL';

export interface NotificationPreferenceItem {
  category: string;
  enabled: boolean;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  showPreview: boolean;
  lockScreenPrivacy: LockScreenPrivacy;
  updatedAt?: string;
}

export interface NotificationRecord {
  id: string;
  recipientId: string;
  senderId?: string | null;
  category: string;
  type: string;
  title: string;
  body: string;
  data?: Record<string, any> | null;
  referenceId?: string | null;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
  sender?: {
    id: string;
    profile?: {
      displayName: string;
      username: string;
      avatarUrl?: string | null;
    } | null;
  } | null;
}

export interface AppReleaseInfo {
  id?: string | null;
  available: boolean;
  platform: 'ANDROID' | 'IOS';
  storageDriver: string;
  storageKey?: string | null;
  version: string;
  versionName: string;
  versionCode: number;
  releaseTitle: string;
  features: string[];
  fixes: string[];
  releaseNotes?: string | null;
  isMandatory: boolean;
  isPublished?: boolean;
  fileName: string;
  fileSize: number;
  fileSizeLabel: string;
  sha256: string | null;
  updatedAt: string | null;
  publishedAt?: string | null;
  downloadUrl: string | null;
}

export interface AppUpdateCheckResult {
  updateAvailable: boolean;
  isMandatory?: boolean;
  currentVersionCode: number;
  latestRelease: AppReleaseInfo | null;
}

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  message?: string;
  error?: {
    code: string;
    details?: any;
  };
}

