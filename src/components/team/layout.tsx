import { useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  CalendarDays,
  Trophy,
  Wallet,
  ClipboardList,
  MessagesSquare,
  UserRound,
  ShieldCheck,
  LogOut,
  Bell,
  ChevronLeft,
  ChevronRight,
  Timer,
  IdCard,
  Languages,
  Download,
  Share,
  X,
  Moon,
  Sun,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/team/functions";
import { teamOptions } from "@/lib/team/queries";
import { dateFa } from "@/lib/team/rules";
import { useLang, setLang, useT } from "@/lib/team/i18n";
import { useTheme } from "@/lib/team/theme";
import { Brand, Avatar } from "./shared";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export const navItems = [
  { to: "/overview", fa: "خانه تیم", de: "Startseite", icon: LayoutDashboard },
  { to: "/matches", fa: "بازی‌های هفتگی", de: "Spiele", icon: CalendarDays },
  { to: "/leaderboard", fa: "جدول حاضری", de: "Tabelle", icon: Trophy },
  { to: "/pass", fa: "فوتسال پاس", de: "Futsal-Pass", icon: IdCard },
  { to: "/budget", fa: "صندوق تیم", de: "Teamkasse", icon: Wallet },
  { to: "/tasks", fa: "تقسیم کارها", de: "Aufgaben", icon: ClipboardList },
  { to: "/timer", fa: "تایمر بازی", de: "Spiel-Timer", icon: Timer },
  { to: "/wall", fa: "رختکن تیم", de: "Kabine", icon: MessagesSquare },
  { to: "/profile", fa: "پروفایل من", de: "Mein Profil", icon: UserRound },
] as const;

export function TeamLayout() {
  const { data } = useSuspenseQuery(teamOptions);
  const qc = useQueryClient();
  const nav = useNavigate();
  const path = useLocation({ select: (s) => s.pathname });
  const lang = useLang();
  const t = useT();
  const [theme, toggleTheme] = useTheme();
  const current = navItems.find((i) => i.to === path);

  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) {
      setIsInstalled(true);
      return;
    }

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIos(/iphone|ipad|ipod/.test(ua));

    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    window.addEventListener("appinstalled", () => setIsInstalled(true));
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  useEffect(() => {
    const events = new EventSource("/api/public/team-live");
    let timer: ReturnType<typeof setTimeout> | undefined;
    events.onmessage = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        qc.invalidateQueries({ queryKey: ["team"] });
        qc.invalidateQueries({ queryKey: ["live-timers"] });
      }, 350);
    };
    return () => {
      events.close();
      if (timer) clearTimeout(timer);
    };
  }, [qc]);

  async function handleInstall() {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") setInstallPrompt(null);
    } else {
      setShowIosGuide(true);
    }
  }

  async function logout() {
    await qc.cancelQueries();
    qc.clear();
    await signOut();
    await nav({ to: "/", replace: true });
  }

  return (
    <div>
      <aside className="app-sidebar">
        <Brand />
        <div className="nav-label">{t("فضای تیم", "Team-Bereich")}</div>
        <nav className="sidebar-nav">
          {navItems.slice(0, 8).map((i) => (
            <Link key={i.to} to={i.to} className={`nav-item${path === i.to ? " active" : ""}`}>
              <i.icon />
              {t(i.fa, i.de)}
            </Link>
          ))}
        </nav>
        <div className="nav-label">{t("حساب کاربری", "Konto")}</div>
        <nav className="sidebar-nav">
          <Link to="/profile" className={`nav-item${path === "/profile" ? " active" : ""}`}>
            <UserRound />
            {t("پروفایل من", "Mein Profil")}
          </Link>
          {data.me.role === "admin" && (
            <Link to="/admin" className={`nav-item${path === "/admin" ? " active" : ""}`}>
              <ShieldCheck />
              {t("پنل مدیریت", "Admin-Bereich")}
              {data.members.some((m) => m.status === "pending") && <span className="live-dot" />}
            </Link>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-profile">
            <Link to="/pass" aria-label={t("فوتسال پاس", "Futsal-Pass")} title={t("فوتسال پاس", "Futsal-Pass")}>
              <Avatar member={data.me} />
            </Link>
            <Link to="/profile">
              <strong>{data.me.full_name}</strong>
              <small>{data.me.role === "admin" ? t("مدیر تیم", "Admin") : t("عضو تیم", "Mitglied")}</small>
            </Link>
            <Button
              size="icon"
              variant="ghost"
              onClick={logout}
              aria-label={t("خروج از حساب", "Abmelden")}
              title={t("خروج از حساب", "Abmelden")}
            >
              <LogOut size={17} />
            </Button>
          </div>
        </div>
      </aside>

      <div className="app-frame">
        <header className="topbar">
          <div className="topbar-title">
            Footballfans {lang === "fa" ? <ChevronLeft size={13} /> : <ChevronRight size={13} />}
            <span>{current ? t(current.fa, current.de) : t("پنل مدیریت", "Admin")}</span>
          </div>
          <div className="mobile-brand">
            <Brand />
          </div>
          <div className="topbar-actions">
            <span className="topbar-date">
              <span className="live-dot" />
              {dateFa(new Date().toISOString(), true)}
            </span>

            {!isInstalled && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleInstall}
                className="h-8 gap-1.5 px-2.5 text-xs font-semibold"
                title={t("نصب اپلیکیشن روی گوشی", "App installieren")}
              >
                <Download size={14} />
                <span>{t("نصب اپ", "App")}</span>
              </Button>
            )}

            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              aria-label={
                theme === "dark" ? t("حالت روشن", "Hellmodus") : t("حالت تیره", "Dunkelmodus")
              }
              title={
                theme === "dark" ? t("حالت روشن", "Hellmodus") : t("حالت تیره", "Dunkelmodus")
              }
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setLang(lang === "fa" ? "de" : "fa")}
              className="h-8 gap-1 px-2.5 text-xs font-bold"
              title={t("تغییر زبان به آلمانی", "Sprache auf Persisch ändern")}
            >
              <Languages size={14} />
              <span>{lang === "fa" ? "DE" : "FA"}</span>
            </Button>

            <Button variant="ghost" size="icon" asChild title={t("اطلاعیه‌ها", "Neuigkeiten")}>
              <Link to="/wall" aria-label={t("اطلاعیه‌ها", "Neuigkeiten")}>
                <Bell size={18} />
              </Link>
            </Button>
            <Link to="/profile" aria-label={t("پروفایل من", "Mein Profil")}>
              <Avatar member={data.me} />
            </Link>
          </div>
        </header>

        {showIosGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
            <div className="relative w-full max-w-sm rounded-2xl border bg-card p-5 text-card-foreground shadow-xl">
              <button
                onClick={() => setShowIosGuide(false)}
                className="absolute top-3 end-3 rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                aria-label={t("بستن", "Schließen")}
              >
                <X size={18} />
              </button>
              <h3 className="text-base font-bold">
                {t("نصب اپلیکیشن Footballfans روی گوشی", "Footballfans als App installieren")}
              </h3>
              {isIos ? (
                <ol className="mt-3 space-y-2 text-sm text-muted-foreground">
                  <li className="flex items-center gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">1</span>
                    <span>
                      {t("در پایین مرورگر Safari روی دکمه ", "Tippe unten in Safari auf ")}
                      <strong className="inline-flex items-center gap-1 text-foreground">
                        <Share size={14} /> Share
                      </strong>
                      {t(" بزنید.", ".")}
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">2</span>
                    <span>
                      {t("گزینه ", "Wähle ")}
                      <strong className="text-foreground">Add to Home Screen</strong>
                      {t(" را انتخاب و Add را بزنید.", " und tippe auf Hinzufügen.")}
                    </span>
                  </li>
                </ol>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">
                  {t(
                    "منوی سه نقطه بالای مرورگر (⋮) را باز کنید و گزینه Install app یا Add to Home screen را بزنید.",
                    "Öffne das Browser-Menü (⋮) und wähle „App installieren“ oder „Zum Startbildschirm zufügen“."
                  )}
                </p>
              )}
              <Button className="mt-4 w-full" onClick={() => setShowIosGuide(false)}>
                {t("متوجه شدم", "Verstanden")}
              </Button>
            </div>
          </div>
        )}

        <main className="main-content">
          <Outlet />
          <div className="bottom-caption">Footballfans · {t("یک تیم، یک هدف", "Ein Team, ein Ziel")}</div>
        </main>
      </div>

      <nav className="mobile-nav" aria-label={t("منوی اصلی", "Hauptmenü")}>
        {[
          navItems[0],
          navItems[1],
          navItems[3],
          navItems[5],
          data.me.role === "admin"
            ? { to: "/admin", fa: "مدیریت", de: "Admin", icon: ShieldCheck }
            : navItems[6],
        ].map((i) => (
          <Link
            key={i.to}
            to={i.to}
            className={`transition-transform active:scale-95${path === i.to ? " active" : ""}`}
          >
            <i.icon />
            {i.to === "/matches"
              ? t("بازی‌ها", "Spiele")
              : i.to === "/wall"
                ? t("رختکن", "Kabine")
                : i.to === "/profile"
                  ? t("پروفایل", "Profil")
                  : t(i.fa, i.de)}
          </Link>
        ))}
      </nav>
    </div>
  );
}
