import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  ShieldCheck,
  Phone,
  Check,
  X,
  UserRound,
  LogOut,
  Pencil,
  LockKeyhole,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { teamOptions } from "@/lib/team/queries";
import { signOut } from "@/lib/team/functions";
import { fa, dateFa, money, normalizePhone } from "@/lib/team/rules";
import {
  Heading,
  Avatar,
  Modal,
  Field,
  useAction,
  ActionError,
  SaveButton,
  UploadField,
  Empty,
} from "./shared";
export function ProfilePage() {
  const { data } = useSuspenseQuery(teamOptions);
  const action = useAction();
  const [pinOpen, setPinOpen] = useState(false);
  const [avatar, setAvatar] = useState<string | null>(data.me.avatar_path ?? null);
  const [saved, setSaved] = useState(false);
  const qc = useQueryClient();
  const nav = useNavigate();
  const stats = data.summary.stats.find((s) => s.id === data.me.id);
  const payments = data.transactions.filter(
    (t) => t.member_id === data.me.id && t.kind === "income",
  );
  async function logout() {
    await qc.cancelQueries();
    qc.clear();
    await signOut();
    await nav({ to: "/", replace: true });
  }
  return (
    <>
      <Heading title="پروفایل من" subtitle="حساب خودت، آمار خودت، جای خودت در تیم." />
      <div className="profile-grid">
        <div>
          <div className="panel profile-identity">
            <Avatar large member={data.me} />
            <h2>{data.me.full_name}</h2>
            <p>
              {data.me.position}{" "}
              {data.me.jersey_number !== null ? `· شماره ${fa(data.me.jersey_number)}` : ""}
            </p>
            <div className="mt-4">
              <span className="tag">
                <ShieldCheck size={12} />
                {data.me.role === "admin" ? "مدیر تیم" : "عضو تاییدشده"}
              </span>
            </div>
            <div className="profile-stats">
              <div>
                <strong>{fa(stats?.games ?? 0)}</strong>
                <small>بازی حاضر</small>
              </div>
              <div>
                <strong>
                  {fa(
                    data.summary.past_matches
                      ? Math.round(((stats?.games ?? 0) / data.summary.past_matches) * 100)
                      : 0,
                  )}
                  ٪
                </strong>
                <small>نرخ حاضری</small>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Button variant="outline" asChild>
                <Link to="/leaderboard">جدول حاضری</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link to="/tasks">کارهای من</Link>
              </Button>
              {data.me.role === "admin" && (
                <Button variant="outline" asChild>
                  <Link to="/admin">
                    <ShieldCheck />
                    پنل مدیریت
                  </Link>
                </Button>
              )}
            </div>
            <Button className="mt-6" variant="ghost" onClick={logout}>
              <LogOut />
              خروج از حساب
            </Button>
          </div>
        </div>
        <div className="panel profile-form">
          <div className="section-heading">
            <h2>
              <UserRound />
              اطلاعات من
            </h2>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSaved(false);
              const f = new FormData(e.currentTarget);
              await action
                .mutateAsync({
                  action: "profile",
                  full_name: String(f.get("name")),
                  position: String(f.get("position")) as
                    "بازیکن" | "دروازه‌بان" | "مدافع" | "مهاجم",
                  jersey_number: String(f.get("jersey")) === "" ? null : Number(f.get("jersey")),
                  avatar_url: avatar,
                })
                .then(() => setSaved(true))
                .catch(() => {});
            }}
          >
            <div className="form-grid">
              <Field label="نام و نام خانوادگی" className="wide">
                <input
                  name="name"
                  aria-label="نام و نام خانوادگی"
                  defaultValue={data.me.full_name}
                  required
                  minLength={2}
                  maxLength={80}
                />
              </Field>
              <Field
                label="شماره واتساپ"
                className="wide"
                help="شماره واتساپ، شناسه ثابت حساب شماست."
              >
                <input
                  dir="ltr"
                  value={`+${data.me.whatsapp_number ?? ""}`}
                  readOnly
                  aria-label="شماره واتساپ"
                />
              </Field>
              <Field label="پست مورد علاقه">
                <select name="position" aria-label="پست مورد علاقه" defaultValue={data.me.position}>
                  {["بازیکن", "دروازه‌بان", "مدافع", "مهاجم"].map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </Field>
              <Field label="شماره پیراهن">
                <input
                  name="jersey"
                  aria-label="شماره پیراهن"
                  type="number"
                  min={0}
                  max={99}
                  defaultValue={data.me.jersey_number ?? ""}
                />
              </Field>
            </div>
            <Field label="عکس پروفایل">
              <UploadField onUpload={(path) => setAvatar(path)} />
            </Field>
            {saved && (
              <p className="error-inline">
                <Check size={15} />
                اطلاعاتت ذخیره شد.
              </p>
            )}
            <ActionError error={action.error} />
            <SaveButton pending={action.isPending} />
          </form>
          <Button
            variant="ghost"
            className="mt-5"
            onClick={() => {
              action.reset();
              setPinOpen(true);
            }}
          >
            <LockKeyhole />
            تغییر رمز ۴ رقمی
          </Button>
        </div>
      </div>
      <div className="section-space">
        <div className="section-heading">
          <h2>تاریخچه پرداخت‌های من</h2>
        </div>
        <div className="panel">
          {payments.map((t) => (
            <div className="list-row" key={t.id}>
              <div className="stat-icon">
                <Wallet />
              </div>
              <div className="list-row-body">
                <strong>{t.description}</strong>
                <small>{dateFa(t.occurred_at)}</small>
              </div>
              <strong className="income text-xs">{money(t.amount)}</strong>
            </div>
          ))}
          {!payments.length && (
            <Empty text="هنوز پرداختی به نام شما ثبت نشده است." icon={<Wallet />} />
          )}
        </div>
      </div>
      <Modal open={pinOpen} onClose={() => setPinOpen(false)} title="تغییر رمز ورود">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            await action
              .mutateAsync({
                action: "pin",
                current: String(f.get("current")),
                next: String(f.get("next")),
              })
              .then(() => {
                setPinOpen(false);
                setSaved(true);
              })
              .catch(() => {});
          }}
        >
          <Field label="رمز فعلی">
            <input
              name="current"
              aria-label="رمز فعلی"
              type="password"
              inputMode="numeric"
              minLength={4}
              maxLength={4}
              required
              autoComplete="current-password"
            />
          </Field>
          <Field label="رمز جدید">
            <input
              name="next"
              aria-label="رمز جدید"
              type="password"
              inputMode="numeric"
              minLength={4}
              maxLength={4}
              required
              autoComplete="new-password"
            />
          </Field>
          <ActionError error={action.error} />
          <SaveButton pending={action.isPending} label="ذخیره رمز جدید" />
        </form>
      </Modal>
    </>
  );
}
export function AdminPage() {
  const { data } = useSuspenseQuery(teamOptions);
  const action = useAction();
  const [filter, setFilter] = useState("pending");
  const [confirm, setConfirm] = useState<{
    id: string;
    name: string;
    change: "inactive" | "admin" | "member" | "rejected";
  }>();
  if (data.me.role !== "admin")
    return <Empty text="این بخش فقط برای مدیر تیم است." icon={<ShieldCheck />} />;
  const members = data.members.filter((m) =>
    filter === "pending"
      ? m.status === "pending"
      : filter === "active"
        ? m.status === "approved"
        : m.status === "inactive" || m.status === "rejected",
  );
  return (
    <>
      <Heading title="پنل مدیریت" subtitle="تیم خوب، با همراهی و اعتماد ساخته می‌شود." />
      <div className="filter-tabs">
        <Button
          variant="ghost"
          className={filter === "pending" ? "active" : ""}
          onClick={() => setFilter("pending")}
        >
          در انتظار تایید · {fa(data.members.filter((m) => m.status === "pending").length)}
        </Button>
        <Button
          variant="ghost"
          className={filter === "active" ? "active" : ""}
          onClick={() => setFilter("active")}
        >
          اعضای تیم
        </Button>
        <Button
          variant="ghost"
          className={filter === "inactive" ? "active" : ""}
          onClick={() => setFilter("inactive")}
        >
          غیرفعال
        </Button>
      </div>
      <ActionError error={action.error} />
      <div className="admin-grid">
        {members.map((m) => (
          <article className="member-card" key={m.id}>
            <div className="member-top">
              <Avatar member={m} />
              <div className="list-row-body">
                <strong>{m.full_name}</strong>
                <small dir="ltr">+{m.whatsapp_number}</small>
              </div>
              <span className="tag muted">
                {m.role === "admin"
                  ? "مدیر"
                  : m.status === "pending"
                    ? "در انتظار تایید"
                    : m.status === "approved"
                      ? "عضو تیم"
                      : "غیرفعال"}
              </span>
            </div>
            <div className="member-actions">
              {m.status === "pending" || m.status === "inactive" || m.status === "rejected" ? (
                <>
                  <Button
                    size="sm"
                    disabled={action.isPending}
                    onClick={() =>
                      action.mutate({ action: "member", id: m.id, change: "approved" })
                    }
                  >
                    <Check />
                    تایید عضویت
                  </Button>
                  {m.status === "pending" && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setConfirm({ id: m.id, name: m.full_name, change: "rejected" })
                      }
                    >
                      <X />
                      رد کردن
                    </Button>
                  )}
                </>
              ) : m.id !== data.me.id ? (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setConfirm({
                        id: m.id,
                        name: m.full_name,
                        change: m.role === "admin" ? "member" : "admin",
                      })
                    }
                  >
                    <ShieldCheck />
                    {m.role === "admin" ? "تبدیل به عضو" : "ارتقا به مدیر"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirm({ id: m.id, name: m.full_name, change: "inactive" })}
                  >
                    غیرفعال کردن
                  </Button>
                </>
              ) : null}
              {m.whatsapp_number && (
                <Button variant="ghost" size="sm" asChild>
                  <a
                    href={`https://wa.me/${normalizePhone(m.whatsapp_number)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Phone />
                    واتساپ
                  </a>
                </Button>
              )}
            </div>
          </article>
        ))}
      </div>
      {!members.length && (
        <div className="panel">
          <Empty
            text={filter === "pending" ? "درخواست جدیدی برای تایید نیست." : "عضوی در این بخش نیست."}
            icon={<ShieldCheck />}
          />
        </div>
      )}
      <Modal open={!!confirm} onClose={() => setConfirm(undefined)} title="تایید تغییر عضویت">
        <p className="text-muted-foreground mb-6 leading-7">
          آیا تغییر وضعیت «{confirm?.name}» را تایید می‌کنی؟
        </p>
        <ActionError error={action.error} />
        <div className="flex gap-3">
          <Button
            disabled={action.isPending}
            onClick={async () => {
              if (!confirm) return;
              await action
                .mutateAsync({ action: "member", id: confirm.id, change: confirm.change })
                .then(() => setConfirm(undefined))
                .catch(() => {});
            }}
          >
            تایید تغییر
          </Button>
          <Button variant="outline" onClick={() => setConfirm(undefined)}>
            انصراف
          </Button>
        </div>
      </Modal>
    </>
  );
}
