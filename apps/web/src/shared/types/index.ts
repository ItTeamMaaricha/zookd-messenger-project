import {
  CallStatus,
  MessageStatus,
  MessageType,
  ConversationType,
  FriendRequestStatus,
  GroupRole,
} from '../constants/index.js';

export interface User {
  id: string;
  phoneNumber: string;
  createdAt: string;
  updatedAt: string;
  profile?: UserProfile | null;
  friendCount?: number;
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
  readReceiptsEnabled: boolean;
}

export interface Friendship {
  id: string;
  userId: string;
  friendId: string;
  friend: {
    id: string;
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
  content: string;
  type: MessageType;
  clientGeneratedId: string;
  replyToId?: string | null;
  replyTo?: {
    id: string;
    content: string;
    senderId: string;
    sender?: {
      profile?: {
        displayName: string;
      } | null;
    };
  } | null;
  isEdited: boolean;
  isDeletedForEveryone: boolean;
  attachments?: MessageAttachment[];
  receipts?: MessageReceipt[];
  status?: MessageStatus;
  createdAt: string;
  updatedAt: string;
  sender?: {
    id: string;
    profile?: UserProfile | null;
  };
}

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

export interface CallRecord {
  id: string;
  callerId: string;
  recipientId: string;
  conversationId?: string | null;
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

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  message?: string;
  error?: {
    code: string;
    details?: any;
  };
}

