import React, { useState, useEffect } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, TextInput, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { apiClient } from '../_layout';
import { Friendship, FriendRequest, MAX_FRIENDS_LIMIT } from '@messenger/shared';
import { UserPlus, UserCheck, Check, X, MessageSquare } from 'lucide-react-native';

export default function FriendsScreen() {
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [incoming, setIncoming] = useState<FriendRequest[]>([]);
  const [friendCount, setFriendCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const router = useRouter();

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
      await loadData();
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

  return (
    <View style={styles.container}>
      {/* 100-Friend Capacity Banner */}
      <View style={styles.capacityCard}>
        <View style={styles.capacityHeader}>
          <Text style={styles.capacityTitle}>Strict Friend Capacity</Text>
          <Text style={styles.capacityCount}>
            {friendCount} / {MAX_FRIENDS_LIMIT} Friends
          </Text>
        </View>
        <View style={styles.progressBarBg}>
          <View
            style={[
              styles.progressBarFill,
              { width: `${Math.min(friendCount, 100)}%` },
              friendCount >= 100 && { backgroundColor: '#f43f5e' },
            ]}
          />
        </View>
      </View>

      {/* Add Friend Search */}
      <View style={styles.searchBar}>
        <TextInput
          style={styles.searchInput}
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search by username to add friend..."
          placeholderTextColor="#64748b"
          onSubmitEditing={handleSearch}
        />
        <TouchableOpacity style={styles.searchButton} onPress={handleSearch}>
          <Text style={styles.searchButtonText}>Find</Text>
        </TouchableOpacity>
      </View>

      {/* Search Results if any */}
      {searchResults.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>SEARCH RESULTS</Text>
          {searchResults.map((u) => (
            <View key={u.id} style={styles.resultItem}>
              <Text style={styles.friendName}>{u.profile?.displayName}</Text>
              {u.relationshipStatus === 'FRIENDS' ? (
                <Text style={styles.badgeText}>Friends</Text>
              ) : (
                <TouchableOpacity
                  style={styles.actionBtnSmall}
                  onPress={() => handleAddFriend(u.id)}
                  disabled={friendCount >= 100}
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
        <Text style={styles.sectionTitle}>MY FRIENDS ({friends.length})</Text>
        <FlatList
          data={friends}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <View style={styles.friendItem}>
              <View>
                <Text style={styles.friendName}>{item.friend.profile?.displayName}</Text>
                <Text style={styles.friendUsername}>@{item.friend.profile?.username}</Text>
              </View>
              <TouchableOpacity
                style={styles.chatBtn}
                onPress={() => handleStartChat(item.friendId)}
              >
                <Text style={styles.chatBtnText}>Chat</Text>
              </TouchableOpacity>
            </View>
          )}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#020617',
    padding: 16,
  },
  capacityCard: {
    backgroundColor: '#0f172a',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1e293b',
    marginBottom: 16,
  },
  capacityHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  capacityTitle: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: 'bold',
  },
  capacityCount: {
    color: '#facc15',
    fontSize: 12,
    fontWeight: 'bold',
  },
  progressBarBg: {
    height: 6,
    backgroundColor: '#020617',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#facc15',
  },
  searchBar: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  searchInput: {
    flex: 1,
    backgroundColor: '#0f172a',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#ffffff',
    fontSize: 14,
  },
  searchButton: {
    backgroundColor: '#eab308',
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderRadius: 12,
  },
  searchButtonText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 13,
  },
  section: {
    marginBottom: 16,
  },
  sectionTitle: {
    color: '#64748b',
    fontSize: 11,
    fontWeight: 'bold',
    letterSpacing: 1,
    marginBottom: 8,
  },
  resultItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#0f172a',
  },
  friendItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#0f172a',
  },
  friendName: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  friendUsername: {
    color: '#64748b',
    fontSize: 12,
  },
  actionBtnSmall: {
    backgroundColor: '#eab308',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  actionBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  badgeText: {
    color: '#facc15',
    fontSize: 12,
    fontWeight: 'bold',
  },
  chatBtn: {
    backgroundColor: 'rgba(234, 179, 8, 0.15)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
  },
  chatBtnText: {
    color: '#fde047',
    fontSize: 12,
    fontWeight: 'bold',
  },
});

