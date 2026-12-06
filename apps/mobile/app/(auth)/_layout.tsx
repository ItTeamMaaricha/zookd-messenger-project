import React from 'react';
import { Stack } from 'expo-router';
import { useMobileTheme } from '../../lib/theme';

export default function AuthLayout() {
  const { palette } = useMobileTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: palette.bgPanel },
      }}
    />
  );
}
