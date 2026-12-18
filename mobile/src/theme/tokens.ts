export type ThemeMode = 'light' | 'dark';
export type ThemeColors = {
  ink: string;
  paper: string;
  teal: string;
  tealStrong: string;
  muted: string;
  surface: string;
  border: string;
  tealSoft: string;
  green: string;
  greenSoft: string;
  amber: string;
  amberSoft: string;
  red: string;
  redSoft: string;
  white: string;
};

export const palettes: Record<ThemeMode, ThemeColors> = {
  light: {
  ink: '#24313A',
  paper: '#F7F5F0',
  teal: '#0F4C5C',
  tealStrong: '#0F4C5C',
  muted: '#52636A',
  surface: '#FFFFFF',
  border: '#E4E0D8',
  tealSoft: '#E6F0F0',
  green: '#2F765B',
  greenSoft: '#E7F3EC',
  amber: '#9B6417',
  amberSoft: '#FBF0D8',
  red: '#AE4C45',
  redSoft: '#F9E9E6',
  white: '#FFFFFF',
  },
  dark: {
    ink: '#EDF3F3',
    paper: '#111A1E',
    teal: '#74CABC',
    tealStrong: '#176C63',
    muted: '#AAB8BA',
    surface: '#1D292D',
    border: '#3B494D',
    tealSoft: '#213C3E',
    green: '#7FD0A5',
    greenSoft: '#213C30',
    amber: '#F0C16E',
    amberSoft: '#40321A',
    red: '#F19084',
    redSoft: '#402927',
    white: '#FFFFFF',
  },
};
export const colors = palettes.light;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 40 };
export const radii = { sm: 10, md: 16, lg: 22, pill: 999 };
export const typeScale = { xs: 12, sm: 14, md: 16, lg: 18, xl: 22, title: 28, display: 34 };
export const shadows = {
  card: {
    shadowColor: '#24313A',
    shadowOpacity: 0.06,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
};
