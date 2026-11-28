/**
 * Zookd Messenger - Master Brand Configuration
 *
 * This file serves as the single source of truth for the brand identity,
 * application name, logos, and styling across the entire monorepo
 * (Web App, Mobile App, Backend, and Shared Packages).
 */

export interface BrandConfig {
  /** Canonical name of the application */
  name: string;
  /** Capitalized / display title */
  displayName: string;
  /** Short abbreviation or wordmark */
  shortName: string;
  /** App tagline */
  tagline: string;
  /** Application version */
  version: string;
  /** Company / organization */
  company: string;
  /** Brand color tokens */
  colors: {
    primary: string;
    primaryDark: string;
    primaryLight: string;
    accent: string;
    backgroundDark: string;
    backgroundLight: string;
  };
  /** SVG Path definition for the brand logo icon (Stylized Zookd Messenger Bubble) */
  logoSvg: {
    viewBox: string;
    path: string;
  };
}

export const BRAND_CONFIG: BrandConfig = {
  name: 'zookd messenger',
  displayName: 'Zookd Messenger',
  shortName: 'Zookd',
  tagline: 'Simple. Reliable. Private messaging and calls.',
  version: '1.0.0',
  company: 'Zookd',
  colors: {
    primary: '#00a884',
    primaryDark: '#008069',
    primaryLight: '#25d366',
    accent: '#53bdeb',
    backgroundDark: '#111b21',
    backgroundLight: '#ffffff',
  },
  logoSvg: {
    viewBox: '0 0 100 100',
    // Elegant chat bubble with an embossed modern 'Z' lightning/messenger strike
    path: 'M50 8C26.8 8 8 25.9 8 48c0 7.9 2.4 15.3 6.6 21.6L8 92l23.4-6.1C37.2 89.2 43.4 90 50 90c23.2 0 42-17.9 42-40S73.2 8 50 8zm-8 25h26c1.1 0 2 .9 2 2 0 .5-.2 1-.6 1.4L48 57h20c1.1 0 2 .9 2 2s-.9 2-2 2H42c-1.1 0-2-.9-2-2 0-.5.2-1 .6-1.4L62 39H42c-1.1 0-2-.9-2-2s.9-2 2-2z',
  },
};
