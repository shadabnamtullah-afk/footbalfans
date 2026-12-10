import { useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Check, X, CalendarDays, CalendarPlus, Clock3, MapPin, Users, Share2, Lock, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadMatchIcs } from "@/components/team/matches";
import { getPublicRsvpData, teamAction } from "@/lib/team/functions";
import { triggerHapticFeedback } from "@/lib/team/haptics";
import { localizeMatchTitle } from "@/lib/team/i18n";
import { dateFa, timeFa, fa } from "@/lib/team/rules";

export const Route = createFileRoute("/rsvp")({
  component: PublicRsvpPage,
});

function PublicRsvpPage() {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [me, setMe] = useState<{ id: string; full_name: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [match, setMatch] = useState<any | null>(null);
  const [justVoted, setJustVoted] = useState<"in" | "out" | null>(null);

  const loadData = async () => {
    try {
      const res = await getPublicRsvpData();
      setMe(res.me ?? null);
      setPending(Boolean(res.pending));
      setMatch(res.match ?? null);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleVote = async (response: "in" | "out") => {
    if (!me || !match || submitting) return;
    triggerHapticFeedback();
    setSubmitting(true);
    try {
      await teamAction({
        data: {
          action: "rsvp",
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
    triggerHapticFeedback();
    const url = window.location.href;
    const text = `⚽ *رای‌گیری بازی هفتگی فوتسال*\n📅 ${dateFa(match.starts_at, true)}\n⏰ ساعت ${timeFa(match.starts_at)}\n📍 ${match.location}\n\nبا حساب خودتان وارد شوید و حاضری را ثبت کنید 👇\n${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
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

  const attendanceList: { user_id: string; response: string; name?: string }[] = match.attendance || [];
  const inPlayers = attendanceList.filter((a) => a.response === "in");
  const outPlayers = attendanceList.filter((a) => a.response === "out");
  const myCurrentVote = me ? attendanceList.find((a) => a.user_id === me.id)?.response : undefined;

  return (
    <div className="min-h-screen bg-background py-6 px-4">
      <div className="max-w-md mx-auto flex flex-col gap-5">
        {/* کارت مشخصات بازی */}
        <div className="bg-card border rounded-2xl p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold bg-primary/10 text-primary px-3 py-1 rounded-full">
              رای‌گیری بازی هفتگی
            </span>
            <Button variant="ghost" size="sm" onClick={shareOnWhatsApp} className="gap-1.5 text-xs">
              <Share2 className="w-4 h-4" />
              ارسال در واتساپ
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                triggerHapticFeedback();
                downloadMatchIcs(match);
              }}
              className="gap-1.5 text-xs"
            >
              <CalendarPlus className="w-4 h-4" />
              افزودن به تقویم
            </Button>
          </div>

          <h1 className="text-xl font-extrabold">{localizeMatchTitle(match.title)}</h1>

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

        {/* بخش احراز هویت و رای‌دهی */}
        <div className="bg-card border rounded-2xl p-4 shadow-sm space-y-3">
          {!me ? (
            <div className="space-y-3 text-center py-2">
              <div className="mx-auto w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                <Lock className="w-5 h-5" />
              </div>
              {pending ? (
                <>
                  <h2 className="font-bold text-sm">حساب شما در انتظار تایید ادمین است</h2>
                  <p className="text-xs text-muted-foreground">
                    پس از تایید عضویت توسط مدیر تیم، می‌توانید در رای‌گیری شرکت کنید.
                  </p>
                </>
              ) : (
                <>
                  <h2 className="font-bold text-sm">برای ثبت رای وارد حساب خود شوید</h2>
                  <p className="text-xs text-muted-foreground">
                    جهت جلوگیری از ثبت رای به جای دیگران، با شماره واتساپ و رمز ۴ رقمی خود وارد شوید.
                  </p>
                  <Button
                    className="w-full font-bold gap-2"
                    onClick={() => {
                      window.location.href = "/auth?redirect=/rsvp";
                    }}
                  >
                    <Phone className="w-4 h-4" />
                    ورود با شماره واتساپ و رمز ۴ رقمی
                  </Button>
                </>
              )}
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">بازیکن:</span>
                <span className="font-extrabold text-primary">{me.full_name}</span>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <Button
                  size="lg"
                  disabled={submitting}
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
                  disabled={submitting}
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
            </>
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
              {inPlayers.map((p, idx) => (
                <span
                  key={p.user_id}
                  className="text-xs bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 px-2.5 py-1 rounded-full font-medium"
                >
                  {fa(idx + 1)}. {p.name || "عضو تیم"}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
