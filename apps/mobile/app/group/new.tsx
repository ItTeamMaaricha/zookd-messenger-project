import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { apiClient } from '../_layout';
import { Friendship } from '@messenger/shared';

export default function NewGroupScreen() {
  const [name, setName] = useState('');
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const router = useRouter();

  useEffect(() => {
    apiClient.getFriends().then((res) => {
      if (res.success && res.data) {
        setFriends(res.data.friends);
      }
    });
  }, []);

  const toggleSelect = (id: string) => {
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((i) => i !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  const handleCreate = async () => {
    if (!name.trim()) {
      Alert.alert('Error', 'Please enter a group name');
      return;
    }
    if (selectedIds.length === 0) {
      Alert.alert('Error', 'Select at least one friend');
      return;
    }

    try {
      const res = await apiClient.createGroup({
        name: name.trim(),
        memberIds: selectedIds,
      });
      if (res.success && res.data) {
        router.replace({ pathname: '/chat/[id]', params: { id: res.data.id } });
      }
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
  };

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.input}
        value={name}
        onChangeText={setName}
        placeholder="Group Name"
        placeholderTextColor="#64748b"
      />

      <Text style={styles.label}>SELECT FRIENDS ({selectedIds.length})</Text>

      <FlatList
        data={friends}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const isSelected = selectedIds.includes(item.friendId);
          return (
            <TouchableOpacity
              style={[styles.item, isSelected && styles.itemSelected]}
              onPress={() => toggleSelect(item.friendId)}
            >
              <Text style={styles.itemName}>{item.friend.profile?.displayName}</Text>
            </TouchableOpacity>
          );
        }}
      />

      <TouchableOpacity style={styles.createBtn} onPress={handleCreate}>
        <Text style={styles.createBtnText}>Create Group</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617', padding: 16 },
  input: {
    backgroundColor: '#0f172a',
    borderRadius: 12,
    padding: 14,
    color: '#ffffff',
    marginBottom: 16,
  },
  label: { color: '#64748b', fontSize: 11, fontWeight: 'bold', marginBottom: 8 },
  item: {
    padding: 14,
    backgroundColor: '#0f172a',
    borderRadius: 10,
    marginBottom: 6,
  },
  itemSelected: {
    backgroundColor: '#854d0e',
  },
  itemName: { color: '#ffffff', fontSize: 14 },
  createBtn: {
    backgroundColor: '#eab308',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  createBtnText: { color: '#ffffff', fontWeight: 'bold' },
});

