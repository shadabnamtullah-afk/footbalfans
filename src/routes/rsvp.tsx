import { useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Check, X, CalendarDays, Clock3, MapPin, Users, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getPublicRsvpData, submitPublicRsvp } from "@/lib/team/functions";
import { dateFa, timeFa, fa } from "@/lib/team/rules";

export const Route = createFileRoute("/rsvp")({
  component: PublicRsvpPage,
});

const SAVED_PLAYER_KEY = "footballfans_rsvp_user_id";

function PublicRsvpPage() {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [members, setMembers] = useState<any[]>([]);
  const [match, setMatch] = useState<any | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [justVoted, setJustVoted] = useState<"in" | "out" | null>(null);

  const loadData = async () => {
    try {
      const res = await getPublicRsvpData();
      setMembers(res.members || []);
      setMatch(res.nextMatch || null);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const savedId = localStorage.getItem(SAVED_PLAYER_KEY);
    if (savedId) setSelectedUserId(savedId);
    loadData();
  }, []);

  const handleSelectMember = (uid: string) => {
    setSelectedUserId(uid);
    setJustVoted(null);
    if (uid) {
      localStorage.setItem(SAVED_PLAYER_KEY, uid);
    } else {
      localStorage.removeItem(SAVED_PLAYER_KEY);
    }
  };

  const handleVote = async (response: "in" | "out") => {
    if (!selectedUserId || !match || submitting) return;
    setSubmitting(true);
    try {
      await submitPublicRsvp({
        data: {
          userId: selectedUserId,
          matchId: match.id,
          response,
        },
      });
      setJustVoted(response);
      await loadData();
    } catch (e) {
      alert("خطا در ثبت رای، دوباره امتحان کنید.");
    } finally {
      setSubmitting(false);
    }
  };

  const shareOnWhatsApp = () => {
    if (!match) return;
    const url = window.location.href;
    const text = `⚽ *رای‌گیری بازی هفتگی فوتسال*\n📅 ${dateFa(match.starts_at, true)}\n⏰ ساعت ${timeFa(match.starts_at)}\n📍 ${match.location}\n\nبدون نیاز به رمز، با یک کلیک حاضری خود را ثبت کنید 👇\n${url}`;
    window.open(`https://wa.me{encodeURIComponent(text)}`, "_blank");
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 text-muted-foreground">
        در حال بارگذاری اطلاعات بازی...
      </div>
    );
  }

  if (!match) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto gap-3">
        <CalendarDays className="w-12 h-12 text-muted-foreground" />
        <h1 className="text-xl font-bold">بازی آینده‌ای ثبت نشده است</h1>
        <p className="text-sm text-muted-foreground">
          هنوز بازی جدیدی برای این هفته توسط ادمین ایجاد نشده است.
        </p>
      </div>
    );
  }

  const attendanceList: { user_id: string; response: string }[] = match.attendance || [];
  const inPlayers = attendanceList.filter((a) => a.response === "in");
  const outPlayers = attendanceList.filter((a) => a.response === "out");
  const myCurrentVote = attendanceList.find((a) => a.user_id === selectedUserId)?.response;

  return (
    <div className="min-h-screen bg-background py-6 px-4">
      <div className="max-w-md mx-auto flex flex-col gap-5">
        {/* کارت مشخصات بازی */}
        <div className="bg-card border rounded-2xl p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold bg-primary/10 text-primary px-3 py-1 rounded-full">
              رای‌گیری سریع واتساپ
            </span>
            <Button variant="ghost" size="sm" onClick={shareOnWhatsApp} className="gap-1.5 text-xs">
              <Share2 className="w-4 h-4" />
              ارسال در واتساپ
            </Button>
          </div>

          <h1 className="text-xl font-extrabold">{match.title}</h1>

          <div className="space-y-1.5 text-sm text-muted-foreground">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-primary" />
              <span>{dateFa(match.starts_at, true)}</span>
            </div>
            <div className="flex items-center gap-2">
              <Clock3 className="w-4 h-4 text-primary" />
              <span>ساعت {timeFa(match.starts_at)}</span>
            </div>
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-primary" />
              <span>{match.location}</span>
            </div>
          </div>
        </div>

        {/* انتخاب نام بازیکن */}
        <div className="bg-card border rounded-2xl p-4 shadow-sm space-y-3">
          <label className="text-sm font-bold block">نام خود را انتخاب کنید:</label>
          <select
            value={selectedUserId}
            onChange={(e) => handleSelectMember(e.target.value)}
            className="w-full h-12 px-3 rounded-xl border bg-background font-bold text-sm"
          >
            <option value="">-- انتخاب بازیکن --</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.full_name} {m.jersey_number ? `(#${fa(m.jersey_number)})` : ""}
              </option>
            ))}
          </select>

          {/* دکمه‌های می‌آیم / نمی‌آیم */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <Button
              size="lg"
              disabled={!selectedUserId || submitting}
              onClick={() => handleVote("in")}
              className={`h-14 text-base font-extrabold gap-2 ${
                myCurrentVote === "in"
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white ring-2 ring-emerald-400"
                  : "bg-emerald-600/90 hover:bg-emerald-600 text-white"
              }`}
            >
              <Check className="w-5 h-5" />
              می‌آیم
            </Button>

            <Button
              size="lg"
              variant="destructive"
              disabled={!selectedUserId || submitting}
              onClick={() => handleVote("out")}
              className={`h-14 text-base font-extrabold gap-2 ${
                myCurrentVote === "out" ? "ring-2 ring-red-400" : ""
              }`}
            >
              <X className="w-5 h-5" />
              نمی‌آیم
            </Button>
          </div>

          {justVoted && (
            <div className="text-center text-xs font-bold text-emerald-600 bg-emerald-500/10 py-2 rounded-lg">
              {justVoted === "in"
                ? "✅ حضور شما برای این بازی ثبت شد!"
                : "❌ عدم حضور شما ثبت شد."}
            </div>
          )}
        </div>

        {/* لیست حاضرین تا این لحظه */}
        <div className="bg-card border rounded-2xl p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold flex items-center gap-1.5">
              <Users className="w-4 h-4 text-primary" />
              حاضرین ({fa(inPlayers.length)} از {fa(match.max_players)} نفر)
            </span>
            {outPlayers.length > 0 && (
              <span className="text-xs text-muted-foreground">
                غایب: {fa(outPlayers.length)} نفر
              </span>
            )}
          </div>

          {inPlayers.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-2">
              هنوز کسی اعلام حضور نکرده است.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {inPlayers.map((p, idx) => {
                const member = members.find((m) => m.id === p.user_id);
                return (
                  <span
                    key={p.user_id}
                    className="text-xs bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 px-2.5 py-1 rounded-full font-medium"
                  >
                    {fa(idx + 1)}. {member?.full_name || "عضو تیم"}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
