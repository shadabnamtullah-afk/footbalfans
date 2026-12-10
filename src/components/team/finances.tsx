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
import { useT } from "@/lib/team/i18n";
import { Heading, Modal, Field, useAction, ActionError, SaveButton, Avatar, Empty } from "./shared";
type Transaction = TeamState["transactions"][number];
export function BudgetPage() {
  const { data } = useSuspenseQuery(teamOptions);
  const t = useT();
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Transaction>();
  const action = useAction();
  const rows = data.transactions.filter((t) => filter === "all" || filter === t.kind);
  return (
    <>
      <Heading title={t("بودجه و صندوق تیم", "Teamkasse")} subtitle={t("حساب‌وکتاب روشن، خیال همه راحت.", "Transparente Finanzen sorgen für ein gutes Gefühl.")}>
        {data.me.role === "admin" && (
          <Button
            onClick={() => {
              setEditing(undefined);
              setOpen(true);
              action.reset();
            }}
          >
            <Plus />
            {t("ثبت تراکنش", "Buchung erfassen")}
          </Button>
        )}
      </Heading>
      <div className="balance-banner">
        <div>
          <p>{t("موجودی صندوق تیم", "Kassenstand")}</p>
          <h2>
            {fa(data.summary.balance)} <small>€</small>
          </h2>
        </div>
        <div className="balance-breakdown">
          <div>
            <p>{t("مجموع واریزی‌ها", "Einnahmen gesamt")}</p>
            <strong>{money(data.summary.income)}</strong>
          </div>
          <div>
            <p>{t("مجموع هزینه‌ها", "Ausgaben gesamt")}</p>
            <strong>{money(data.summary.expense)}</strong>
          </div>
        </div>
      </div>
      <div className="filter-tabs">
        {[
          { id: "all", label: t("همه تراکنش‌ها", "Alle Buchungen") },
          { id: "income", label: t("واریزی‌ها", "Einnahmen") },
          { id: "expense", label: t("هزینه‌ها", "Ausgaben") },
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
                <th>{t("شرح تراکنش", "Beschreibung")}</th>
                <th>{t("عضو تیم", "Teammitglied")}</th>
                <th>{t("تاریخ", "Datum")}</th>
                <th>{t("مبلغ", "Betrag")}</th>
                {data.me.role === "admin" && <th />}
              </tr>
            </thead>
            <tbody>
              {rows.map((transaction) => (
                <tr key={transaction.id}>
                  <td>
                    <span className="flex items-center gap-2">
                      {transaction.kind === "income" ? (
                        <ArrowDownLeft size={16} className="income" />
                      ) : (
                        <ArrowUpRight size={16} className="expense" />
                      )}
                      {transaction.description}
                    </span>
                  </td>
                  <td>
                    {data.members.find((m) => m.id === transaction.member_id)?.full_name ?? t("هزینه تیم", "Teamkosten")}
                  </td>
                  <td>{dateFa(transaction.occurred_at)}</td>
                  <td className={transaction.kind === "income" ? "income" : "expense"}>
                    {transaction.kind === "income" ? "+" : "−"} {money(transaction.amount)}
                  </td>
                  {data.me.role === "admin" && (
                    <td>
                      <Button
                        variant="ghost"
                        size="icon"
                        title={t("ویرایش تراکنش", "Buchung bearbeiten")}
                        aria-label={t("ویرایش تراکنش", "Buchung bearbeiten")}
                        onClick={() => {
                          setEditing(transaction);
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
          <Empty text={t("هنوز تراکنشی در این بخش ثبت نشده است.", "Für diesen Bereich gibt es noch keine Buchungen.")} icon={<Wallet />} />
        )}
      </div>
      {data.transactions.length === 500 && (
        <p className="bottom-caption">{t("۵۰۰ تراکنش آخر نمایش داده می‌شود.", "Die letzten 500 Buchungen werden angezeigt.")}</p>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? t("ویرایش تراکنش", "Buchung bearbeiten") : t("ثبت تراکنش", "Buchung erfassen")}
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
          <Field label={t("نوع تراکنش", "Buchungsart")}>
            <select name="kind" aria-label={t("نوع تراکنش", "Buchungsart")} defaultValue={editing?.kind ?? "income"}>
              <option value="income">{t("واریزی به صندوق", "Einzahlung")}</option>
              <option value="expense">{t("هزینه تیم", "Teamkosten")}</option>
            </select>
          </Field>
          <Field label={t("شرح تراکنش", "Beschreibung")}>
            <input
              name="description"
              aria-label={t("شرح تراکنش", "Beschreibung")}
              placeholder={t("مثلاً هزینه اجاره سالن", "z. B. Hallenmiete")}
              defaultValue={editing?.description}
              required
              maxLength={300}
            />
          </Field>
          <Field label={t("مبلغ (€)", "Betrag (€)")}>
            <input
              name="amount"
              aria-label={t("مبلغ", "Betrag")}
              type="number"
              min={1}
              max={1000000000}
              defaultValue={editing?.amount}
              required
            />
          </Field>
          <Field label={t("پرداخت‌کننده", "Zahlende Person")} help={t("برای واریزی، انتخاب عضو الزامی است.", "Für eine Einzahlung muss ein Mitglied ausgewählt werden.")}>
            <select name="member" aria-label={t("پرداخت‌کننده", "Zahlende Person")} defaultValue={editing?.member_id ?? ""}>
              <option value="">{t("هزینه عمومی تیم", "Allgemeine Teamkosten")}</option>
              {data.members
                .filter((m) => m.status === "approved")
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label={t("تاریخ", "Datum")}>
            <input
              name="date"
              aria-label={t("تاریخ تراکنش", "Buchungsdatum")}
              type="date"
              defaultValue={editing?.occurred_at ?? new Date().toISOString().slice(0, 10)}
              required
            />
          </Field>
          <ActionError error={action.error} />
          <SaveButton pending={action.isPending} label={t("ذخیره تراکنش", "Buchung speichern")} />
        </form>
      </Modal>
    </>
  );
}
export function TasksPage() {
  const { data } = useSuspenseQuery(teamOptions);
  const t = useT();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("all");
  const action = useAction();
  const teamTasks = data.teamTasks.filter((task) =>
    filter === "mine"
      ? task.assignee_ids.includes(data.me.id) && task.status !== "done"
      : filter === "done"
        ? task.status === "done"
        : task.status !== "done",
  );
  const legacyTasks = data.tasks.filter((task) =>
    filter === "mine"
      ? task.user_id === data.me.id && !task.completed
      : filter === "done"
        ? task.completed
        : !task.completed,
  );
  const approvedMembers = data.members.filter((member) => member.status === "approved");
  return (
    <>
      <Heading title={t("تقسیم کارهای تیم", "Teamaufgaben")} subtitle={t("با یک کار کوچک، بازی بهتری می‌سازیم.", "Mit kleinen Aufgaben machen wir jedes Spiel besser.")}>
        {data.me.role === "admin" && (
          <Button
            onClick={() => {
              setOpen(true);
              action.reset();
            }}
          >
            <Plus />
            {t("مسئولیت تازه", "Aufgabe erstellen")}
          </Button>
        )}
      </Heading>
      <div className="filter-tabs">
        {[
          { id: "all", label: t("کارهای پیش رو", "Offene Aufgaben") },
          { id: "mine", label: t("کارهای من", "Meine Aufgaben") },
          { id: "done", label: t("انجام‌شده‌ها", "Erledigt") },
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
        {teamTasks.map((task) => {
          const assignees = task.assignee_ids
            .map((id) => data.members.find((member) => member.id === id))
            .filter((member) => member !== undefined);
          const assignedToMe = task.assignee_ids.includes(data.me.id);
          const done = task.status === "done";
          return (
            <div className="list-row" key={task.id}>
              <span className={`task-check${done ? " done" : ""}`}>{done && <Check size={14} />}</span>
              <Avatar member={assignees[0]} />
              <div className="list-row-body">
                <strong>{task.title}</strong>
                <small>
                  {assignees.map((member) => member.full_name).join(", ") || t("عضو نامشخص", "Unbekanntes Mitglied")}
                  {task.match_id && ` · ${t("بازی مرتبط", "Zugehöriges Spiel")}`}
                </small>
              </div>
              {done ? (
                <span className="tag">{t("انجام شد", "Erledigt")}</span>
              ) : assignedToMe || data.me.role === "admin" ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={action.isPending}
                  onClick={() => action.mutate({ action: "teamTaskStatus", id: task.id, status: "done" })}
                >
                  <Check />
                  {t("انجام دادم", "Erledigt")}
                </Button>
              ) : (
                <span className="tag muted">{t("در انتظار انجام", "Ausstehend")}</span>
              )}
            </div>
          );
        })}
        {!teamTasks.length && !legacyTasks.length && (
          <Empty text={t("کاری در این بخش نیست؛ خسته نباشی، هم‌تیمی!", "Keine offenen Aufgaben. Danke für deinen Einsatz, Teammitglied!")} icon={<ClipboardList />} />
        )}
        {legacyTasks.map((task) => (
          <div className="list-row" key={`legacy-${task.id}`}>
            <span className={`task-check${task.completed ? " done" : ""}`}>
              {task.completed && <Check size={14} />}
            </span>
            <Avatar member={data.members.find((member) => member.id === task.user_id)} />
            <div className="list-row-body">
              <strong>{task.title}</strong>
              <small>
                {data.members.find((member) => member.id === task.user_id)?.full_name} · {t("مهلت", "Fällig am")} {dateFa(task.due_date)}
              </small>
            </div>
            {task.completed ? (
              <span className="tag">{t("انجام شد", "Erledigt")}</span>
            ) : task.user_id === data.me.id ? (
              <Button
                variant="outline"
                size="sm"
                disabled={action.isPending}
                onClick={() => action.mutate({ action: "complete", id: task.id })}
              >
                <Check />
                {t("انجام دادم", "Erledigt")}
              </Button>
            ) : (
              <span className={`tag${new Date(task.due_date) < new Date() ? " danger" : " muted"}`}>
                {new Date(task.due_date) < new Date() ? t("سررسید گذشته", "Überfällig") : t("در انتظار انجام", "Ausstehend")}
              </span>
            )}
          </div>
        ))}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={t("مسئولیت تازه", "Aufgabe erstellen")}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            await action
              .mutateAsync({
                action: "teamTask",
                title: String(f.get("title")),
                assignee_ids: [String(f.get("member"))],
                match_id: null,
              })
              .then(() => setOpen(false))
              .catch(() => {});
          }}
        >
          <Field label={t("عنوان مسئولیت", "Aufgabentitel")}>
            <input
              name="title"
              aria-label={t("عنوان مسئولیت", "Aufgabentitel")}
              placeholder={t("مثلاً رزرو سالن", "z. B. Sporthalle buchen")}
              required
              maxLength={200}
            />
          </Field>
          <Field label={t("هم‌تیمی مسئول", "Zuständiges Teammitglied")}>
            <select name="member" aria-label={t("هم‌تیمی مسئول", "Zuständiges Teammitglied")} defaultValue="" required>
              <option value="" disabled>
                {t("عضو را انتخاب کنید", "Mitglied auswählen")}
              </option>
              {approvedMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
            </select>
          </Field>
          <ActionError error={action.error} />
          <SaveButton pending={action.isPending} label={t("ثبت مسئولیت", "Aufgabe zuweisen")} />
        </form>
      </Modal>
    </>
  );
}
