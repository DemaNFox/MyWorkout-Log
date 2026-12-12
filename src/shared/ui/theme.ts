import { createContext, useContext } from 'react';

export type ThemeMode = 'light' | 'dark';
export type ThemeAccent = 'green' | 'blue' | 'violet' | 'amber';

export const lightColors = {
  background: '#f5f7f4',
  surface: '#ffffff',
  text: '#162520',
  muted: '#687770',
  border: '#e2e9e4',
  primary: '#176c58',
  primaryText: '#ffffff',
  secondarySurface: '#e5f2eb',
  secondaryText: '#176c58',
  secondaryBorder: '#d7e8dc',
  badgeNeutralBackground: '#e8eeec',
  badgeNeutralText: '#263238',
  badgeSuccessBackground: '#dff5e8',
  badgeSuccessText: '#12633a',
  badgeDangerBackground: '#fde4df',
  badgeDangerText: '#9f2418',
  success: '#16834a',
  danger: '#b42318',
  warning: '#b7791f',
  chartWeight: '#176c58',
  chartReps: '#b4793d',
};

export const darkColors = {
  background: '#101a18',
  surface: '#1b2825',
  text: '#f1f6f2',
  muted: '#a7b8af',
  border: '#31423b',
  primary: '#6dd8af',
  primaryText: '#10271d',
  secondarySurface: '#233e32',
  secondaryText: '#9fe8c2',
  secondaryBorder: '#365948',
  badgeNeutralBackground: '#273b33',
  badgeNeutralText: '#d8eee0',
  badgeSuccessBackground: '#163927',
  badgeSuccessText: '#8ee6ad',
  badgeDangerBackground: '#44231f',
  badgeDangerText: '#ffb4a8',
  success: '#5fd18b',
  danger: '#ff8a7a',
  warning: '#f0c36a',
  chartWeight: '#6dd8af',
  chartReps: '#efbd80',
};

export const colors = lightColors;

export type ThemeColors = typeof lightColors;

const accentColors: Record<Exclude<ThemeAccent, 'green'>, { light: Partial<ThemeColors>; dark: Partial<ThemeColors> }> = {
  blue: {
    light: { background: '#f4f7fb', border: '#dce6f2', primary: '#215da8', secondarySurface: '#e5effb', secondaryText: '#215da8', secondaryBorder: '#ccdff4', chartWeight: '#215da8' },
    dark: { background: '#101923', surface: '#1a2a3a', border: '#34495e', primary: '#83baff', primaryText: '#10243d', secondarySurface: '#223d5a', secondaryText: '#b3d5ff', secondaryBorder: '#3b5d7c', chartWeight: '#83baff' },
  },
  violet: {
    light: { background: '#f8f6fb', border: '#e8e0f0', primary: '#7146a3', secondarySurface: '#f0e9f8', secondaryText: '#7146a3', secondaryBorder: '#dfcdeb', chartWeight: '#7146a3' },
    dark: { background: '#1b1622', surface: '#2b2335', border: '#4a3c58', primary: '#cca7f2', primaryText: '#281838', secondarySurface: '#3e2d50', secondaryText: '#e0c7fa', secondaryBorder: '#644b7b', chartWeight: '#cca7f2' },
  },
  amber: {
    light: { background: '#faf8f2', border: '#eee3cc', primary: '#946012', secondarySurface: '#fbf0d8', secondaryText: '#80500b', secondaryBorder: '#ecd9ab', chartWeight: '#946012' },
    dark: { background: '#201b13', surface: '#30281c', border: '#51422d', primary: '#f4c774', primaryText: '#30210b', secondarySurface: '#4a3820', secondaryText: '#ffe1a5', secondaryBorder: '#735633', chartWeight: '#f4c774' },
  },
};

export const getThemeColors = (mode: ThemeMode, accent: ThemeAccent): ThemeColors => {
  const base = mode === 'dark' ? darkColors : lightColors;
  return accent === 'green' ? base : { ...base, ...accentColors[accent][mode] };
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
};

export interface ThemeContextValue {
  mode: ThemeMode;
  accent: ThemeAccent;
  colors: ThemeColors;
  setAppearance: (mode: ThemeMode, accent: ThemeAccent) => Promise<void>;
}

export const ThemeContext = createContext<ThemeContextValue>({
  mode: 'light',
  accent: 'green',
  colors: lightColors,
  setAppearance: async () => undefined,
});

export const useThemeColors = (): ThemeColors => useContext(ThemeContext).colors;

export const useThemeMode = (): ThemeContextValue => useContext(ThemeContext);
