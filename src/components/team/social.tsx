import { useEffect, useRef, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Camera, Plus, Heart, Send, MessagesSquare, Megaphone, Images } from "lucide-react";
import { Button } from "@/components/ui/button";
import { teamOptions } from "@/lib/team/queries";
import { useT } from "@/lib/team/i18n";
import { fa, dateFa, timeFa } from "@/lib/team/rules";
import {
  Heading,
  Avatar,
  Empty,
  Modal,
  Field,
  useAction,
  ActionError,
  SaveButton,
  UploadField,
} from "./shared";
export function WallPage() {
  const { data } = useSuspenseQuery(teamOptions);
  const t = useT();
  const [tab, setTab] = useState("news");
  const [open, setOpen] = useState(false);
  const [image, setImage] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const action = useAction();
  const end = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (tab === "chat") end.current?.scrollIntoView({ block: "nearest" });
  }, [data.messages.length, tab]);
  const posts = data.posts.filter((p) => p.kind === (tab === "gallery" ? "photo" : "announcement"));
  return (
    <>
      <Heading title={t("رختکن تیم", "Teamkabine")} subtitle={t("خبرها، خاطره‌ها و گپ‌های هم‌تیمی‌ها.", "Neuigkeiten, Erinnerungen und Gespräche im Team.")}>
        {tab !== "chat" && (tab === "gallery" || data.me.role === "admin") && (
          <Button
            onClick={() => {
              setImage(null);
              setOpen(true);
              action.reset();
            }}
          >
            <Plus />
            {tab === "gallery" ? t("عکس تازه", "Neues Foto") : t("اطلاعیه تازه", "Neue Mitteilung")}
          </Button>
        )}
      </Heading>
      <div className="filter-tabs">
        <Button
          variant="ghost"
          className={tab === "news" ? "active" : ""}
          onClick={() => setTab("news")}
        >
          <Megaphone />
          {t("اطلاعیه‌ها", "Mitteilungen")}
        </Button>
        <Button
          variant="ghost"
          className={tab === "gallery" ? "active" : ""}
          onClick={() => setTab("gallery")}
        >
          <Images />
          {t("گالری عکس", "Fotogalerie")}
        </Button>
        <Button
          variant="ghost"
          className={tab === "chat" ? "active" : ""}
          onClick={() => setTab("chat")}
        >
          <MessagesSquare />
          {t("گفتگوی تیم", "Teamchat")}
        </Button>
      </div>
      {tab === "news" ? (
        <>
          {posts.map((p) => (
            <article className="announcement" key={p.id}>
              <div className="flex items-center gap-2 mb-3">
                <Avatar member={data.members.find((m) => m.id === p.user_id)} />
                <div>
                  <h3>{data.members.find((m) => m.id === p.user_id)?.full_name}</h3>
                  <span className="tag">{t("اطلاعیه سنجاق‌شده", "Angeheftete Mitteilung")}</span>
                </div>
              </div>
              <p>{p.body}</p>
              <small>
                {dateFa(p.created_at)} · {timeFa(p.created_at)}
              </small>
            </article>
          ))}
          {!posts.length && (
            <div className="panel">
              <Empty text={t("خبرهای مهم تیم اینجا سنجاق می‌شوند.", "Wichtige Teammitteilungen werden hier angeheftet.")} icon={<Megaphone />} />
            </div>
          )}
        </>
      ) : tab === "gallery" ? (
        <>
          <div className="gallery-grid">
            {posts.map((p) => (
              <article className="photo-card" key={p.id}>
                {p.image_url && <img src={p.image_url} alt={p.body} />}
                <div className="photo-body">
                  <div className="flex items-center gap-2">
                    <Avatar member={data.members.find((m) => m.id === p.user_id)} />
                    <div className="list-row-body">
                      <strong>{data.members.find((m) => m.id === p.user_id)?.full_name}</strong>
                      <small>{dateFa(p.created_at)}</small>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={t("پسندیدن عکس", "Foto gefällt mir")}
                      disabled={action.isPending}
                      className={
                        p.likes.some((l) => l.user_id === data.me.id) ? "text-primary" : ""
                      }
                      onClick={() => action.mutate({ action: "like", id: p.id })}
                    >
                      <Heart
                        fill={
                          p.likes.some((l) => l.user_id === data.me.id) ? "currentColor" : "none"
                        }
                      />
                      {fa(p.likes.length)}
                    </Button>
                  </div>
                  <p className="photo-caption">{p.body}</p>
                </div>
              </article>
            ))}
          </div>
          {!posts.length && (
            <div className="panel">
              <Empty text={t("اولین خاطره تصویری تیم را تو ثبت کن.", "Teile das erste gemeinsame Teamerlebnis als Foto.")} icon={<Camera />} />
            </div>
          )}
          <ActionError error={action.error} />
        </>
      ) : (
        <div className="chat-panel">
          <div className="chat-header">
            <div className="stat-icon">
              <MessagesSquare />
            </div>
            <div>
              <strong>{t("گفتگوی Footballfans", "Footballfans-Teamchat")}</strong>
              <small>
                <span className="live-dot" />
                {fa(data.members.filter((m) => m.status === "approved").length)} {t("هم‌تیمی", "Teammitglieder")}
              </small>
            </div>
          </div>
          <div className="chat-messages" ref={messagesRef}>
            {data.messages.map((m) => (
              <div key={m.id} className={`chat-message${m.user_id === data.me.id ? " own" : ""}`}>
                <Avatar member={data.members.find((u) => u.id === m.user_id)} />
                <div className="message-bubble">
                  <strong>{data.members.find((u) => u.id === m.user_id)?.full_name}</strong>
                  <p>{m.body}</p>
                  <time>
                    {dateFa(m.created_at)} · {timeFa(m.created_at)}
                  </time>
                </div>
              </div>
            ))}
            {!data.messages.length && (
              <Empty text={t("یک سلام، شروع یک گفتگوی خوب است.", "Ein Hallo ist der Anfang eines guten Gesprächs.")} icon={<MessagesSquare />} />
            )}
            <div ref={end} />
          </div>
          <ActionError error={action.error} />
          <form
            className="chat-input"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!body.trim()) return;
              await action
                .mutateAsync({ action: "message", body: body.trim() })
                .then(() => setBody(""))
                .catch(() => {});
            }}
          >
            <input
              aria-label={t("پیام شما", "Deine Nachricht")}
              placeholder={t("برای هم‌تیمی‌ها بنویس…", "Schreibe deinem Team …")}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={1000}
            />
            <Button
              size="icon"
              type="submit"
              disabled={!body.trim() || action.isPending}
              aria-label={t("ارسال پیام", "Nachricht senden")}
            >
              <Send />
            </Button>
          </form>
        </div>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={tab === "gallery" ? t("یک خاطره تازه", "Eine neue Erinnerung") : t("اطلاعیه تیم", "Teammitteilung")}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            await action
              .mutateAsync({
                action: "post",
                kind: tab === "gallery" ? "photo" : "announcement",
                body: String(f.get("body")),
                image_path: image,
              })
              .then(() => setOpen(false))
              .catch(() => {});
          }}
        >
          {tab === "gallery" && <UploadField onUpload={(path) => setImage(path)} />}
          <Field label={tab === "gallery" ? t("شرح عکس", "Bildbeschreibung") : t("متن اطلاعیه", "Mitteilungstext")}>
            <textarea
              name="body"
              aria-label={tab === "gallery" ? t("شرح عکس", "Bildbeschreibung") : t("متن اطلاعیه", "Mitteilungstext")}
              required
              maxLength={2000}
              placeholder={tab === "gallery" ? t("از این بازی برامون بنویس…", "Schreibe etwas über dieses Spiel …") : t("خبر تازه تیم…", "Neuigkeiten für das Team …")}
            />
          </Field>
          <ActionError error={action.error} />
          <Button
            type="submit"
            className="submit"
            disabled={action.isPending || (tab === "gallery" && !image)}
          >
            <Plus />
            {t("انتشار", "Veröffentlichen")} {tab === "gallery" ? t("عکس", "Foto") : t("اطلاعیه", "Mitteilung")}
          </Button>
        </form>
      </Modal>
    </>
  );
}
