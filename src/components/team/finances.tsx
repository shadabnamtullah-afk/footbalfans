import { useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  Plus,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  Pencil,
  Check,
  ClipboardList,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { teamOptions } from "@/lib/team/queries";
import type { TeamState } from "@/lib/team/functions";
import { fa, money, dateFa } from "@/lib/team/rules";
import { Heading, Modal, Field, useAction, ActionError, SaveButton, Avatar, Empty } from "./shared";
type Transaction = TeamState["transactions"][number];
export function BudgetPage() {
  const { data } = useSuspenseQuery(teamOptions);
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Transaction>();
  const action = useAction();
  const rows = data.transactions.filter((t) => filter === "all" || filter === t.kind);
  return (
    <>
      <Heading title="بودجه و صندوق تیم" subtitle="حساب‌وکتاب روشن، خیال همه راحت.">
        {data.me.role === "admin" && (
          <Button
            onClick={() => {
              setEditing(undefined);
              setOpen(true);
              action.reset();
            }}
          >
            <Plus />
            ثبت تراکنش
          </Button>
        )}
      </Heading>
      <div className="balance-banner">
        <div>
          <p>موجودی صندوق تیم</p>
          <h2>
            {fa(data.summary.balance)} <small>تومان</small>
          </h2>
        </div>
        <div className="balance-breakdown">
          <div>
            <p>مجموع واریزی‌ها</p>
            <strong>{money(data.summary.income)}</strong>
          </div>
          <div>
            <p>مجموع هزینه‌ها</p>
            <strong>{money(data.summary.expense)}</strong>
          </div>
        </div>
      </div>
      <div className="filter-tabs">
        {[
          { id: "all", label: "همه تراکنش‌ها" },
          { id: "income", label: "واریزی‌ها" },
          { id: "expense", label: "هزینه‌ها" },
        ].map((t) => (
          <Button
            key={t.id}
            variant="ghost"
            className={filter === t.id ? "active" : ""}
            onClick={() => setFilter(t.id)}
          >
            {t.label}
          </Button>
        ))}
      </div>
      <div className="panel ledger-wrap">
        {rows.length ? (
          <table className="ledger">
            <thead>
              <tr>
                <th>شرح تراکنش</th>
                <th>عضو تیم</th>
                <th>تاریخ</th>
                <th>مبلغ</th>
                {data.me.role === "admin" && <th />}
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id}>
                  <td>
                    <span className="flex items-center gap-2">
                      {t.kind === "income" ? (
                        <ArrowDownLeft size={16} className="income" />
                      ) : (
                        <ArrowUpRight size={16} className="expense" />
                      )}
                      {t.description}
                    </span>
                  </td>
                  <td>
                    {data.members.find((m) => m.id === t.member_id)?.full_name ?? "هزینه تیم"}
                  </td>
                  <td>{dateFa(t.occurred_at)}</td>
                  <td className={t.kind === "income" ? "income" : "expense"}>
                    {t.kind === "income" ? "+" : "−"} {money(t.amount)}
                  </td>
                  {data.me.role === "admin" && (
                    <td>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="ویرایش تراکنش"
                        aria-label="ویرایش تراکنش"
                        onClick={() => {
                          setEditing(t);
                          setOpen(true);
                          action.reset();
                        }}
                      >
                        <Pencil />
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty text="هنوز تراکنشی در این بخش ثبت نشده است." icon={<Wallet />} />
        )}
      </div>
      {data.transactions.length === 500 && (
        <p className="bottom-caption">۵۰۰ تراکنش آخر نمایش داده می‌شود.</p>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? "ویرایش تراکنش" : "ثبت تراکنش"}
      >
        <form
          key={editing?.id ?? "new"}
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            await action
              .mutateAsync({
                action: "transaction",
                ...(editing ? { id: editing.id } : {}),
                kind: f.get("kind") === "income" ? "income" : "expense",
                amount: Number(f.get("amount")),
                description: String(f.get("description")),
                member_id: String(f.get("member")) || null,
                occurred_at: String(f.get("date")),
              })
              .then(() => setOpen(false))
              .catch(() => {});
          }}
        >
          <Field label="نوع تراکنش">
            <select name="kind" aria-label="نوع تراکنش" defaultValue={editing?.kind ?? "income"}>
              <option value="income">واریزی به صندوق</option>
              <option value="expense">هزینه تیم</option>
            </select>
          </Field>
          <Field label="شرح تراکنش">
            <input
              name="description"
              aria-label="شرح تراکنش"
              placeholder="مثلاً هزینه اجاره سالن"
              defaultValue={editing?.description}
              required
              maxLength={300}
            />
          </Field>
          <Field label="مبلغ (تومان)">
            <input
              name="amount"
              aria-label="مبلغ"
              type="number"
              min={1}
              max={1000000000}
              defaultValue={editing?.amount}
              required
            />
          </Field>
          <Field label="پرداخت‌کننده" help="برای واریزی، انتخاب عضو الزامی است.">
            <select name="member" aria-label="پرداخت‌کننده" defaultValue={editing?.member_id ?? ""}>
              <option value="">هزینه عمومی تیم</option>
              {data.members
                .filter((m) => m.status === "approved")
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="تاریخ">
            <input
              name="date"
              aria-label="تاریخ تراکنش"
              type="date"
              defaultValue={editing?.occurred_at ?? new Date().toISOString().slice(0, 10)}
              required
            />
          </Field>
          <ActionError error={action.error} />
          <SaveButton pending={action.isPending} label="ذخیره تراکنش" />
        </form>
      </Modal>
    </>
  );
}
export function TasksPage() {
  const { data } = useSuspenseQuery(teamOptions);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("all");
  const action = useAction();
  const rows = data.tasks.filter((t) =>
    filter === "mine" ? t.user_id === data.me.id : filter === "done" ? t.completed : !t.completed,
  );
  return (
    <>
      <Heading title="تقسیم کارهای تیم" subtitle="با یک کار کوچک، بازی بهتری می‌سازیم.">
        {data.me.role === "admin" && (
          <Button
            onClick={() => {
              setOpen(true);
              action.reset();
            }}
          >
            <Plus />
            مسئولیت تازه
          </Button>
        )}
      </Heading>
      <div className="filter-tabs">
        {[
          { id: "all", label: "کارهای پیش رو" },
          { id: "mine", label: "کارهای من" },
          { id: "done", label: "انجام‌شده‌ها" },
        ].map((t) => (
          <Button
            key={t.id}
            variant="ghost"
            className={filter === t.id ? "active" : ""}
            onClick={() => setFilter(t.id)}
          >
            {t.label}
          </Button>
        ))}
      </div>
      <ActionError error={action.error} />
      <div className="panel">
        {rows.map((t) => (
          <div className="list-row" key={t.id}>
            <span className={`task-check${t.completed ? " done" : ""}`}>
              {t.completed && <Check size={14} />}
            </span>
            <Avatar member={data.members.find((m) => m.id === t.user_id)} />
            <div className="list-row-body">
              <strong>{t.title}</strong>
              <small>
                {data.members.find((m) => m.id === t.user_id)?.full_name} · تا {dateFa(t.due_date)}
              </small>
            </div>
            {t.completed ? (
              <span className="tag">انجام شد</span>
            ) : t.user_id === data.me.id ? (
              <Button
                variant="outline"
                size="sm"
                disabled={action.isPending}
                onClick={() => action.mutate({ action: "complete", id: t.id })}
              >
                <Check />
                انجام دادم
              </Button>
            ) : (
              <span className={`tag${new Date(t.due_date) < new Date() ? " danger" : " muted"}`}>
                {new Date(t.due_date) < new Date() ? "سررسید گذشته" : "در انتظار انجام"}
              </span>
            )}
          </div>
        ))}
        {!rows.length && (
          <Empty text="کاری در این بخش نیست؛ خسته نباشی، هم‌تیمی!" icon={<ClipboardList />} />
        )}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="مسئولیت تازه">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            await action
              .mutateAsync({
                action: "task",
                title: String(f.get("title")),
                user_id: String(f.get("member")),
                due_date: String(f.get("date")),
              })
              .then(() => setOpen(false))
              .catch(() => {});
          }}
        >
          <Field label="عنوان مسئولیت">
            <input
              name="title"
              aria-label="عنوان مسئولیت"
              list="task-ideas"
              placeholder="مثلاً رزرو سالن"
              required
              maxLength={200}
            />
            <datalist id="task-ideas">
              {["رزرو سالن", "آوردن توپ و کاور", "جمع‌آوری پول", "شستن پیراهن‌ها"].map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </Field>
          <Field label="هم‌تیمی مسئول">
            <select name="member" aria-label="هم‌تیمی مسئول" required>
              {data.members
                .filter((m) => m.status === "approved")
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="مهلت انجام">
            <input name="date" aria-label="مهلت انجام" type="date" required />
          </Field>
          <ActionError error={action.error} />
          <SaveButton pending={action.isPending} label="ثبت مسئولیت" />
        </form>
      </Modal>
    </>
  );
}
