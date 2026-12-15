import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { ThemePalette } from '@messenger/shared';

function usePulseOpacity() {
  const anim = useRef(new Animated.Value(0.42)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, {
          toValue: 0.92,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(anim, {
          toValue: 0.42,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [anim]);

  return anim;
}

export const AnimatedLoadingDots: React.FC<{
  color: string;
  size?: number;
  label?: string;
  labelColor?: string;
}> = ({ color, size = 7, label, labelColor }) => {
  const dot1 = useRef(new Animated.Value(0)).current;
  const dot2 = useRef(new Animated.Value(0)).current;
  const dot3 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const makeWave = (val: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, {
            toValue: -5,
            duration: 280,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(val, {
            toValue: 0,
            duration: 280,
            easing: Easing.in(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.delay(360),
        ])
      );

    const a1 = makeWave(dot1, 0);
    const a2 = makeWave(dot2, 130);
    const a3 = makeWave(dot3, 260);
    a1.start();
    a2.start();
    a3.start();
    return () => {
      a1.stop();
      a2.stop();
      a3.stop();
    };
  }, [dot1, dot2, dot3]);

  return (
    <View style={styles.dotsWrap}>
      <View style={styles.dotsRow}>
        {[dot1, dot2, dot3].map((anim, idx) => (
          <Animated.View
            key={idx}
            style={{
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: color,
              transform: [{ translateY: anim }],
            }}
          />
        ))}
      </View>
      {label ? (
        <Text style={[styles.dotsLabel, { color: labelColor || color }]}>{label}</Text>
      ) : null}
    </View>
  );
};

export const ChatListSkeleton: React.FC<{ palette: ThemePalette; count?: number }> = ({
  palette,
  count = 6,
}) => {
  const opacity = usePulseOpacity();
  const blockBg = palette.bgInput;

  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 10, gap: 10 }}>
      <View style={{ paddingVertical: 6, alignItems: 'center' }}>
        <AnimatedLoadingDots
          color={palette.primaryColor.primary}
          label="Syncing conversations..."
          labelColor={palette.textSecondary}
        />
      </View>
      {Array.from({ length: count }).map((_, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.chatRow,
            {
              opacity,
              backgroundColor: palette.bgHeader,
              borderColor: palette.border,
            },
          ]}
        >
          <View style={[styles.avatar, { backgroundColor: blockBg }]} />
          <View style={{ flex: 1, gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
              <View style={[styles.bar, { width: idx % 2 === 0 ? '48%' : '58%', height: 13, backgroundColor: blockBg }]} />
              <View style={[styles.bar, { width: 42, height: 10, backgroundColor: blockBg }]} />
            </View>
            <View style={[styles.bar, { width: idx % 2 === 0 ? '76%' : '62%', height: 11, backgroundColor: blockBg }]} />
          </View>
        </Animated.View>
      ))}
    </View>
  );
};

export const ContactListSkeleton: React.FC<{
  palette: ThemePalette;
  count?: number;
  label?: string;
}> = ({ palette, count = 5, label = 'Loading...' }) => {
  const opacity = usePulseOpacity();
  const blockBg = palette.bgInput;

  return (
    <View style={{ paddingVertical: 8, gap: 10 }}>
      <View style={{ paddingVertical: 6, alignItems: 'center' }}>
        <AnimatedLoadingDots
          color={palette.primaryColor.primary}
          label={label}
          labelColor={palette.textSecondary}
        />
      </View>
      {Array.from({ length: count }).map((_, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.contactRow,
            {
              opacity,
              backgroundColor: palette.bgHeader,
              borderColor: palette.border,
            },
          ]}
        >
          <View style={[styles.avatarSm, { backgroundColor: blockBg }]} />
          <View style={{ flex: 1, gap: 7 }}>
            <View style={[styles.bar, { width: idx % 2 === 0 ? '44%' : '54%', height: 13, backgroundColor: blockBg }]} />
            <View style={[styles.bar, { width: '34%', height: 10, backgroundColor: blockBg }]} />
          </View>
          <View style={[styles.pillBtn, { backgroundColor: blockBg }]} />
        </Animated.View>
      ))}
    </View>
  );
};

export const ChatMessagesSkeleton: React.FC<{ palette: ThemePalette }> = ({ palette }) => {
  const opacity = usePulseOpacity();
  const items = [
    { me: false, w: '62%' as const },
    { me: true, w: '48%' as const },
    { me: false, w: '74%' as const },
    { me: true, w: '56%' as const },
    { me: false, w: '44%' as const },
    { me: true, w: '66%' as const },
  ];

  return (
    <View style={{ flex: 1, justifyContent: 'flex-end', padding: 16, gap: 12 }}>
      <View style={{ alignItems: 'center', marginBottom: 14 }}>
        <AnimatedLoadingDots
          color={palette.primaryColor.primary}
          label="Decrypting chat..."
          labelColor={palette.textSecondary}
        />
      </View>
      {items.map((item, idx) => (
        <Animated.View
          key={idx}
          style={{
            opacity,
            alignSelf: item.me ? 'flex-end' : 'flex-start',
            width: item.w,
            borderRadius: 18,
            paddingHorizontal: 14,
            paddingVertical: 12,
            backgroundColor: item.me ? `${palette.primaryColor.primary}22` : palette.bgHeader,
            borderWidth: 0.5,
            borderColor: palette.border,
            gap: 7,
          }}
        >
          <View
            style={[
              styles.bar,
              {
                width: '88%',
                height: 11,
                backgroundColor: item.me ? `${palette.primaryColor.primary}38` : palette.bgInput,
              },
            ]}
          />
          <View
            style={[
              styles.bar,
              {
                width: '45%',
                height: 9,
                alignSelf: 'flex-end',
                backgroundColor: item.me ? `${palette.primaryColor.primary}28` : palette.bgInput,
              },
            ]}
          />
        </Animated.View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  dotsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 16,
  },
  dotsLabel: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 18,
    borderWidth: 0.5,
    gap: 12,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 13,
    borderRadius: 18,
    borderWidth: 0.5,
    gap: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  avatarSm: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  bar: {
    borderRadius: 999,
  },
  pillBtn: {
    width: 64,
    height: 30,
    borderRadius: 999,
  },
});
