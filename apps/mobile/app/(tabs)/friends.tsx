import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  RefreshControl,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { apiClient, socketManager } from '../../lib/app-services';
import { useAuth } from '../../lib/app-context';
import { Friendship, FriendRequest, MAX_FRIENDS_LIMIT, SOCKET_EVENTS, ThemePalette } from '@messenger/shared';
import { Phone, UserMinus } from 'lucide-react-native';
import { useMobileTheme } from '../../lib/theme';
import { showAlert } from '../../lib/alert';
import { useMobileCall } from '../../lib/call-manager';
import { AnimatedLoadingDots, ContactListSkeleton } from '../../components/LoadingSkeleton';

export default function FriendsScreen() {
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [incoming, setIncoming] = useState<FriendRequest[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequest[]>([]);
  const [friendCount, setFriendCount] = useState(0);
  const { user, refreshUser } = useAuth();
  const [maxLimit, setMaxLimit] = useState<number>(user?.maxFriends ?? MAX_FRIENDS_LIMIT);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const router = useRouter();
  const { startOutgoingCall } = useMobileCall();
  const { palette } = useMobileTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const effectiveLimit = maxLimit ?? user?.maxFriends ?? MAX_FRIENDS_LIMIT;
  const isAtFriendLimit = friendCount >= effectiveLimit;

  const loadData = async () => {
    try {
      const [friendsRes, inRes, outRes] = await Promise.all([
        apiClient.getFriends(),
        apiClient.getIncomingFriendRequests(),
        apiClient.getOutgoingFriendRequests(),
      ]);
      if (friendsRes.success && friendsRes.data) {
        setFriends(friendsRes.data.friends);
        setFriendCount(friendsRes.data.count);
        if (typeof friendsRes.data.maxLimit === 'number') {
          setMaxLimit(friendsRes.data.maxLimit);
        }
      }
      if (inRes.success && inRes.data) {
        setIncoming(inRes.data);
      }
      if (outRes.success && outRes.data) {
        setOutgoing(outRes.data);
      }
    } catch {} finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const un1 = socketManager.on(SOCKET_EVENTS.FRIEND_REQUEST_RECEIVED, () => loadData());
    const un2 = socketManager.on(SOCKET_EVENTS.FRIEND_REQUEST_ACCEPTED, () => {
      loadData();
      refreshUser().catch(() => {});
    });
    const un3 = socketManager.on(SOCKET_EVENTS.FRIEND_REQUEST_REJECTED, () => loadData());
    const un4 = socketManager.on(SOCKET_EVENTS.FRIEND_REMOVED, () => {
      loadData();
      refreshUser().catch(() => {});
    });
    const un5 = socketManager.on(SOCKET_EVENTS.USER_FRIEND_LIMIT_UPDATED, (p: any) => {
      if (typeof p?.maxFriends === 'number') setMaxLimit(p.maxFriends);
      loadData();
      refreshUser().catch(() => {});
    });
    return () => {
      un1();
      un2();
      un3();
      un4();
      un5();
    };
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      loadData();
    }, [])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await apiClient.searchUsers(searchQuery.trim());
      if (res.success && res.data) {
        setSearchResults(res.data);
      }
    } catch (err: any) {
      showAlert('Search Error', err.message);
    } finally {
      setSearching(false);
    }
  };

  const handleAddFriend = async (recipientId: string, openChatAfter = false) => {
    if (isAtFriendLimit) {
      showAlert(
        'Friend Limit Reached',
        `You have reached your friend limit of ${effectiveLimit} friends. You cannot add new friends or message new people.`
      );
      return;
    }
    try {
      await apiClient.sendFriendRequest(recipientId);
      await Promise.all([handleSearch(), loadData()]);
      if (openChatAfter) {
        await handleStartChat(recipientId);
      } else {
        showAlert('Success', 'Friend request dispatched! You can tap Message to say hi.');
      }
    } catch (err: any) {
      showAlert('Error', err.message);
    }
  };

  const handleAcceptRequest = async (requestId: string) => {
    try {
      await apiClient.acceptFriendRequest(requestId);
      loadData();
    } catch (err: any) {
      showAlert('Error', err.message);
    }
  };

  const handleRejectRequest = async (requestId: string) => {
    try {
      await apiClient.rejectFriendRequest(requestId);
      loadData();
    } catch (err: any) {
      showAlert('Error', err.message);
    }
  };

  const handleCancelRequest = async (requestId: string) => {
    try {
      await apiClient.cancelFriendRequest(requestId);
      loadData();
    } catch (err: any) {
      showAlert('Error', err.message);
    }
  };

  const handleRemoveFriend = async (friendId: string, name?: string | null) => {
    try {
      await apiClient.removeFriend(friendId);
      showAlert('Removed', `${name || 'Friend'} removed from contacts.`);
      loadData();
    } catch (err: any) {
      showAlert('Error', err.message);
    }
  };

  const handleStartChat = async (friendId: string) => {
    try {
      const res = await apiClient.createPrivateConversation(friendId);
      if (res.success && res.data) {
        router.push({ pathname: '/chat/[id]', params: { id: res.data.id } });
      }
    } catch (err: any) {
      showAlert('Error', err.message);
    }
  };

  const handleStartCall = async (friendId: string, friendName?: string) => {
    try {
      const res = await apiClient.createPrivateConversation(friendId);
      if (res.success && res.data) {
        await startOutgoingCall({
          recipientId: friendId,
          conversationId: res.data.id,
          displayName: friendName || 'Friend',
        });
      }
    } catch (err: any) {
      showAlert('Call Error', err.message || 'Failed to start call');
    }
  };

  return (
    <ScrollView
      style={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={palette.primaryColor.primary}
        />
      }
    >
      {/* Editable Friends Limit Card */}
      <View style={styles.capacityCard}>
        <View style={styles.capacityHeader}>
          <Text style={styles.capacityTitle}>CONTACTS CAPACITY</Text>
          <Text style={[styles.capacityCount, isAtFriendLimit && { color: '#f87171' }]}>
            {friendCount} / {effectiveLimit}
          </Text>
        </View>
        <View style={styles.progressBarBg}>
          <View
            style={[
              styles.progressBarFill,
              {
                width: `${
                  effectiveLimit > 0 ? Math.min((friendCount / effectiveLimit) * 100, 100) : 100
                }%`,
              },
              isAtFriendLimit && { backgroundColor: '#ef4444' },
            ]}
          />
        </View>
        {isAtFriendLimit && (
          <Text style={{ color: '#f87171', fontSize: 12, marginTop: 8, lineHeight: 16 }}>
            Friend limit reached ({effectiveLimit}/{effectiveLimit}). You cannot add or message new people until you remove a friend or an admin increases your limit.
          </Text>
        )}
      </View>

      {/* Search & Add Friend */}
      <View style={styles.searchBar}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search by name, @username, phone, or user ID..."
          placeholderTextColor={palette.textSecondary}
          value={searchQuery}
          onChangeText={setSearchQuery}
          onSubmitEditing={handleSearch}
        />
        <TouchableOpacity style={styles.searchButton} onPress={handleSearch} disabled={searching}>
          {searching ? (
            <AnimatedLoadingDots color="#ffffff" size={5} />
          ) : (
            <Text style={styles.searchButtonText}>Search</Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Search Results */}
      {searchResults.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>SEARCH RESULTS</Text>
          {searchResults.map((u) => (
            <View key={u.id} style={styles.resultItem}>
              <View style={{ flex: 1 }}>
                <Text style={styles.friendName}>{u.profile?.displayName}</Text>
                <Text style={styles.friendUsername}>
                  @{u.profile?.username}
                  {u.phoneNumber ? ` • ${u.phoneNumber}` : ''}
                </Text>
              </View>
              {u.relationshipStatus === 'FRIENDS' ? (
                <TouchableOpacity style={styles.actionBtnSmall} onPress={() => handleStartChat(u.id)}>
                  <Text style={styles.actionBtnText}>Chat</Text>
                </TouchableOpacity>
              ) : u.relationshipStatus === 'REQUEST_SENT' ? (
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <TouchableOpacity
                    style={[styles.actionBtnSmall, isAtFriendLimit && { opacity: 0.4 }]}
                    disabled={isAtFriendLimit}
                    onPress={() => handleStartChat(u.id)}
                  >
                    <Text style={styles.actionBtnText}>Message</Text>
                  </TouchableOpacity>
                  {u.friendRequestId ? (
                    <TouchableOpacity
                      style={styles.rejectBtnSmall}
                      onPress={() => handleCancelRequest(u.friendRequestId)}
                    >
                      <Text style={styles.rejectBtnText}>Cancel</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : u.relationshipStatus === 'REQUEST_RECEIVED' ? (
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {u.friendRequestId ? (
                    <TouchableOpacity
                      style={[styles.actionBtnSmall, isAtFriendLimit && { opacity: 0.4 }]}
                      disabled={isAtFriendLimit}
                      onPress={() => handleAcceptRequest(u.friendRequestId)}
                    >
                      <Text style={styles.actionBtnText}>Accept</Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    style={styles.rejectBtnSmall}
                    onPress={() => handleStartChat(u.id)}
                  >
                    <Text style={[styles.rejectBtnText, { color: palette.textPrimary }]}>Open</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <TouchableOpacity
                    style={[styles.rejectBtnSmall, isAtFriendLimit && { opacity: 0.4 }]}
                    disabled={isAtFriendLimit}
                    onPress={() => handleAddFriend(u.id, false)}
                  >
                    <Text style={[styles.rejectBtnText, { color: palette.primaryColor.primary }]}>Add</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.actionBtnSmall, isAtFriendLimit && { opacity: 0.4 }]}
                    disabled={isAtFriendLimit}
                    onPress={() => handleAddFriend(u.id, true)}
                  >
                    <Text style={styles.actionBtnText}>Message</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ))}
        </View>
      )}

      {/* Incoming Requests */}
      {incoming.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>INCOMING REQUESTS ({incoming.length})</Text>
          {incoming.map((r) => (
            <View key={r.id} style={styles.resultItem}>
              <View style={{ flex: 1 }}>
                <Text style={styles.friendName}>{r.sender?.profile?.displayName}</Text>
                <Text style={styles.friendUsername}>@{r.sender?.profile?.username}</Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <TouchableOpacity style={styles.rejectBtnSmall} onPress={() => handleStartChat(r.senderId)}>
                  <Text style={[styles.rejectBtnText, { color: palette.textPrimary }]}>Chat</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionBtnSmall, isAtFriendLimit && { opacity: 0.4 }]}
                  disabled={isAtFriendLimit}
                  onPress={() => handleAcceptRequest(r.id)}
                >
                  <Text style={styles.actionBtnText}>Accept</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.rejectBtnSmall}
                  onPress={() => handleRejectRequest(r.id)}
                >
                  <Text style={styles.rejectBtnText}>Reject</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      )}

      {/* Outgoing Requests */}
      {outgoing.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>SENT REQUESTS ({outgoing.length})</Text>
          {outgoing.map((r) => (
            <View key={r.id} style={styles.resultItem}>
              <View style={{ flex: 1 }}>
                <Text style={styles.friendName}>{r.recipient?.profile?.displayName}</Text>
                <Text style={styles.friendUsername}>@{r.recipient?.profile?.username}</Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <TouchableOpacity
                  style={[styles.actionBtnSmall, isAtFriendLimit && { opacity: 0.4 }]}
                  disabled={isAtFriendLimit}
                  onPress={() => handleStartChat(r.recipientId)}
                >
                  <Text style={styles.actionBtnText}>Message</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.rejectBtnSmall} onPress={() => handleCancelRequest(r.id)}>
                  <Text style={styles.rejectBtnText}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      )}

      {/* Friends List */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>MY CONTACTS ({friends.length})</Text>
        {loading && friends.length === 0 ? (
          <ContactListSkeleton palette={palette} label="Loading contacts..." />
        ) : null}
        <FlatList
          data={friends}
          scrollEnabled={false}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            !loading ? (
              <Text style={{ color: palette.textSecondary, fontSize: 13, paddingVertical: 16 }}>
                No contacts yet. Search by name, @username, phone number, or user ID above.
              </Text>
            ) : null
          }
          renderItem={({ item }) => (
            <View style={styles.friendItem}>
              <View style={styles.friendInfo}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {item.friend.profile?.displayName?.[0]?.toUpperCase() || 'U'}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.friendName}>{item.friend.profile?.displayName}</Text>
                  <Text style={styles.friendUsername}>
                    @{item.friend.profile?.username}
                    {item.friend.phoneNumber ? ` • ${item.friend.phoneNumber}` : ''}
                  </Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                <TouchableOpacity
                  style={styles.callBtn}
                  onPress={() => handleStartCall(item.friendId, item.friend.profile?.displayName)}
                  accessibilityLabel="Call friend"
                >
                  <Phone color={palette.primaryColor.primary} size={17} />
                </TouchableOpacity>
                <TouchableOpacity style={styles.chatBtn} onPress={() => handleStartChat(item.friendId)}>
                  <Text style={styles.chatBtnText}>Chat</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.callBtn}
                  onPress={() => handleRemoveFriend(item.friendId, item.friend.profile?.displayName)}
                  accessibilityLabel="Remove friend"
                >
                  <UserMinus color="#f87171" size={16} />
                </TouchableOpacity>
              </View>
            </View>
          )}
        />
      </View>
    </ScrollView>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: palette.bgPanel, padding: 16 },
    capacityCard: {
      backgroundColor: palette.bgHeader,
      padding: 16,
      borderRadius: 20,
      borderWidth: 0.5,
      borderColor: palette.border,
      marginBottom: 14,
    },
    capacityHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
    capacityTitle: { color: palette.textSecondary, fontSize: 11, fontWeight: 'bold' },
    capacityCount: { color: palette.primaryColor.primary, fontSize: 12, fontWeight: 'bold' },
    progressBarBg: { height: 4, backgroundColor: palette.bgPanel, borderRadius: 2, overflow: 'hidden' },
    progressBarFill: { height: '100%', backgroundColor: palette.primaryColor.primary },
    searchBar: { flexDirection: 'row', gap: 8, marginBottom: 16 },
    searchInput: {
      flex: 1,
      backgroundColor: palette.bgInput,
      borderRadius: 28,
      paddingHorizontal: 16,
      paddingVertical: 11,
      color: palette.textPrimary,
    },
    searchButton: {
      backgroundColor: palette.primaryColor.primary,
      paddingHorizontal: 18,
      justifyContent: 'center',
      borderRadius: 24,
    },
    searchButtonText: { color: '#ffffff', fontWeight: 'bold', fontSize: 13 },
    section: { marginBottom: 18 },
    sectionTitle: { color: palette.textSecondary, fontSize: 11, fontWeight: 'bold', marginBottom: 8 },
    resultItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: palette.bgHeader,
      padding: 14,
      borderRadius: 18,
      marginBottom: 8,
    },
    friendItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 10,
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
    },
    friendInfo: { flexDirection: 'row', alignItems: 'center', flex: 1 },
    avatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: '#6b7c85',
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: 12,
    },
    avatarText: { color: '#ffffff', fontWeight: 'bold' },
    friendName: { color: palette.textPrimary, fontSize: 15, fontWeight: '500' },
    friendUsername: { color: palette.textSecondary, fontSize: 12 },
    badgeText: { color: palette.primaryColor.primary, fontSize: 12, fontWeight: '600' },
    actionBtnSmall: {
      backgroundColor: palette.primaryColor.primary,
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 20,
    },
    actionBtnText: { color: '#ffffff', fontSize: 12, fontWeight: 'bold' },
    rejectBtnSmall: {
      backgroundColor: palette.bgInput,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 20,
    },
    rejectBtnText: { color: '#f87171', fontSize: 12, fontWeight: '600' },
    callBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: palette.bgHeader,
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 0.5,
      borderColor: palette.border,
    },
    chatBtn: {
      backgroundColor: palette.bgHeader,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 8,
      borderWidth: 0.5,
      borderColor: palette.border,
    },
    chatBtnText: { color: palette.primaryColor.primary, fontWeight: '600', fontSize: 13 },
  });
