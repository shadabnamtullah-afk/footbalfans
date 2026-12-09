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
export function localizeMatchTitle(title: string) {
  const normalizedTitle = title.replace(/\u200c/g, "").replace(/\s+/g, " ").trim();
  return current === "de" && normalizedTitle.includes("بازی هفتگی")
    ? "Wöchentliches Spiel"
    : title;
}
export function useT() {
  const lang = useLang();
  return (fa: string, de: string) => (lang === "de" ? de : fa);
}
const germanErrors: Record<string, string> = {
  "اعضای مسئول دریافت نشدند.": "Die zugewiesenen Teammitglieder konnten nicht geladen werden.",
  "عضو تاییدشده را انتخاب کن.": "Bitte wähle ein bestätigtes Teammitglied aus.",
  "این کار به تو سپرده نشده است.": "Diese Aufgabe wurde dir nicht zugewiesen.",
  "مسئولیت پیدا نشد.": "Die Aufgabe wurde nicht gefunden.",
  "ذخیره نشد؛ اطلاعات را بررسی و دوباره امتحان کن.": "Speichern fehlgeschlagen. Bitte prüfe die Angaben und versuche es erneut.",
  "تایمر ساخته نشد.": "Der Timer konnte nicht erstellt werden.",
  "تایمر حذف نشد.": "Der Timer konnte nicht gelöscht werden.",
  "وضعیت تایمر دریافت نشد.": "Der Timerstatus konnte nicht geladen werden.",
  "تغییر تایمر ذخیره نشد.": "Die Timeränderung konnte nicht gespeichert werden.",
  "تایمر پیدا نشد.": "Der Timer wurde nicht gefunden.",
  "هم‌زمان تغییر کرد؛ دوباره امتحان کن.": "Der Timer wurde gleichzeitig geändert. Bitte versuche es erneut.",
  "مجوز کنترل تایمر بررسی نشد.": "Die Timerberechtigung konnte nicht geprüft werden.",
  "فقط مدیر یا کنترل‌کننده تایمر می‌تواند این کار را انجام دهد.": "Nur Admins und Timerverantwortliche können diese Aktion ausführen.",
};
export function localizeError(error: Error | null) {
  if (!error) return null;
  return current === "de"
    ? germanErrors[error.message] ?? "Die Aktion ist fehlgeschlagen. Bitte versuche es erneut."
    : error.message;
}
