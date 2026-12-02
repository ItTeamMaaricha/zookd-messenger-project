import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { apiClient } from '../_layout';
import { Friendship, ThemePalette } from '@messenger/shared';
import { useMobileTheme } from '../../lib/theme';

export default function NewGroupScreen() {
  const [name, setName] = useState('');
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const router = useRouter();
  const { palette } = useMobileTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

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
        placeholder="Group subject"
        placeholderTextColor={palette.textSecondary}
      />

      <Text style={styles.label}>SELECT MEMBERS ({selectedIds.length})</Text>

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

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: palette.bgPanel, padding: 16 },
    input: {
      backgroundColor: palette.bgHeader,
      borderRadius: 12,
      padding: 14,
      color: palette.textPrimary,
      marginBottom: 16,
      borderWidth: 0.5,
      borderColor: palette.border,
    },
    label: { color: palette.textSecondary, fontSize: 11, fontWeight: 'bold', marginBottom: 8 },
    item: {
      padding: 14,
      backgroundColor: palette.bgHeader,
      borderRadius: 10,
      marginBottom: 6,
      borderWidth: 0.5,
      borderColor: palette.border,
    },
    itemSelected: {
      backgroundColor: `${palette.primaryColor.primary}33`,
      borderColor: palette.primaryColor.primary,
    },
    itemName: { color: palette.textPrimary, fontSize: 14, fontWeight: '500' },
    createBtn: {
      backgroundColor: palette.primaryColor.primary,
      paddingVertical: 14,
      borderRadius: 24,
      alignItems: 'center',
      marginTop: 12,
    },
    createBtnText: { color: '#ffffff', fontWeight: 'bold' },
  });
