import { useSyncExternalStore } from "react";
export type Lang = "fa" | "de";
const KEY = "footballfans_lang";
let current: Lang = "fa";
const listeners = new Set<() => void>();
export const getLang = () => current;
export function setLang(lang: Lang) {
  current = lang;
  try {
    localStorage.setItem(KEY, lang);
  } catch {}
  applyDocument();
  listeners.forEach((l) => l());
}
export function initLang() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "de" || saved === "fa") current = saved;
  } catch {}
  applyDocument();
  listeners.forEach((l) => l());
}
function applyDocument() {
  if (typeof document === "undefined") return;
  document.documentElement.lang = current;
  document.documentElement.dir = current === "fa" ? "rtl" : "ltr";
}
export function useLang() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => "fa" as Lang,
  );
}
/** Inline translation: t("فارسی", "Deutsch"). */
export const tr = (fa: string, de: string) => (current === "de" ? de : fa);
export function useT() {
  const lang = useLang();
  return (fa: string, de: string) => (lang === "de" ? de : fa);
}
