import axios, { AxiosInstance } from 'axios';
import {
  ApiResponse,
  AuthTokens,
  User,
  UserProfile,
  Friendship,
  FriendRequest,
  Conversation,
  Message,
  CallRecord,
  CallSettings,
  CallKeyEnvelopeItem,
  AccountDeletionStatus,
  NotificationRecord,
  NotificationPreferenceItem,
  AppReleaseInfo,
  AppUpdateCheckResult,
} from '@messenger/shared';

export interface StorageAdapter {
  getItem: (key: string) => Promise<string | null> | string | null;
  setItem: (key: string, value: string) => Promise<void> | void;
  removeItem: (key: string) => Promise<void> | void;
}

// In-memory fallback storage
class MemoryStorageAdapter implements StorageAdapter {
  private store = new Map<string, string>();
  getItem(key: string) {
    return this.store.get(key) || null;
  }
  setItem(key: string, value: string) {
    this.store.set(key, value);
  }
  removeItem(key: string) {
    this.store.delete(key);
  }
}

export class MessengerApiClient {
  public http: AxiosInstance;
  private storage: StorageAdapter;
  private isRefreshing = false;
  private refreshSubscribers: ((token: string) => void)[] = [];

  constructor(
    private baseURL: string,
    storageAdapter?: StorageAdapter
  ) {
    this.storage = storageAdapter || (typeof window !== 'undefined' && window.localStorage ? window.localStorage : new MemoryStorageAdapter());

    this.http = axios.create({
      baseURL,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    this.setupInterceptors();
  }

  private extractError(error: any): Error {
    const serverMessage = error?.response?.data?.message;
    if (serverMessage) {
      const enhanced = new Error(serverMessage);
      (enhanced as any).response = error.response;
      (enhanced as any).status = error.response?.status;
      return enhanced;
    }
    return error;
  }

  private setupInterceptors() {
    // Request interceptor to inject JWT bearer token
    this.http.interceptors.request.use(async (config) => {
      const token = await this.getAccessToken();
      if (token && config.headers) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      return config;
    });

    // Response interceptor to handle 401s and automatic token refresh
    this.http.interceptors.response.use(
      (response) => response,
      async (error) => {
        const originalRequest = error.config;
        const isAuthEndpoint =
          originalRequest?.url?.includes('/auth/login') ||
          originalRequest?.url?.includes('/auth/register') ||
          originalRequest?.url?.includes('/auth/reset-password') ||
          originalRequest?.url?.includes('/auth/send-otp') ||
          originalRequest?.url?.includes('/auth/refresh') ||
          originalRequest?.url?.includes('/auth/verify-otp') ||
          originalRequest?.url?.includes('/auth/firebase-verify');

        if (error.response?.status === 401 && !originalRequest?._retry && !isAuthEndpoint) {
          if (this.isRefreshing) {
            return new Promise((resolve) => {
              this.refreshSubscribers.push((token: string) => {
                originalRequest.headers.Authorization = `Bearer ${token}`;
                resolve(this.http(originalRequest));
              });
            });
          }

          originalRequest._retry = true;
          this.isRefreshing = true;

          try {
            const refreshToken = await this.getRefreshToken();
            if (!refreshToken) {
              await this.clearTokens();
              return Promise.reject(this.extractError(error));
            }

            const res = await axios.post<ApiResponse<AuthTokens>>(`${this.baseURL}/auth/refresh`, {
              refreshToken,
            });

            if (res.data.success && res.data.data) {
              const newTokens = res.data.data;
              await this.setTokens(newTokens.accessToken, newTokens.refreshToken);
              this.onRefreshed(newTokens.accessToken);
              originalRequest.headers.Authorization = `Bearer ${newTokens.accessToken}`;
              return this.http(originalRequest);
            } else {
              await this.clearTokens();
              return Promise.reject(this.extractError(error));
            }
          } catch (refreshErr: any) {
            const status = refreshErr?.response?.status;
            if (status === 401 || status === 403) {
              await this.clearTokens();
            }
            return Promise.reject(this.extractError(refreshErr));
          } finally {
            this.isRefreshing = false;
            this.refreshSubscribers = [];
          }
        }

        return Promise.reject(this.extractError(error));
      }
    );
  }

  private onRefreshed(token: string) {
    this.refreshSubscribers.forEach((callback) => callback(token));
  }

  // Token management
  async getAccessToken(): Promise<string | null> {
    return this.storage.getItem('messenger_access_token');
  }

  async getRefreshToken(): Promise<string | null> {
    return this.storage.getItem('messenger_refresh_token');
  }

  async setTokens(accessToken: string, refreshToken: string): Promise<void> {
    await this.storage.setItem('messenger_access_token', accessToken);
    await this.storage.setItem('messenger_refresh_token', refreshToken);
  }

  async clearTokens(): Promise<void> {
    await this.storage.removeItem('messenger_access_token');
    await this.storage.removeItem('messenger_refresh_token');
  }

  // Auth endpoints
  async loginWithPassword(
    phoneNumber: string,
    password: string,
    deviceInfo?: { deviceId?: string; deviceName?: string; platform?: 'android' | 'ios' | 'web' }
  ): Promise<ApiResponse<AuthTokens>> {
    const res = await this.http.post('/auth/login', { phoneNumber, password, deviceInfo });
    if (res.data.success && res.data.data) {
      await this.setTokens(res.data.data.accessToken, res.data.data.refreshToken);
    }
    return res.data;
  }

  async registerWithPassword(data: {
    phoneNumber: string;
    otp: string;
    password: string;
    displayName?: string;
    deviceInfo?: { deviceId?: string; deviceName?: string; platform?: 'android' | 'ios' | 'web' };
  }): Promise<ApiResponse<AuthTokens>> {
    const res = await this.http.post('/auth/register', data);
    if (res.data.success && res.data.data) {
      await this.setTokens(res.data.data.accessToken, res.data.data.refreshToken);
    }
    return res.data;
  }

  async resetPassword(data: {
    phoneNumber: string;
    otp: string;
    newPassword: string;
  }): Promise<ApiResponse<{ message: string }>> {
    const res = await this.http.post('/auth/reset-password', data);
    return res.data;
  }

  async verifyFirebaseToken(
    idToken: string,
    phoneNumber: string,
    password?: string,
    deviceInfo?: { deviceId?: string; deviceName?: string; platform?: 'android' | 'ios' | 'web' }
  ): Promise<ApiResponse<AuthTokens>> {
    const res = await this.http.post('/auth/firebase-verify', { idToken, phoneNumber, password, deviceInfo });
    if (res.data.success && res.data.data) {
      await this.setTokens(res.data.data.accessToken, res.data.data.refreshToken);
    }
    return res.data;
  }

  async sendOtp(phoneNumber: string, purpose?: string): Promise<ApiResponse<{ message: string; cooldownSeconds: number; devOtp?: string }>> {
    const res = await this.http.post('/auth/send-otp', { phoneNumber, purpose });
    return res.data;
  }

  async verifyOtp(
    phoneNumber: string,
    otp: string,
    deviceInfo?: { deviceId?: string; deviceName?: string; platform?: 'android' | 'ios' | 'web' }
  ): Promise<ApiResponse<AuthTokens>> {
    const res = await this.http.post('/auth/verify-otp', { phoneNumber, otp, deviceInfo });
    if (res.data.success && res.data.data) {
      await this.setTokens(res.data.data.accessToken, res.data.data.refreshToken);
    }
    return res.data;
  }

  async logout(): Promise<ApiResponse<void>> {
    const refreshToken = await this.getRefreshToken();
    try {
      const res = await this.http.post('/auth/logout', { refreshToken });
      return res.data;
    } finally {
      await this.clearTokens();
    }
  }

  // User & Profile endpoints
  async getMe(): Promise<ApiResponse<User>> {
    const res = await this.http.get('/users/me');
    return res.data;
  }

  async updateProfile(profile: Partial<UserProfile>): Promise<ApiResponse<UserProfile>> {
    const res = await this.http.patch('/users/me/profile', profile);
    return res.data;
  }

  resolveMediaUrl(rawUrl?: string | null): string {
    if (!rawUrl) return '';
    if (/^(https?:|blob:|data:|file:)/i.test(rawUrl)) return rawUrl;
    const normalizedPath = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
    if (!this.baseURL || this.baseURL.startsWith('/')) {
      return normalizedPath;
    }
    try {
      const origin = new URL(this.baseURL).origin;
      return `${origin}${normalizedPath}`;
    } catch {
      return normalizedPath;
    }
  }

  async checkUsernameAvailability(
    username: string
  ): Promise<ApiResponse<{ available: boolean; username: string; message?: string }>> {
    const res = await this.http.get('/users/username-available', { params: { username } });
    return res.data;
  }

  async uploadAvatar(formData: FormData): Promise<ApiResponse<UserProfile>> {
    const res = await this.http.post('/users/me/avatar', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  }

  async removeAvatar(): Promise<ApiResponse<UserProfile>> {
    const res = await this.http.delete('/users/me/avatar');
    return res.data;
  }

  async updateAppearance(appearance: {
    themeMode?: 'DARK' | 'LIGHT' | 'SYSTEM';
    primaryColor?: string;
  }): Promise<ApiResponse<UserProfile>> {
    const res = await this.http.patch('/users/me/appearance', appearance);
    return res.data;
  }

  async searchUsers(query: string): Promise<ApiResponse<User[]>> {
    const res = await this.http.get('/users/search', { params: { query } });
    return res.data;
  }

  async getUserProfile(userId: string): Promise<
    ApiResponse<{
      id: string;
      phoneNumber: string | null;
      isFriend: boolean;
      isBlockedByMe: boolean;
      hasBlockedMe: boolean;
      profile: UserProfile | null;
    }>
  > {
    const res = await this.http.get(`/users/${userId}/profile`);
    return res.data;
  }

  // Friends & Relationship endpoints
  async getFriends(): Promise<ApiResponse<{ friends: Friendship[]; count: number; maxLimit: number }>> {
    const res = await this.http.get('/friends');
    return res.data;
  }

  async sendFriendRequest(recipientId: string): Promise<ApiResponse<FriendRequest>> {
    const res = await this.http.post('/friends/requests', { recipientId });
    return res.data;
  }

  async getIncomingFriendRequests(): Promise<ApiResponse<FriendRequest[]>> {
    const res = await this.http.get('/friends/requests/incoming');
    return res.data;
  }

  async getOutgoingFriendRequests(): Promise<ApiResponse<FriendRequest[]>> {
    const res = await this.http.get('/friends/requests/outgoing');
    return res.data;
  }

  async acceptFriendRequest(requestId: string): Promise<ApiResponse<Friendship>> {
    const res = await this.http.post(`/friends/requests/${requestId}/accept`);
    return res.data;
  }

  async rejectFriendRequest(requestId: string): Promise<ApiResponse<void>> {
    const res = await this.http.post(`/friends/requests/${requestId}/reject`);
    return res.data;
  }

  async cancelFriendRequest(requestId: string): Promise<ApiResponse<void>> {
    const res = await this.http.delete(`/friends/requests/${requestId}`);
    return res.data;
  }

  async removeFriend(friendId: string): Promise<ApiResponse<void>> {
    const res = await this.http.delete(`/friends/${friendId}`);
    return res.data;
  }

  async blockUser(userId: string): Promise<ApiResponse<void>> {
    const res = await this.http.post(`/friends/blocks/${userId}`);
    return res.data;
  }

  async unblockUser(userId: string): Promise<ApiResponse<void>> {
    const res = await this.http.delete(`/friends/blocks/${userId}`);
    return res.data;
  }

  // Conversations & Messages
  async getConversations(includeArchived = false): Promise<ApiResponse<Conversation[]>> {
    const res = await this.http.get('/conversations', { params: { archived: includeArchived } });
    return res.data;
  }

  async getConversation(id: string): Promise<ApiResponse<Conversation>> {
    const res = await this.http.get(`/conversations/${id}`);
    return res.data;
  }

  async createPrivateConversation(recipientId: string): Promise<ApiResponse<Conversation>> {
    const res = await this.http.post('/conversations/private', { recipientId });
    return res.data;
  }

  async deleteConversationPermanently(
    conversationId: string,
    extraMediaUrls: string[] = []
  ): Promise<ApiResponse<{ deletedConversationId: string; deletedMediaCount: number; participantIds: string[] }>> {
    const res = await this.http.delete(`/conversations/${conversationId}/permanent`, {
      data: { extraMediaUrls },
    });
    return res.data;
  }

  async getMessages(conversationId: string, cursor?: string, limit = 30): Promise<ApiResponse<{ messages: Message[]; nextCursor?: string }>> {
    const res = await this.http.get(`/conversations/${conversationId}/messages`, {
      params: { cursor, limit },
    });
    return res.data;
  }

  async sendMessage(data: {
    conversationId: string;
    content: string;
    type?: string;
    clientGeneratedId: string;
    replyToId?: string | null;
    forwardedFromId?: string | null;
    isEncrypted?: boolean;
    protocolVersion?: number;
    senderDeviceId?: string | null;
    envelopes?: any[];
    mediaUrl?: string | null;
    mediaFileName?: string | null;
    mediaFileSize?: number | null;
    mediaMimeType?: string | null;
    mediaEncrypted?: boolean;
    mediaSha256?: string | null;
  }): Promise<ApiResponse<Message>> {
    const res = await this.http.post('/messages', data);
    return res.data;
  }

  async editMessage(messageId: string, content: string, isEncrypted?: boolean, envelopes?: any[]): Promise<ApiResponse<Message>> {
    const res = await this.http.patch(`/messages/${messageId}`, { content, isEncrypted, envelopes });
    return res.data;
  }

  async deleteMessage(messageId: string, deleteForEveryone = false): Promise<ApiResponse<void>> {
    const res = await this.http.delete(`/messages/${messageId}`, {
      params: { deleteForEveryone },
    });
    return res.data;
  }

  async toggleReaction(messageId: string, emoji: string): Promise<ApiResponse<{ messageId: string; reactions: any[] }>> {
    const res = await this.http.post(`/messages/${messageId}/reactions`, { emoji });
    return res.data;
  }

  async pinMessage(conversationId: string, messageId: string, pinned = true): Promise<ApiResponse<void>> {
    const res = await this.http.post(`/messages/${messageId}/pin`, { conversationId, pinned });
    return res.data;
  }

  async starMessage(messageId: string, starred = true): Promise<ApiResponse<void>> {
    const res = await this.http.post(`/messages/${messageId}/star`, { starred });
    return res.data;
  }

  // Devices & E2EE Key Bundles
  async registerDevice(data: {
    deviceId: string;
    deviceName: string;
    platform: 'web' | 'android' | 'ios' | 'desktop';
    registrationId: number;
    identityDhPublicKey: string;
    identitySigningPublicKey: string;
    signedPreKeyId: number;
    signedPreKeyPublic: string;
    signedPreKeySignature: string;
    oneTimePreKeys: { keyId: number; publicKey: string }[];
  }): Promise<ApiResponse<any>> {
    const res = await this.http.post('/devices/register', data);
    return res.data;
  }

  async replenishPreKeys(deviceId: string, data: {
    signedPreKeyId?: number;
    signedPreKeyPublic?: string;
    signedPreKeySignature?: string;
    oneTimePreKeys: { keyId: number; publicKey: string }[];
  }): Promise<ApiResponse<{ availablePreKeysCount: number }>> {
    const res = await this.http.post(`/devices/${deviceId}/prekeys`, data);
    return res.data;
  }

  async getMyDevices(): Promise<ApiResponse<any[]>> {
    const res = await this.http.get('/devices');
    return res.data;
  }

  async revokeDevice(deviceId: string): Promise<ApiResponse<void>> {
    const res = await this.http.delete(`/devices/${deviceId}`);
    return res.data;
  }

  async getUserPreKeyBundles(userId: string): Promise<ApiResponse<any[]>> {
    const res = await this.http.get(`/devices/user/${userId}/bundles`);
    return res.data;
  }

  async getGroupPreKeyBundles(conversationId: string): Promise<ApiResponse<any[]>> {
    const res = await this.http.get(`/devices/conversation/${conversationId}/bundles`);
    return res.data;
  }

  async getKeyBackup(): Promise<
    ApiResponse<{
      encryptedKeyBackup: string;
      keyBackupSalt: string;
      keyBackupNonce: string;
      keyBackupUpdatedAt: string | null;
    } | null>
  > {
    const res = await this.http.get('/devices/key-backup');
    return res.data;
  }

  async upsertKeyBackup(data: {
    encryptedKeyBackup: string;
    keyBackupSalt: string;
    keyBackupNonce: string;
  }): Promise<ApiResponse<{ keyBackupUpdatedAt: string }>> {
    const res = await this.http.post('/devices/key-backup', data);
    return res.data;
  }

  async syncEnvelopes(data: {
    conversationId: string;
    envelopes: {
      messageId: string;
      recipientUserId: string;
      recipientDeviceId: string;
      ciphertext: string;
      nonce: string;
      dhPublicKey?: string | null;
      pn?: number | null;
      n?: number | null;
      x3dhHeader?: any;
      senderDeviceId?: string | null;
    }[];
  }): Promise<ApiResponse<{ syncedCount: number; messageIds: string[]; targetDeviceIds: string[] }>> {
    const res = await this.http.post('/messages/sync-envelopes', data);
    return res.data;
  }

  // Groups
  async createGroup(data: { name: string; description?: string | null; avatarUrl?: string | null; memberIds: string[] }): Promise<ApiResponse<Conversation>> {
    const res = await this.http.post('/groups', data);
    return res.data;
  }

  async addGroupMember(groupId: string, memberId: string): Promise<ApiResponse<void>> {
    const res = await this.http.post(`/groups/${groupId}/members`, { memberId });
    return res.data;
  }

  async removeGroupMember(groupId: string, memberId: string): Promise<ApiResponse<void>> {
    const res = await this.http.delete(`/groups/${groupId}/members/${memberId}`);
    return res.data;
  }

  async leaveGroup(groupId: string): Promise<ApiResponse<void>> {
    const res = await this.http.post(`/groups/${groupId}/leave`);
    return res.data;
  }

  // Archive
  async archiveConversation(conversationId: string): Promise<ApiResponse<void>> {
    const res = await this.http.post(`/archive/${conversationId}`);
    return res.data;
  }

  async unarchiveConversation(conversationId: string): Promise<ApiResponse<void>> {
    const res = await this.http.delete(`/archive/${conversationId}`);
    return res.data;
  }

  async getArchivedConversations(): Promise<ApiResponse<Conversation[]>> {
    const res = await this.http.get('/archive');
    return res.data;
  }

  async updateConversationPreferences(
    conversationId: string,
    prefs: {
      isPinned?: boolean;
      isMuted?: boolean;
      isArchived?: boolean;
      markedUnread?: boolean;
    }
  ): Promise<
    ApiResponse<{
      conversationId: string;
      isPinned: boolean;
      isMuted: boolean;
      isArchived: boolean;
      markedUnread: boolean;
    }>
  > {
    const res = await this.http.patch(`/conversations/${conversationId}/preferences`, prefs);
    return res.data;
  }

  // Calls & SFU
  async getIceServers(): Promise<ApiResponse<{ iceServers: any[]; hasTurnRelay?: boolean }>> {
    const res = await this.http.get('/calls/ice-servers');
    return res.data;
  }

  async getCallSettings(): Promise<ApiResponse<CallSettings>> {
    const res = await this.http.get('/calls/settings');
    return res.data;
  }

  async updateCallSettings(settings: Partial<CallSettings>): Promise<ApiResponse<CallSettings>> {
    const res = await this.http.patch('/calls/settings', settings);
    return res.data;
  }

  async translateSubtitleText(
    text: string,
    targetLang: string,
    sourceLang = 'auto'
  ): Promise<ApiResponse<{ translatedText: string; detectedSourceLang?: string }>> {
    const res = await this.http.post('/calls/translate', { text, targetLang, sourceLang });
    return res.data;
  }

  async getCall(callId: string): Promise<ApiResponse<CallRecord & { participants?: any[] }>> {
    const res = await this.http.get(`/calls/${callId}`);
    return res.data;
  }

  async initiateCall(
    recipientId: string,
    conversationId?: string,
    clientRequestId?: string,
    callType: 'AUDIO' | 'VIDEO' = 'AUDIO'
  ): Promise<ApiResponse<CallRecord>> {
    const res = await this.http.post('/calls', {
      recipientId,
      conversationId,
      callType,
      ...(clientRequestId ? { clientRequestId } : {}),
    });
    return res.data;
  }

  async initiateGroupCall(
    conversationId: string,
    callType: 'AUDIO' | 'VIDEO' = 'AUDIO'
  ): Promise<ApiResponse<any>> {
    const res = await this.http.post('/calls/group', { conversationId, callType });
    return res.data;
  }

  async upgradeCallToVideo(callId: string): Promise<
    ApiResponse<{
      callId: string;
      callSessionId: string;
      callType: 'AUDIO' | 'VIDEO';
      participantIds: string[];
    }>
  > {
    const res = await this.http.post(`/calls/${callId}/upgrade-video`);
    return res.data;
  }

  async escalateCallToGroup(callId: string, inviteeUserIds: string[]): Promise<ApiResponse<any>> {
    const res = await this.http.post(`/calls/${callId}/escalate`, { inviteeUserIds });
    return res.data;
  }

  async inviteToCall(callId: string, userId: string): Promise<ApiResponse<any>> {
    const res = await this.http.post(`/calls/${callId}/invite`, { userId });
    return res.data;
  }

  async removeCallParticipant(
    callId: string,
    userId: string
  ): Promise<
    ApiResponse<{
      callSessionId: string;
      removedUserId: string;
      keyEpoch: number;
      remainingParticipantIds?: string[];
    }>
  > {
    const res = await this.http.post(`/calls/${callId}/participants/${userId}/remove`);
    return res.data;
  }

  async publishCallKeys(
    callId: string,
    payload: {
      epoch: number;
      senderDeviceId: string;
      algorithm?: string;
      reason?: string;
      envelopes: Array<{
        recipientUserId: string;
        recipientDeviceId: string;
        ciphertext: string;
        nonce: string;
        x3dhHeader?: any;
      }>;
    }
  ): Promise<ApiResponse<{ callSessionId: string; epoch: number; storedEnvelopesCount: number }>> {
    const res = await this.http.post(`/calls/${callId}/keys`, payload);
    return res.data;
  }

  async getCallKeys(
    callId: string,
    deviceId?: string,
    epoch?: number
  ): Promise<
    ApiResponse<{
      callId: string;
      callSessionId: string;
      currentEpoch: number;
      envelopes: CallKeyEnvelopeItem[];
    }>
  > {
    const res = await this.http.get(`/calls/${callId}/keys`, {
      params: { ...(deviceId ? { deviceId } : {}), ...(epoch ? { epoch } : {}) },
    });
    return res.data;
  }

  async getCallToken(
    callId: string,
    deviceId?: string
  ): Promise<
    ApiResponse<{
      transport?: 'LIVEKIT' | 'WEBRTC_MESH';
      serverUrl?: string | null;
      token: string | null;
      livekitUrl: string | null;
      roomName: string;
      callType?: 'AUDIO' | 'VIDEO';
      keyEpoch?: number;
      expiresAt?: string | null;
      e2eeKeySalt?: string | null;
      participants?: any[];
    }>
  > {
    const res = await this.http.post(`/calls/${callId}/join-token`, deviceId ? { deviceId } : {});
    return res.data;
  }

  async getCallHistory(): Promise<ApiResponse<CallRecord[]>> {
    const res = await this.http.get('/calls/history');
    return res.data;
  }

  async updateCallState(callId: string, status: string, durationSeconds?: number): Promise<ApiResponse<CallRecord>> {
    const res = await this.http.patch(`/calls/${callId}/state`, { status, durationSeconds });
    return res.data;
  }

  async getActiveCall(): Promise<ApiResponse<CallRecord | null>> {
    const res = await this.http.get('/calls/active');
    return res.data;
  }

  async acceptCall(callId: string, deviceId?: string): Promise<ApiResponse<CallRecord>> {
    const res = await this.http.post(`/calls/${callId}/accept`, deviceId ? { deviceId } : {});
    return res.data;
  }

  async rejectCall(callId: string): Promise<ApiResponse<CallRecord>> {
    const res = await this.http.post(`/calls/${callId}/reject`);
    return res.data;
  }

  async cancelCall(callId: string): Promise<ApiResponse<CallRecord>> {
    const res = await this.http.post(`/calls/${callId}/cancel`);
    return res.data;
  }

  async endCall(callId: string, durationSeconds?: number): Promise<ApiResponse<CallRecord>> {
    const res = await this.http.post(`/calls/${callId}/end`, { durationSeconds });
    return res.data;
  }

  async respondToCall(
    callId: string,
    action: 'ACCEPT' | 'REJECT',
    deviceId?: string
  ): Promise<ApiResponse<CallRecord>> {
    const res = await this.http.post(`/calls/${callId}/respond`, {
      action,
      ...(deviceId ? { deviceId } : {}),
    });
    return res.data;
  }

  async respondToGroupCallInvite(
    callSessionId: string,
    action: 'ACCEPT' | 'REJECT'
  ): Promise<ApiResponse<{ callSessionId: string; status: string }>> {
    const res = await this.http.post(`/calls/${callSessionId}/invitation/respond`, { action });
    return res.data;
  }

  // Push & Notification Center / Preferences
  async registerPushToken(
    token: string,
    platform: 'expo' | 'fcm' | 'apns' | 'voip_apns' | 'web',
    meta?: { deviceId?: string; deviceName?: string; notificationProvider?: 'expo' | 'fcm' | 'apns' | 'webpush' }
  ): Promise<ApiResponse<void>> {
    const res = await this.http.post('/notifications/tokens', { token, platform, ...meta });
    return res.data;
  }

  async unregisterPushToken(token?: string, deviceId?: string): Promise<ApiResponse<void>> {
    const res = await this.http.delete('/notifications/tokens', { data: { token, deviceId } });
    return res.data;
  }

  async getNotifications(params?: {
    cursor?: string;
    limit?: number;
    unreadOnly?: boolean;
    category?: string;
  }): Promise<ApiResponse<{ items: NotificationRecord[]; unreadCount: number; nextCursor?: string }>> {
    const res = await this.http.get('/notifications', { params });
    return res.data;
  }

  async markNotificationRead(notificationId: string): Promise<ApiResponse<NotificationRecord>> {
    const res = await this.http.patch(`/notifications/${notificationId}/read`);
    return res.data;
  }

  async markAllNotificationsRead(): Promise<ApiResponse<{ updatedCount: number }>> {
    const res = await this.http.post('/notifications/read-all');
    return res.data;
  }

  async deleteNotification(notificationId: string): Promise<ApiResponse<void>> {
    const res = await this.http.delete(`/notifications/${notificationId}`);
    return res.data;
  }

  async clearNotifications(): Promise<ApiResponse<{ deletedCount: number }>> {
    const res = await this.http.delete('/notifications');
    return res.data;
  }

  async getNotificationPreferences(): Promise<ApiResponse<NotificationPreferenceItem[]>> {
    const res = await this.http.get('/notifications/preferences');
    return res.data;
  }

  async updateNotificationPreferences(
    preferences: Partial<NotificationPreferenceItem>[]
  ): Promise<ApiResponse<NotificationPreferenceItem[]>> {
    const res = await this.http.patch('/notifications/preferences', { preferences });
    return res.data;
  }

  async ackNotificationDelivery(notificationId: string, status: 'DELIVERED' | 'OPENED'): Promise<ApiResponse<void>> {
    const res = await this.http.post(`/notifications/${notificationId}/ack`, { status });
    return res.data;
  }

  // MASTER PERMANENT ACCOUNT DELETION
  async requestAccountDeletion(): Promise<ApiResponse<{ message: string; cooldownSeconds: number; devOtp?: string }>> {
    const res = await this.http.post('/account-deletion/request');
    return res.data;
  }

  async confirmAccountDeletion(otp: string, confirmationPhrase: string): Promise<ApiResponse<AccountDeletionStatus>> {
    const res = await this.http.post('/account-deletion/confirm', { otp, confirmationPhrase });
    if (res.data.success) {
      await this.clearTokens();
    }
    return res.data;
  }

  async getAccountDeletionStatus(jobId: string): Promise<ApiResponse<AccountDeletionStatus>> {
    const res = await this.http.get(`/account-deletion/status/${jobId}`);
    return res.data;
  }

  // Subscriptions
  async getSubscriptionStatus(): Promise<ApiResponse<{
    id: string;
    phoneNumber: string;
    subscriptionStatus: string;
    subscriptionPlan?: string | null;
    subscriptionRequestedAt?: string | null;
    subscriptionActivatedAt?: string | null;
    subscriptionExpiresAt?: string | null;
    subscriptionDisabledReason?: string | null;
  }>> {
    const res = await this.http.get('/subscriptions/me');
    return res.data;
  }

  async requestSubscription(notes?: string): Promise<ApiResponse<any>> {
    const res = await this.http.post('/subscriptions/request', { notes });
    return res.data;
  }

  // App Releases & Self-Update (F-Droid style Android OTA)
  async getLatestAndroidRelease(): Promise<ApiResponse<AppReleaseInfo>> {
    const res = await this.http.get('/releases/apk');
    return res.data;
  }

  async checkAndroidUpdate(versionCode: number): Promise<ApiResponse<AppUpdateCheckResult>> {
    const res = await this.http.get('/releases/apk/check', {
      params: { versionCode },
    });
    return res.data;
  }

  async getAndroidReleaseHistory(limit = 15): Promise<ApiResponse<AppReleaseInfo[]>> {
    const res = await this.http.get('/releases/apk/history', {
      params: { limit },
    });
    return res.data;
  }
}

