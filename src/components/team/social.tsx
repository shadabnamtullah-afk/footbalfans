import { useEffect, useRef, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Camera, Plus, Heart, Send, MessagesSquare, Megaphone, Images } from "lucide-react";
import { Button } from "@/components/ui/button";
import { teamOptions } from "@/lib/team/queries";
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
      <Heading title="رختکن تیم" subtitle="خبرها، خاطره‌ها و گپ‌های هم‌تیمی‌ها.">
        {tab !== "chat" && (tab === "gallery" || data.me.role === "admin") && (
          <Button
            onClick={() => {
              setImage(null);
              setOpen(true);
              action.reset();
            }}
          >
            <Plus />
            {tab === "gallery" ? "عکس تازه" : "اطلاعیه تازه"}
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
          اطلاعیه‌ها
        </Button>
        <Button
          variant="ghost"
          className={tab === "gallery" ? "active" : ""}
          onClick={() => setTab("gallery")}
        >
          <Images />
          گالری عکس
        </Button>
        <Button
          variant="ghost"
          className={tab === "chat" ? "active" : ""}
          onClick={() => setTab("chat")}
        >
          <MessagesSquare />
          گفتگوی تیم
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
                  <span className="tag">اطلاعیه سنجاق‌شده</span>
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
              <Empty text="خبرهای مهم تیم اینجا سنجاق می‌شوند." icon={<Megaphone />} />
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
                      aria-label="پسندیدن عکس"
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
              <Empty text="اولین خاطره تصویری تیم را تو ثبت کن." icon={<Camera />} />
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
              <strong>گفتگوی Footballfans</strong>
              <small>
                <span className="live-dot" />
                {fa(data.members.filter((m) => m.status === "approved").length)} هم‌تیمی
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
              <Empty text="یک سلام، شروع یک گفتگوی خوب است." icon={<MessagesSquare />} />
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
              aria-label="پیام شما"
              placeholder="برای هم‌تیمی‌ها بنویس…"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={1000}
            />
            <Button
              size="icon"
              type="submit"
              disabled={!body.trim() || action.isPending}
              aria-label="ارسال پیام"
            >
              <Send />
            </Button>
          </form>
        </div>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={tab === "gallery" ? "یک خاطره تازه" : "اطلاعیه تیم"}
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
          <Field label={tab === "gallery" ? "شرح عکس" : "متن اطلاعیه"}>
            <textarea
              name="body"
              aria-label={tab === "gallery" ? "شرح عکس" : "متن اطلاعیه"}
              required
              maxLength={2000}
              placeholder={tab === "gallery" ? "از این بازی برامون بنویس…" : "خبر تازه تیم…"}
            />
          </Field>
          <ActionError error={action.error} />
          <Button
            type="submit"
            className="submit"
            disabled={action.isPending || (tab === "gallery" && !image)}
          >
            <Plus />
            انتشار {tab === "gallery" ? "عکس" : "اطلاعیه"}
          </Button>
        </form>
      </Modal>
    </>
  );
}
