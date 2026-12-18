import { Moon, Sun } from 'lucide-react';

export type ThemeMode = 'light' | 'dark';

export function ThemeToggle({ theme, onToggle }: { theme: ThemeMode; onToggle: () => void }) {
  const nextTheme = theme === 'light' ? 'dark' : 'light';
  const Icon = theme === 'light' ? Moon : Sun;
  return <button className="theme-toggle" type="button" aria-label={`Switch to ${nextTheme} mode`} title={`Switch to ${nextTheme} mode`} onClick={onToggle}><Icon size={17} /><span>{theme === 'light' ? 'Dark mode' : 'Light mode'}</span></button>;
}
