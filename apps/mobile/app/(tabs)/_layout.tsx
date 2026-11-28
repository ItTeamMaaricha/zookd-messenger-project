import React from 'react';
import { Tabs } from 'expo-router';
import { MessageSquare, Users, Archive, Settings } from 'lucide-react-native';
import { BrandLogo } from '../../components/BrandLogo';

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarStyle: {
          backgroundColor: '#1f2c34',
          borderTopColor: '#222e35',
          height: 60,
          paddingBottom: 8,
          paddingTop: 8,
        },
        tabBarActiveTintColor: '#00a884',
        tabBarInactiveTintColor: '#8696a0',
        headerStyle: { backgroundColor: '#1f2c34' },
        headerTintColor: '#e9edef',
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
