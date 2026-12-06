import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { apiClient } from '../../lib/app-services';
import { Friendship, ThemePalette } from '@messenger/shared';
import { useMobileTheme } from '../../lib/theme';
import { showAlert } from '../../lib/alert';

export default function NewGroupScreen() {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [search, setSearch] = useState('');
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
      showAlert('Error', 'Please enter a group name');
      return;
    }
    if (selectedIds.length === 0) {
      showAlert('Error', 'Select at least one friend');
      return;
    }

    try {
      const res = await apiClient.createGroup({
        name: name.trim(),
        description: description.trim() || undefined,
        memberIds: selectedIds,
      });
      if (res.success && res.data) {
        router.replace({ pathname: '/chat/[id]', params: { id: res.data.id } });
      }
    } catch (err: any) {
      showAlert('Error', err.message);
    }
  };

  const filteredFriends = friends.filter((f) => {
    if (!search.trim()) return true;
    const label = `${f.friend.profile?.displayName || ''} ${f.friend.profile?.username || ''}`.toLowerCase();
    return label.includes(search.toLowerCase());
  });

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.input}
        value={name}
        onChangeText={setName}
        placeholder="Group subject"
        placeholderTextColor={palette.textSecondary}
      />

      <TextInput
        style={[styles.input, { marginBottom: 12 }]}
        value={description}
        onChangeText={setDescription}
        placeholder="Group description (optional)"
        placeholderTextColor={palette.textSecondary}
      />

      <TextInput
        style={[styles.input, { marginBottom: 12 }]}
        value={search}
        onChangeText={setSearch}
        placeholder="Filter friends..."
        placeholderTextColor={palette.textSecondary}
      />

      <Text style={styles.label}>SELECT MEMBERS ({selectedIds.length})</Text>

      <FlatList
        data={filteredFriends}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const isSelected = selectedIds.includes(item.friendId);
          return (
            <TouchableOpacity
              style={[styles.item, isSelected && styles.itemSelected]}
              onPress={() => toggleSelect(item.friendId)}
            >
              <Text style={styles.itemName}>{item.friend.profile?.displayName}</Text>
              <Text style={{ color: palette.textSecondary, fontSize: 12 }}>
                @{item.friend.profile?.username}
              </Text>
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
      marginBottom: 10,
      borderWidth: 0.5,
      borderColor: palette.border,
    },
    label: { color: palette.textSecondary, fontSize: 11, fontWeight: 'bold', marginBottom: 8 },
    item: {
      padding: 14,
      backgroundColor: palette.bgHeader,
      borderRadius: 10,
      marginBottom: 8,
      borderWidth: 0.5,
      borderColor: palette.border,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    itemSelected: {
      borderColor: palette.primaryColor.primary,
      backgroundColor: `${palette.primaryColor.primary}22`,
    },
    itemName: { color: palette.textPrimary, fontWeight: '500' },
    createBtn: {
      backgroundColor: palette.primaryColor.primary,
      padding: 16,
      borderRadius: 12,
      alignItems: 'center',
      marginTop: 10,
    },
    createBtnText: { color: '#ffffff', fontWeight: 'bold', fontSize: 15 },
  });
