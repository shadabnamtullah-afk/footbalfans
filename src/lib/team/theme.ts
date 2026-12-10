// حالت تیره / روشن — ذخیره انتخاب در localStorage، پیش‌فرض از تنظیم گوشی.
import { useCallback, useEffect, useState } from "react";

export type Theme = "light" | "dark";

const KEY = "footballfans-theme";

export function getStoredTheme(): Theme | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === "dark" || v === "light" ? v : null;
  } catch {
    return null;
  }
}

export function resolveTheme(): Theme {
  const stored = getStoredTheme();
  if (stored) return stored;
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
}

export function initTheme() {
  applyTheme(resolveTheme());
}

export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() =>
    typeof window === "undefined" ? "light" : resolveTheme(),
  );

  useEffect(() => {
    const current = resolveTheme();
    setTheme(current);
    applyTheme(current);
  }, []);

  const toggle = useCallback(() => {
    setTheme((prev) => {
      const next: Theme = prev === "dark" ? "light" : "dark";
      applyTheme(next);
      try {
        localStorage.setItem(KEY, next);
      } catch {
        // ذخیره انتخاب اختیاری است؛ اگر نشد، حالت فقط برای همین بازدید عوض می‌شود.
      }
      return next;
    });
  }, []);

  return [theme, toggle];
}
