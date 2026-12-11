import React from 'react';
import { Tabs } from 'expo-router';
import { BrandLogo } from '../../components/BrandLogo';
import { MaterialYouTabBar } from '../../components/MaterialYouTabBar';
import { useMobileTheme } from '../../lib/theme';

export default function TabLayout() {
  const { palette } = useMobileTheme();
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
