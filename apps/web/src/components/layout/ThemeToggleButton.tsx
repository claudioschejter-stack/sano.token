'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../providers/ThemeProvider';

type ThemeToggleButtonProps = {
  className?: string;
  variant?: 'sidebar' | 'compact' | 'settings';
};

export function ThemeToggleButton({ className = '', variant = 'sidebar' }: ThemeToggleButtonProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const Icon = isDark ? Sun : Moon;
  const label = isDark ? 'Modo claro' : 'Modo oscuro';

  if (variant === 'compact') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        className={`flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 ${className}`}
        aria-label={label}
        title={label}
      >
        <Icon size={18} />
      </button>
    );
  }

  if (variant === 'settings') {
    return (
      <section className={`rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-terminal-border dark:bg-terminal-card ${className}`}>
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-terminal-bg dark:text-terminal-primary">
            <Icon size={24} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-slate-900 dark:text-terminal-text">Apariencia</h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-terminal-muted">
              Elegí entre modo claro y modo oscuro para la plataforma.
            </p>
            <button
              type="button"
              role="switch"
              aria-checked={isDark}
              aria-label={label}
              onClick={toggleTheme}
              className={`mt-4 inline-flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition ${
                isDark
                  ? 'border-slate-600 bg-slate-900 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <span className="text-sm font-semibold">{label}</span>
              <span
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition ${
                  isDark ? 'bg-blue-500' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    isDark ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-terminal-text transition hover:bg-terminal-border/40 ${className}`}
      aria-label={label}
    >
      <Icon size={18} className="shrink-0 text-terminal-muted" />
      <span>{label}</span>
    </button>
  );
}
