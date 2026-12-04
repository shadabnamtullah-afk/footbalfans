import { useEffect } from "react";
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
  Timer,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/team/functions";
import { teamOptions } from "@/lib/team/queries";
import { dateFa } from "@/lib/team/rules";
import { Brand, Avatar } from "./shared";
export const navItems = [
  { to: "/overview", label: "خانه تیم", icon: LayoutDashboard },
  { to: "/matches", label: "بازی‌های هفتگی", icon: CalendarDays },
  { to: "/leaderboard", label: "جدول حاضری", icon: Trophy },
  { to: "/budget", label: "صندوق تیم", icon: Wallet },
  { to: "/tasks", label: "تقسیم کارها", icon: ClipboardList },
  { to: "/timer", label: "تایمر بازی", icon: Timer },
  { to: "/wall", label: "رختکن تیم", icon: MessagesSquare },
  { to: "/profile", label: "پروفایل من", icon: UserRound },
] as const;
export function TeamLayout() {
  const { data } = useSuspenseQuery(teamOptions);
  const qc = useQueryClient();
  const nav = useNavigate();
  const path = useLocation({ select: (s) => s.pathname });
  const current = navItems.find((i) => i.to === path);
  useEffect(() => {
    const events = new EventSource("/api/public/team-live");
    let timer: ReturnType<typeof setTimeout> | undefined;
    events.onmessage = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => qc.invalidateQueries({ queryKey: ["team"] }), 350);
    };
    return () => {
      events.close();
      if (timer) clearTimeout(timer);
    };
  }, [qc]);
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
        <div className="nav-label">فضای تیم</div>
        <nav className="sidebar-nav">
          {navItems.slice(0, 7).map((i) => (
            <Link key={i.to} to={i.to} className={`nav-item${path === i.to ? " active" : ""}`}>
              <i.icon />
              {i.label}
            </Link>
          ))}
        </nav>
        <div className="nav-label">حساب کاربری</div>
        <nav className="sidebar-nav">
          <Link to="/profile" className={`nav-item${path === "/profile" ? " active" : ""}`}>
            <UserRound />
            پروفایل من
          </Link>
          {data.me.role === "admin" && (
            <Link to="/admin" className={`nav-item${path === "/admin" ? " active" : ""}`}>
              <ShieldCheck />
              پنل مدیریت
              {data.members.some((m) => m.status === "pending") && <span className="live-dot" />}
            </Link>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-profile">
            <Avatar member={data.me} />
            <Link to="/profile">
              <strong>{data.me.full_name}</strong>
              <small>{data.me.role === "admin" ? "مدیر تیم" : "عضو تیم"}</small>
            </Link>
            <Button
              size="icon"
              variant="ghost"
              onClick={logout}
              aria-label="خروج از حساب"
              title="خروج از حساب"
            >
              <LogOut size={17} />
            </Button>
          </div>
        </div>
      </aside>
      <div className="app-frame">
        <header className="topbar">
          <div className="topbar-title">
            Footballfans <ChevronLeft size={13} />
            <span>{current?.label ?? "پنل مدیریت"}</span>
          </div>
          <div className="mobile-brand">
            <Brand />
          </div>
          <div className="topbar-actions">
            <span className="topbar-date">
              <span className="live-dot" />
              {dateFa(new Date().toISOString(), true)}
            </span>
            <Button variant="ghost" size="icon" asChild title="اطلاعیه‌ها">
              <Link to="/wall" aria-label="اطلاعیه‌ها">
                <Bell size={18} />
              </Link>
            </Button>
            <Link to="/profile" aria-label="پروفایل من">
              <Avatar member={data.me} />
            </Link>
          </div>
        </header>
        <main className="main-content">
          <Outlet />
          <div className="bottom-caption">Footballfans · یک تیم، یک هدف</div>
        </main>
      </div>
      <nav className="mobile-nav" aria-label="منوی اصلی">
        {[navItems[0], navItems[1], navItems[3], navItems[5], data.me.role === "admin" ? { to: "/admin", label: "مدیریت", icon: ShieldCheck } : navItems[6]].map((i) => (
          <Link key={i.to} to={i.to} className={path === i.to ? "active" : ""}>
            <i.icon />
            {i.to === "/matches"
              ? "بازی‌ها"
              : i.to === "/wall"
                ? "رختکن"
                : i.to === "/profile"
                  ? "پروفایل"
                  : i.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
