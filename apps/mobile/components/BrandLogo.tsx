import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Path, Defs, LinearGradient, Stop } from 'react-native-svg';
import { BRAND_CONFIG } from '@messenger/shared';
import { useMobileTheme } from '../lib/theme';

export { BRAND_CONFIG };
export const APP_NAME = BRAND_CONFIG.displayName;
export const APP_SHORT_NAME = BRAND_CONFIG.shortName;

export interface BrandLogoProps {
  variant?: 'icon' | 'text' | 'header' | 'full' | 'stacked';
  size?: number;
  showTagline?: boolean;
  color?: string;
}

/**
 * Zookd Messenger Centralized Brand & Logo Component for Mobile (React Native)
 * 
 * Edit this component (or BRAND_CONFIG in @messenger/shared)
 * to change the app name, icon SVG, or brand styling across the entire mobile application.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'header',
  size = 32,
  showTagline = false,
  color,
}) => {
  const { palette } = useMobileTheme();
  const primaryColor = color || palette.primaryColor.primary;
  const secondaryColor = color || palette.primaryColor.primaryLight;

  const IconSvg = (
    <Svg
      width={size}
      height={size}
      viewBox={BRAND_CONFIG.logoSvg.viewBox}
      fill="none"
    >
      <Defs>
        <LinearGradient id="zookdGradMobile" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor={primaryColor} />
          <Stop offset="100%" stopColor={secondaryColor} />
        </LinearGradient>
      </Defs>
      <Path
        d={BRAND_CONFIG.logoSvg.path}
        fill="url(#zookdGradMobile)"
      />
    </Svg>
  );

  if (variant === 'icon') {
    return <View style={styles.centerContainer}>{IconSvg}</View>;
  }

  if (variant === 'text') {
    return (
      <View style={styles.row}>
        <Text style={[styles.brandBold, { color: primaryColor }]}>zookd </Text>
        <Text style={[styles.brandLight, { color: palette.textPrimary }]}>messenger</Text>
      </View>
    );
  }

  if (variant === 'stacked') {
    return (
      <View style={styles.stackedContainer}>
        {IconSvg}
        <View style={styles.stackedTextContainer}>
          <View style={styles.row}>
            <Text style={[styles.brandBold, styles.largeText, { color: primaryColor }]}>zookd </Text>
            <Text style={[styles.brandLight, styles.largeText, { color: palette.textPrimary }]}>messenger</Text>
          </View>
          {showTagline && (
            <Text style={[styles.tagline, { color: palette.textSecondary }]}>{BRAND_CONFIG.tagline}</Text>
          )}
        </View>
      </View>
    );
  }

  // Header / Full lockup
  return (
    <View style={styles.headerContainer}>
      {IconSvg}
      <View style={styles.headerTextWrap}>
        <Text style={styles.headerTitle}>
          <Text style={[styles.brandBold, { color: primaryColor }]}>zookd </Text>
          <Text style={[styles.brandLight, { color: palette.textPrimary }]}>messenger</Text>
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  centerContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTextWrap: {
    marginLeft: 6,
  },
  headerTitle: {
    fontSize: 20,
    letterSpacing: -0.3,
  },
  brandBold: {
    fontWeight: '800',
    color: '#00a884',
  },
  brandLight: {
    fontWeight: '400',
    color: '#e9edef',
  },
  stackedContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stackedTextContainer: {
    alignItems: 'center',
    marginTop: 12,
  },
  largeText: {
    fontSize: 26,
  },
  tagline: {
    fontSize: 13,
    color: '#8696a0',
    marginTop: 4,
    textAlign: 'center',
  },
});
