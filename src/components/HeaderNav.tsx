import React from 'react';
import { Bell, CalendarDays, CheckCircle2, Layers, PieChart, Moon, Sun, WifiOff } from 'lucide-react';
import { Language, NavTab, ThemeMode } from '../types';
import { TEXT, toLocalizedDigits } from '../i18n/translations';
import { useGemini } from '../context/GeminiContext';

interface HeaderNavProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  language: Language;
  onToggleLanguage: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  reminderCount: number;
}

export const HeaderNav: React.FC<HeaderNavProps> = ({
  activeTab,
  onTabChange,
  language,
  onToggleLanguage,
  theme,
  onToggleTheme,
  reminderCount,
}) => {
  const t = TEXT[language];
  const { geminiApiKey, geminiConfig, isOnline } = useGemini();
  const hasApiKey = Boolean(geminiApiKey.trim());
  const activeModel =
    geminiConfig.activeModelId || geminiConfig.cachedModels[0]?.id || '';

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { id: 'today', label: t.nav.today, icon: <CheckCircle2 className="w-5 h-5" /> },
    { id: 'syllabus', label: t.nav.syllabus, icon: <Layers className="w-5 h-5" /> },
    { id: 'calendar', label: t.nav.calendar, icon: <CalendarDays className="w-5 h-5" /> },
    {
      id: 'reminders',
      label: t.nav.reminders,
      icon: <Bell className="w-5 h-5" />,
      badge: reminderCount,
    },
    { id: 'progress', label: t.nav.progress, icon: <PieChart className="w-5 h-5" /> },
  ];

  return (
    <>
      {/* Desktop & Mobile Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-4 md:gap-8">
          {/* Zone 1: Single-line brand title */}
          <button
            type="button"
            onClick={() => onTabChange('today')}
            className="text-left text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-md"
          >
            {language === 'bn' ? t.appShort : t.appName}
          </button>

          {/* Zone 2: Desktop Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6"
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={`relative py-2 px-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-md ${
                    isActive
                      ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>{item.label}</span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-200 text-[10px] font-bold tabular-nums">
                      {toLocalizedDigits(item.badge > 99 ? '99+' : item.badge, language)}
                    </span>
                  )}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-indigo-600 dark:bg-indigo-400"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Status indicator + Language & Theme controls */}
          <div className="flex items-center gap-2 shrink-0">
            {(!isOnline || (isOnline && hasApiKey)) && (
              <span
                className={`hidden lg:inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap border ${
                  !isOnline
                    ? 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                    : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                }`}
              >
                {!isOnline
                  ? t.ai.statusOffline
                  : `${t.ai.statusOnlineGemini}${activeModel ? ` (${activeModel})` : ''}`}
              </span>
            )}
            <button
              type="button"
              onClick={onToggleLanguage}
              aria-label="Toggle language"
              className="min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              {language === 'bn' ? 'EN' : 'বাংলা'}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Non-intrusive Offline Notice */}
      {!isOnline && (
        <div
          role="status"
          className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800/70 px-4 py-2 text-xs text-amber-900 dark:text-amber-200"
        >
          <div className="max-w-6xl mx-auto flex items-center justify-center gap-2">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>{t.offlineBanner}</span>
          </div>
        </div>
      )}

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 ${
                  isActive
                    ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <span className="relative inline-flex">
                  {item.icon}
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 inline-flex items-center justify-center min-w-[16px] h-[16px] px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold tabular-nums leading-none">
                      {toLocalizedDigits(item.badge > 99 ? '99+' : item.badge, language)}
                    </span>
                  )}
                </span>
                <span className="text-[10px] sm:text-[11px] leading-none whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
