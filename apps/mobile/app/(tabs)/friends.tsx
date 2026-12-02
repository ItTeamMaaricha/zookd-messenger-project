import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, TextInput, Alert } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { apiClient } from '../_layout';
import { Friendship, FriendRequest, MAX_FRIENDS_LIMIT, ThemePalette } from '@messenger/shared';
import { Phone } from 'lucide-react-native';
import { useMobileTheme } from '../../lib/theme';

export default function FriendsScreen() {
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [incoming, setIncoming] = useState<FriendRequest[]>([]);
  const [friendCount, setFriendCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const router = useRouter();
  const { palette } = useMobileTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const loadData = async () => {
    try {
      const [friendsRes, requestsRes] = await Promise.all([
        apiClient.getFriends(),
        apiClient.getIncomingFriendRequests(),
      ]);
      if (friendsRes.success && friendsRes.data) {
        setFriends(friendsRes.data.friends);
        setFriendCount(friendsRes.data.count);
      }
      if (requestsRes.success && requestsRes.data) {
        setIncoming(requestsRes.data);
      }
    } catch {}
  };

  useEffect(() => {
    loadData();
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      loadData();
    }, [])
  );

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    try {
      const res = await apiClient.searchUsers(searchQuery.trim());
      if (res.success && res.data) {
        setSearchResults(res.data);
      }
    } catch (err: any) {
      Alert.alert('Search Error', err.message);
    }
  };

  const handleAddFriend = async (recipientId: string) => {
    try {
      await apiClient.sendFriendRequest(recipientId);
      Alert.alert('Success', 'Friend request dispatched!');
      handleSearch();
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
  };

  const handleAcceptRequest = async (requestId: string) => {
    try {
      await apiClient.acceptFriendRequest(requestId);
      loadData();
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
  };

  const handleStartChat = async (friendId: string) => {
    try {
      const res = await apiClient.createPrivateConversation(friendId);
      if (res.success && res.data) {
        router.push({ pathname: '/chat/[id]', params: { id: res.data.id } });
      }
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
  };

  const handleStartCall = async (friendId: string, friendName?: string) => {
    try {
      const res = await apiClient.createPrivateConversation(friendId);
      if (res.success && res.data) {
        const convId = res.data.id;
        try {
          await apiClient.initiateCall(friendId, convId);
        } catch {}
        router.push({
          pathname: '/call/[id]',
          params: {
            id: convId,
            recipientId: friendId,
            name: friendName || 'Friend',
          },
        });
      }
    } catch (err: any) {
      Alert.alert('Call Error', err.message || 'Failed to start call');
    }
  };

  return (
    <View style={styles.container}>
      {/* 100 Friends Limit Card */}
      <View style={styles.capacityCard}>
        <View style={styles.capacityHeader}>
          <Text style={styles.capacityTitle}>CONTACTS CAPACITY</Text>
          <Text style={styles.capacityCount}>{friendCount} / {MAX_FRIENDS_LIMIT}</Text>
        </View>
        <View style={styles.progressBarBg}>
          <View
            style={[
              styles.progressBarFill,
              { width: `${Math.min((friendCount / MAX_FRIENDS_LIMIT) * 100, 100)}%` },
              friendCount >= 100 && { backgroundColor: '#ef4444' },
            ]}
          />
        </View>
      </View>

      {/* Search & Add Friend */}
      <View style={styles.searchBar}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search by username or name..."
          placeholderTextColor={palette.textSecondary}
          value={searchQuery}
          onChangeText={setSearchQuery}
          onSubmitEditing={handleSearch}
        />
        <TouchableOpacity style={styles.searchButton} onPress={handleSearch}>
          <Text style={styles.searchButtonText}>Search</Text>
        </TouchableOpacity>
      </View>

      {/* Search Results */}
      {searchResults.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>SEARCH RESULTS</Text>
          {searchResults.map((u) => (
            <View key={u.id} style={styles.resultItem}>
              <View>
                <Text style={styles.friendName}>{u.profile?.displayName}</Text>
                <Text style={styles.friendUsername}>@{u.profile?.username}</Text>
              </View>
              {u.relationshipStatus === 'FRIENDS' ? (
                <Text style={styles.badgeText}>Friends</Text>
              ) : (
                <TouchableOpacity
                  style={styles.actionBtnSmall}
                  onPress={() => handleAddFriend(u.id)}
                >
                  <Text style={styles.actionBtnText}>Add</Text>
                </TouchableOpacity>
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
              <Text style={styles.friendName}>{r.sender?.profile?.displayName}</Text>
              <TouchableOpacity
                style={styles.actionBtnSmall}
                onPress={() => handleAcceptRequest(r.id)}
              >
                <Text style={styles.actionBtnText}>Accept</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      {/* Friends List */}
      <View style={[styles.section, { flex: 1 }]}>
        <Text style={styles.sectionTitle}>MY CONTACTS ({friends.length})</Text>
        <FlatList
          data={friends}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <View style={styles.friendItem}>
              <View style={styles.friendInfo}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {item.friend.profile?.displayName?.[0]?.toUpperCase() || 'U'}
                  </Text>
                </View>
                <View>
                  <Text style={styles.friendName}>{item.friend.profile?.displayName}</Text>
                  <Text style={styles.friendUsername}>@{item.friend.profile?.username}</Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <TouchableOpacity
                  style={styles.callBtn}
                  onPress={() => handleStartCall(item.friendId, item.friend.profile?.displayName)}
                  accessibilityLabel="Call friend"
                >
                  <Phone color={palette.primaryColor.primary} size={18} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.chatBtn}
                  onPress={() => handleStartChat(item.friendId)}
                >
                  <Text style={styles.chatBtnText}>Chat</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        />
      </View>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: palette.bgPanel,
      padding: 16,
    },
    capacityCard: {
      backgroundColor: palette.bgHeader,
      padding: 14,
      borderRadius: 12,
      borderWidth: 0.5,
      borderColor: palette.border,
      marginBottom: 14,
    },
    capacityHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 6,
    },
    capacityTitle: {
      color: palette.textSecondary,
      fontSize: 11,
      fontWeight: 'bold',
    },
    capacityCount: {
      color: palette.primaryColor.primary,
      fontSize: 12,
      fontWeight: 'bold',
    },
    progressBarBg: {
      height: 4,
      backgroundColor: palette.bgPanel,
      borderRadius: 2,
      overflow: 'hidden',
    },
    progressBarFill: {
      height: '100%',
      backgroundColor: palette.primaryColor.primary,
    },
    searchBar: {
      flexDirection: 'row',
      gap: 8,
      marginBottom: 14,
    },
    searchInput: {
      flex: 1,
      backgroundColor: palette.bgHeader,
      borderRadius: 20,
      paddingHorizontal: 16,
      paddingVertical: 8,
      color: palette.textPrimary,
      fontSize: 14,
      borderWidth: 0.5,
      borderColor: palette.border,
    },
    searchButton: {
      backgroundColor: palette.primaryColor.primary,
      paddingHorizontal: 16,
      justifyContent: 'center',
      borderRadius: 20,
    },
    searchButtonText: {
      color: '#ffffff',
      fontWeight: '600',
      fontSize: 13,
    },
    section: {
      marginBottom: 14,
    },
    sectionTitle: {
      color: palette.textSecondary,
      fontSize: 11,
      fontWeight: 'bold',
      letterSpacing: 0.5,
      marginBottom: 6,
    },
    resultItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 10,
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
    },
    friendItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 10,
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
    },
    friendInfo: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    avatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: '#6b7c85',
      justifyContent: 'center',
      alignItems: 'center',
    },
    avatarText: {
      color: '#ffffff',
      fontSize: 16,
      fontWeight: 'bold',
    },
    friendName: {
      color: palette.textPrimary,
      fontSize: 15,
      fontWeight: '500',
    },
    friendUsername: {
      color: palette.textSecondary,
      fontSize: 12,
    },
    actionBtnSmall: {
      backgroundColor: palette.primaryColor.primary,
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: 16,
    },
    actionBtnText: {
      color: '#ffffff',
      fontSize: 12,
      fontWeight: '600',
    },
    badgeText: {
      color: palette.primaryColor.primary,
      fontSize: 12,
      fontWeight: '600',
    },
    callBtn: {
      padding: 8,
    },
    chatBtn: {
      backgroundColor: `${palette.primaryColor.primary}26`,
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: 16,
    },
    chatBtnText: {
      color: palette.primaryColor.primary,
      fontSize: 12,
      fontWeight: '600',
    },
  });
