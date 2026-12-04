import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Loader2,
  X,
  ShieldCheck,
  Goal,
  LogOut,
  Clock3,
  Phone,
  LockKeyhole,
  ArrowLeft,
  Upload,
  Check,
} from "lucide-react";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import * as Dialog from "@radix-ui/react-dialog";
import { Button } from "@/components/ui/button";
import {
  authenticate,
  getCurrentMember,
  getUploadUrl,
  signOut,
  teamAction,
} from "@/lib/team/functions";
import { authSchema, TEAM_NAME, type Member } from "@/lib/team/rules";
import court from "@/assets/futsal-court.jpg.asset.json";
export function Brand() {
  return (
    <div className="brand">
      <div className="brand-mark">
        <Goal />
      </div>
      <div>
        <div className="brand-name" dir="ltr">
          {TEAM_NAME}
        </div>
        <small>یک تیم، یک هدف</small>
      </div>
    </div>
  );
}
export function Avatar({
  member,
  large = false,
}: {
  member?: Member | undefined;
  large?: boolean;
}) {
  return (
    <span className={`avatar${large ? " large" : ""}`}>
      {member?.avatar_url ? (
        <img src={member.avatar_url} alt={member.full_name} />
      ) : (
        (member?.full_name.trim().slice(0, 1) ?? "ف")
      )}
    </span>
  );
}
export function Empty({ text, icon }: { text: string; icon?: ReactNode }) {
  return (
    <div className="empty-state">
      {icon ?? <Goal />}
      {text}
    </div>
  );
}
export function Heading({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {children}
    </div>
  );
}
export function Section({
  title,
  children,
  link,
  to,
}: {
  title: string;
  children: ReactNode;
  link?: string;
  to?: "/matches" | "/leaderboard" | "/budget" | "/tasks" | "/wall";
}) {
  return (
    <section>
      <div className="section-heading">
        <h2>{title}</h2>
        {to && (
          <Link to={to} className="section-link">
            {link ?? "مشاهده همه"}
            <ArrowLeft />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
export function Field({
  label,
  children,
  help,
  className = "",
}: {
  label: string;
  children: ReactNode;
  help?: string;
  className?: string;
}) {
  return (
    <div className={`field ${className}`}>
      <label>{label}</label>
      {children}
      {help && <span className="field-help">{help}</span>}
    </div>
  );
}
export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content" aria-describedby={undefined}>
          <div className="dialog-heading">
            <Dialog.Title>{title}</Dialog.Title>
            <Button variant="ghost" size="icon" onClick={onClose} aria-label="بستن">
              <X />
            </Button>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function useAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Parameters<typeof teamAction>[0]["data"]) => teamAction({ data }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["team"] }),
  });
}
export function ActionError({ error }: { error: Error | null }) {
  return error ? (
    <div className="form-error" role="alert">
      {error.message}
    </div>
  ) : null;
}
export function SaveButton({
  pending,
  label = "ذخیره تغییرات",
}: {
  pending: boolean;
  label?: string;
}) {
  return (
    <Button className="submit" type="submit" disabled={pending}>
      {pending ? <Loader2 className="spinner" /> : <Check />}
      {label}
    </Button>
  );
}
export function AuthPage({ initialMember }: { initialMember: Member | null }) {
  const [member, setMember] = useState(initialMember);
  const [register, setRegister] = useState(false);
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const nav = useNavigate();
  const router = useRouter();
  useEffect(() => {
    if (!member || member.status !== "pending") return;
    const interval = setInterval(async () => {
      const next = await getCurrentMember();
      if (next?.status === "approved") nav({ to: "/overview", replace: true });
      else if (next) setMember(next);
    }, 10000);
    return () => clearInterval(interval);
  }, [member, nav]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const check = authSchema.safeParse({ phone, pin, name, register });
    if (!check.success) {
      setError(check.error.issues[0]?.message ?? "اطلاعات را بررسی کن.");
      return;
    }
    setPending(true);
    try {
      await authenticate({ data: check.data });
      const u = await getCurrentMember();
      setMember(u);
      await router.invalidate();
      if (u?.status === "approved") await nav({ to: "/overview", replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "ورود انجام نشد.");
    } finally {
      setPending(false);
    }
  }
  async function logout() {
    await signOut();
    setMember(null);
    await router.invalidate();
  }
  return (
    <main className="auth-page">
      <div className="auth-photo">
        <img src={court.url} alt="توپ فوتسال روی زمین سبز سالن" />
        <div className="auth-photo-copy">
          <div className="eyebrow">
            <Goal />
            باشگاه دوستانه Footballfans
          </div>
          <h2>
            رفاقت، از زمین
            <br />
            شروع می‌شود.
          </h2>
          <p>کنار هم بازی می‌کنیم. کنار هم بهتر می‌شویم.</p>
        </div>
      </div>
      <div className="auth-content">
        <div className="auth-brand">
          <Brand />
        </div>
        <div className="auth-form">
          {member ? (
            <>
              <div className="pending-icon">
                <Clock3 />
              </div>
              <h1>{member.status === "pending" ? "منتظر یک شروع خوب!" : "وضعیت عضویت شما"}</h1>
              <p>
                {member.status === "pending"
                  ? "ثبت‌نام شما با موفقیت انجام شد. حساب شما در انتظار تایید مدیر تیم است."
                  : member.status === "rejected"
                    ? "درخواست عضویت شما تایید نشده است. با مدیر تیم تماس بگیر."
                    : "حساب شما غیرفعال شده است. با مدیر تیم تماس بگیر."}
              </p>
              <Button variant="outline" className="submit" onClick={logout}>
                <LogOut />
                خروج از حساب
              </Button>
            </>
          ) : (
            <>
              <h1>{register ? "به تیم خوش آمدی!" : "خوش برگشتی، هم‌تیمی!"}</h1>
              <p>
                {register
                  ? "حساب خودت را بساز و به جمع ما بپیوند."
                  : "برای دیدن برنامه بازی‌ها، وارد حساب خودت شو."}
              </p>
              <div className="auth-tabs">
                <Button
                  variant="ghost"
                  className={!register ? "active" : ""}
                  onClick={() => {
                    setRegister(false);
                    setError("");
                  }}
                >
                  ورود
                </Button>
                <Button
                  variant="ghost"
                  className={register ? "active" : ""}
                  onClick={() => {
                    setRegister(true);
                    setError("");
                  }}
                >
                  ثبت‌نام
                </Button>
              </div>
              <form onSubmit={submit}>
                {register && (
                  <Field label="نام و نام خانوادگی">
                    <input
                      aria-label="نام و نام خانوادگی"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="نام کامل شما"
                      autoComplete="name"
                      required
                      maxLength={80}
                    />
                  </Field>
                )}
                <Field label="شماره واتساپ" help="شماره را با کد کشور وارد کن؛ مثلاً ‎+98">
                  <input
                    aria-label="شماره واتساپ"
                    dir="ltr"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+98 9•• ••• ••••"
                    autoComplete="tel"
                    required
                    maxLength={20}
                  />
                </Field>
                <Field label="رمز ۴ رقمی">
                  <input
                    aria-label="رمز ۴ رقمی"
                    dir="ltr"
                    type="password"
                    inputMode="numeric"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="• • • •"
                    maxLength={4}
                    autoComplete={register ? "new-password" : "current-password"}
                    required
                  />
                </Field>
                {error && (
                  <div className="form-error" role="alert">
                    {error}
                  </div>
                )}
                <Button type="submit" className="submit" disabled={pending}>
                  {pending ? <Loader2 className="spinner" /> : <ArrowLeft />}
                  {register ? "ساخت حساب کاربری" : "ورود به تیم"}
                </Button>
              </form>
              <div className="auth-note">
                <LockKeyhole />
                بدون ایمیل، بدون دردسر. فقط شماره و رمز خودت.
              </div>
            </>
          )}
        </div>
        <div className="auth-foot">
          <ShieldCheck size={14} />
          خانه امن تیم Footballfans
        </div>
      </div>
    </main>
  );
}
export function UploadField({ onUpload }: { onUpload: (path: string, preview: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  return (
    <div className="upload-area">
      {preview && <img src={preview} alt="عکس انتخاب‌شده" />}
      <Button variant="outline" asChild disabled={busy}>
        <label>
          <Upload />
          {busy ? "در حال بارگذاری…" : "انتخاب عکس"}
          <input
            aria-label="انتخاب عکس"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            disabled={busy}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              if (file.size > 8 * 1024 * 1024) {
                setError("حجم عکس باید کمتر از ۸ مگابایت باشد.");
                return;
              }
              setBusy(true);
              setError("");
              try {
                if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
                  throw new Error("عکس باید JPG، PNG یا WebP باشد.");
                const upload = await getUploadUrl({
                  data: {
                    type: file.type as "image/jpeg" | "image/png" | "image/webp",
                    size: file.size,
                  },
                });
                const result = await fetch(upload.url, {
                  method: "PUT",
                  headers: { "Content-Type": file.type },
                  body: file,
                });
                if (!result.ok) throw new Error("عکس بارگذاری نشد.");
                const blob = URL.createObjectURL(file);
                setPreview(blob);
                onUpload(upload.path, blob);
              } catch (e) {
                setError(e instanceof Error ? e.message : "بارگذاری انجام نشد.");
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
      </Button>
      <span>{error || "JPG، PNG یا WebP · حداکثر ۸ مگابایت"}</span>
    </div>
  );
}
