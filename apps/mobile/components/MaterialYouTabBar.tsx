import React, { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Archive, MessageSquare, Phone, Settings, Users, type LucideIcon } from 'lucide-react-native';
import { useMobileTheme } from '../lib/theme';

interface TabBarProps {
  state: {
    index: number;
    routes: Array<{ key: string; name: string; params?: any }>;
  };
  descriptors: Record<string, { options: any }>;
  navigation: {
    emit: (event: any) => any;
    navigate: (name: string, params?: any) => void;
  };
}

const TAB_ICONS: Record<string, LucideIcon> = {
  index: MessageSquare,
  friends: Users,
  calls: Phone,
  archived: Archive,
  settings: Settings,
};

function MaterialYouTabItem({
  routeName,
  label,
  isFocused,
  onPress,
  onLongPress,
}: {
  routeName: string;
  label: string;
  isFocused: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { palette } = useMobileTheme();
  const pillScale = useRef(new Animated.Value(isFocused ? 1 : 0.6)).current;
  const pillOpacity = useRef(new Animated.Value(isFocused ? 1 : 0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(pillScale, {
        toValue: isFocused ? 1 : 0.6,
        friction: 7,
        tension: 120,
        useNativeDriver: true,
      }),
      Animated.timing(pillOpacity, {
        toValue: isFocused ? 1 : 0,
        duration: 160,
        useNativeDriver: true,
      }),
    ]).start();
  }, [isFocused, pillScale, pillOpacity]);

  const Icon = TAB_ICONS[routeName] || MessageSquare;
  const pillBg = palette.isDark
    ? `rgba(${palette.primaryColor.primaryRgb}, 0.24)`
    : `rgba(${palette.primaryColor.primaryRgb}, 0.16)`;
  const activeIconColor = palette.isDark
    ? palette.primaryColor.primaryLight
    : palette.primaryColor.primaryDark;
  const iconColor = isFocused ? activeIconColor : palette.textSecondary;

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={isFocused ? { selected: true } : {}}
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      android_ripple={{
        color: `rgba(${palette.primaryColor.primaryRgb}, 0.15)`,
        borderless: true,
        radius: 38,
      }}
      style={({ pressed }) => [
        styles.tabItem,
        pressed && Platform.OS !== 'android' && { opacity: 0.78 },
      ]}
    >
      <View style={styles.pillWrapper}>
        <Animated.View
          style={[
            styles.activePill,
            {
              backgroundColor: pillBg,
              opacity: pillOpacity,
              transform: [{ scaleX: pillScale }],
            },
          ]}
        />
        <Icon color={iconColor} size={21} strokeWidth={isFocused ? 2.4 : 1.85} />
      </View>

      <Text
        numberOfLines={1}
        style={[
          styles.label,
          {
            color: isFocused ? palette.textPrimary : palette.textSecondary,
            fontWeight: isFocused ? '700' : '500',
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function MaterialYouTabBar({ state, descriptors, navigation }: TabBarProps) {
  const { palette } = useMobileTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 8);

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: palette.bgHeader,
          borderTopColor: palette.border,
          paddingBottom: bottomPad,
        },
      ]}
    >
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key];
        const label =
          typeof options.tabBarLabel === 'string'
            ? options.tabBarLabel
            : options.title || route.name;

        const isFocused = state.index === index;

        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!isFocused && !event.defaultPrevented) {
            navigation.navigate(route.name, route.params);
          }
        };

        const onLongPress = () => {
          navigation.emit({
            type: 'tabLongPress',
            target: route.key,
          });
        };

        return (
          <MaterialYouTabItem
            key={route.key}
            routeName={route.name}
            label={label}
            isFocused={isFocused}
            onPress={onPress}
            onLongPress={onLongPress}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    paddingHorizontal: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 2,
  },
  pillWrapper: {
    width: 64,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  activePill: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 16,
  },
  label: {
    fontSize: 12,
    letterSpacing: 0.2,
  },
});
