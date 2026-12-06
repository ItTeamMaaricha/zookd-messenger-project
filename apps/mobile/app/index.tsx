import React from 'react';
import { Redirect, useRootNavigationState } from 'expo-router';
import { useAuth } from '../lib/app-context';
import { useMobileTheme } from '../lib/theme';
import { View, ActivityIndicator } from 'react-native';

export default function Index() {
  const { user, isLoading } = useAuth();
  const { palette } = useMobileTheme();
  const rootNavigationState = useRootNavigationState();

  if (isLoading || !rootNavigationState?.key) {
    return (
      <View style={{ flex: 1, backgroundColor: palette.bgPanel, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={palette.primaryColor.primary} size="large" />
      </View>
    );
  }

  if (!user) {
    return <Redirect href="/(auth)/login" />;
  }

  return <Redirect href="/(tabs)" />;
}
