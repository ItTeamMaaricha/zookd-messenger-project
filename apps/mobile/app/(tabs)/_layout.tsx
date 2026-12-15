import React from 'react';
import { Tabs, useRouter } from 'expo-router';
import { TouchableOpacity, View, Text } from 'react-native';
import { Bell } from 'lucide-react-native';
import { BrandLogo } from '../../components/BrandLogo';
import { MaterialYouTabBar } from '../../components/MaterialYouTabBar';
import { useMobileTheme } from '../../lib/theme';
import { useMobileNotifications } from '../../lib/notification-context';

export default function TabLayout() {
  const { palette } = useMobileTheme();
  const router = useRouter();
  const { unreadCount } = useMobileNotifications();

  const renderBellButton = () => (
    <TouchableOpacity
      onPress={() => router.push('/notifications' as any)}
      style={{ marginRight: 14, padding: 6, position: 'relative' }}
      accessibilityLabel="Notifications"
    >
      <Bell color={palette.textPrimary} size={21} />
      {unreadCount > 0 && (
        <View
          style={{
            position: 'absolute',
            top: 2,
            right: 2,
            minWidth: 17,
            height: 17,
            borderRadius: 9,
            backgroundColor: palette.primaryColor.primary,
            justifyContent: 'center',
            alignItems: 'center',
            paddingHorizontal: 4,
          }}
        >
          <Text style={{ color: '#ffffff', fontSize: 10, fontWeight: '700' }}>
            {unreadCount > 99 ? '99+' : unreadCount}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );

  return (
    <Tabs
      tabBar={(props) => <MaterialYouTabBar {...props} />}
      screenOptions={{
        headerStyle: {
          backgroundColor: palette.bgHeader,
          borderBottomColor: palette.border,
          borderBottomWidth: 1,
        },
        headerShadowVisible: false,
        headerTintColor: palette.textPrimary,
        headerRight: renderBellButton,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Chats',
          headerTitle: () => <BrandLogo variant="header" size={26} />,
        }}
      />
      <Tabs.Screen
        name="friends"
        options={{
          title: 'Friends',
          headerTitle: 'Friends',
        }}
      />
      <Tabs.Screen
        name="calls"
        options={{
          title: 'Calls',
          headerTitle: 'Call History',
        }}
      />
      <Tabs.Screen
        name="archived"
        options={{
          title: 'Archived',
          headerTitle: 'Archived Chats',
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          headerTitle: 'Settings',
        }}
      />
    </Tabs>
  );
}
