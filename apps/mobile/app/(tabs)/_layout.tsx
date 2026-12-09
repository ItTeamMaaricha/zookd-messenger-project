import React from 'react';
import { Tabs } from 'expo-router';
import { MessageSquare, Users, Archive, Settings } from 'lucide-react-native';
import { BrandLogo } from '../../components/BrandLogo';
import { useMobileTheme } from '../../lib/theme';

export default function TabLayout() {
  const { palette } = useMobileTheme();
  return (
    <Tabs
      screenOptions={{
        tabBarStyle: {
          backgroundColor: palette.bgHeader,
          borderTopColor: palette.border,
          borderTopWidth: 1,
          elevation: 0,
          height: 62,
          paddingBottom: 8,
          paddingTop: 8,
        },
        tabBarActiveTintColor: palette.primaryColor.primary,
        tabBarInactiveTintColor: palette.textSecondary,
        headerStyle: {
          backgroundColor: palette.bgHeader,
          borderBottomColor: palette.border,
          borderBottomWidth: 1,
        },
        headerShadowVisible: false,
        headerTintColor: palette.textPrimary,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Chats',
          headerTitle: () => <BrandLogo variant="header" size={26} />,
          tabBarIcon: ({ color, size }) => <MessageSquare color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="friends"
        options={{
          title: 'Friends',
          headerTitle: 'Friends',
          tabBarIcon: ({ color, size }) => <Users color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="archived"
        options={{
          title: 'Archived',
          headerTitle: 'Archived Chats',
          tabBarIcon: ({ color, size }) => <Archive color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          headerTitle: 'Settings',
          tabBarIcon: ({ color, size }) => <Settings color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}
