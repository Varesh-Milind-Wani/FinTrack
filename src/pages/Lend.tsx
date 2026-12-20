import { useMemo, useState } from "react";
import { Banknote, Check, Pencil, Plus, RotateCcw, Search, Trash2, TriangleAlert, X } from "lucide-react";
import type { LendRecord, UserAccount } from "../types/finance";
import { formatCurrency } from "../utils/money";
import { useAppDialog } from "../components/AppDialog";

interface Props {
  user: UserAccount;
  onSave: (user: UserAccount) => void;
}

type LendForm = {
  borrower: string;
  amount: string;
  date: string;
  dueDate: string;
  note: string;
};

const EMPTY_LENDS: LendRecord[] = [];
const todayKey = () => new Date().toISOString().slice(0, 10);
const blankForm = (): LendForm => ({
  borrower: "",
  amount: "",
  date: todayKey(),
  dueDate: "",
  note: "",
});
const dateLabel = (value?: string) =>
  value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";

const Lend = ({ user, onSave }: Props) => {
  const { confirm } = useAppDialog();
  const lends = user.lends ?? EMPTY_LENDS;
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<LendRecord | null>(null);
  const [form, setForm] = useState<LendForm>(blankForm);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "returned">("all");

  const fmt = (value: number) => formatCurrency(value, user.currency);

  const summary = useMemo(() => {
    return lends.reduce(
      (totals, lend) => {
        totals.total += lend.amount;
        if (lend.status === "returned") totals.returned += lend.amount;
        else totals.pending += lend.amount;
        return totals;
      },
      { total: 0, pending: 0, returned: 0 },
    );
  }, [lends]);

  const overdueCount = useMemo(
    () => lends.filter((lend) => lend.status === "pending" && lend.dueDate && lend.dueDate.slice(0, 10) < todayKey()).length,
    [lends],
  );

  const visibleLends = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...lends]
      .filter((lend) => statusFilter === "all" || lend.status === statusFilter)
      .filter((lend) => !query || [lend.borrower, lend.note, lend.date, lend.dueDate ?? "", String(lend.amount)].join(" ").toLowerCase().includes(query))
      .sort((left, right) => right.date.localeCompare(left.date));
  }, [lends, search, statusFilter]);

  const openAdd = () => {
    setEditing(null);
    setForm(blankForm());
    setModalOpen(true);
  };

  const openEdit = (lend: LendRecord) => {
    setEditing(lend);
    setForm({
      borrower: lend.borrower,
      amount: String(lend.amount),
      date: lend.date.slice(0, 10),
      dueDate: lend.dueDate?.slice(0, 10) ?? "",
      note: lend.note,
    });
    setModalOpen(true);
  };

  const save = () => {
    const amount = Number(form.amount);
    if (!form.borrower.trim() || !Number.isFinite(amount) || amount <= 0 || !form.date) return;
    const base = {
      borrower: form.borrower.trim(),
      amount,
      date: form.date,
      dueDate: form.dueDate || undefined,
      note: form.note.trim(),
    };
    const next = editing
      ? lends.map((lend) => (lend.id === editing.id ? { ...lend, ...base } : lend))
      : [{ ...base, id: crypto.randomUUID(), status: "pending" as const }, ...lends];
    onSave({ ...user, lends: next });
    setModalOpen(false);
  };

  const toggleReturned = (lend: LendRecord) => {
    const next = lends.map((item) =>
      item.id === lend.id
        ? { ...item, status: item.status === "returned" ? ("pending" as const) : ("returned" as const), returnedDate: item.status === "returned" ? undefined : todayKey() }
        : item,
    );
    onSave({ ...user, lends: next });
  };

  const remove = async (lend: LendRecord) => {
    if (await confirm(`Delete the loan to ${lend.borrower}?`, "Delete lend record")) {
      onSave({ ...user, lends: lends.filter((item) => item.id !== lend.id) });
    }
  };

  return (
    <div className="page-content lend-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">PERSONAL FINANCE</span>
          <h1>Lend</h1>
          <p>Track money you lend to people, and see what is still to come back.</p>
        </div>
        <div className="heading-actions">
          <button type="button" className="primary-button" onClick={openAdd}>
            <Plus size={16} /> Add lend
          </button>
        </div>
      </div>

      <div className="stats-grid-three expense-summary-grid lend-summary-grid" style={{ marginBottom: 24 }}>
        <div className="stat-card">
          <div className="stat-card-top"><div className="stat-icon blue"><Banknote size={19} /></div><span>Total lent</span></div>
          <div className="stat-value">{fmt(summary.total)}</div>
          <div className="stat-trend neutral">All money given to people</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-top"><div className="stat-icon cost"><Banknote size={19} /></div><span>Not returned</span></div>
          <div className="stat-value cost">{fmt(summary.pending)}</div>
          <div className="stat-trend neutral">
            {overdueCount > 0 ? `${overdueCount} past the due date` : "Still open"}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-card-top"><div className="stat-icon profit"><Check size={19} /></div><span>Returned</span></div>
          <div className="stat-value positive">{fmt(summary.returned)}</div>
          <div className="stat-trend neutral">Already paid back</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-top"><div className="stat-icon blue"><Banknote size={19} /></div><span>Records</span></div>
          <div className="stat-value">{lends.length}</div>
          <div className="stat-trend neutral">Lend entries saved</div>
        </div>
      </div>

      <section className="lend-panel" aria-label="Lend records">
        <div className="lend-toolbar">
          <label className="lend-search">
            <Search size={15} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by person, note, or amount"
              aria-label="Search lend records"
            />
          </label>
          <div className="lend-status-filter" role="group" aria-label="Filter by status">
            {(["all", "pending", "returned"] as const).map((value) => (
              <button
                key={value}
                type="button"
                className={statusFilter === value ? "active" : ""}
                onClick={() => setStatusFilter(value)}
              >
                {value === "all" ? "All" : value === "pending" ? "Pending" : "Returned"}
              </button>
            ))}
          </div>
        </div>

        {visibleLends.length === 0 ? (
          <div className="lend-empty">
            <Banknote size={22} />
            <strong>{lends.length ? "No lend records match this view" : "No lends recorded yet"}</strong>
            <p>{lends.length ? "Change the search or status filter." : "Add the first lend to start tracking money you gave to someone."}</p>
            {!lends.length && <button type="button" className="secondary-button" onClick={openAdd}><Plus size={15} /> Add lend</button>}
          </div>
        ) : (
          <div className="lend-list">
            {visibleLends.map((lend) => {
              const overdue = lend.status === "pending" && Boolean(lend.dueDate) && lend.dueDate!.slice(0, 10) < todayKey();
              return (
                <article key={lend.id} className={`lend-row ${lend.status}`}>
                  <div className="lend-row-person">
                    <strong>{lend.borrower}</strong>
                    <span className="lend-row-note">{lend.note || "No note added"}</span>
                  </div>
                  <div className="lend-row-dates">
                    <span><em>Lent</em> {dateLabel(lend.date)}</span>
                    <span><em>Due</em> {dateLabel(lend.dueDate)}</span>
                  </div>
                  <div className="lend-row-side">
                    <strong className="lend-row-amount">{fmt(lend.amount)}</strong>
                    <span className={`lend-badge ${lend.status}${overdue ? " overdue" : ""}`}>
                      {overdue ? <><TriangleAlert size={12} /> Overdue</> : lend.status === "returned" ? "Returned" : "Pending"}
                    </span>
                  </div>
                  <div className="lend-row-actions">
                    <button
                      type="button"
                      className="edit-button"
                      onClick={() => toggleReturned(lend)}
                      title={lend.status === "returned" ? "Mark as pending" : "Mark as returned"}
                      aria-label={lend.status === "returned" ? "Mark as pending" : "Mark as returned"}
                    >
                      {lend.status === "returned" ? <RotateCcw size={15} /> : <Check size={15} />}
                    </button>
                    <button type="button" className="edit-button" onClick={() => openEdit(lend)} title="Edit lend" aria-label="Edit lend">
                      <Pencil size={15} />
                    </button>
                    <button type="button" className="delete-button" onClick={() => void remove(lend)} title="Delete lend" aria-label="Delete lend">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {modalOpen && (
        <div className="modal-overlay" onMouseDown={(event) => event.target === event.currentTarget && setModalOpen(false)}>
          <div className="transaction-modal lend-modal" role="dialog" aria-modal="true" aria-labelledby="lend-dialog-title">
            <div className="modal-header">
              <div>
                <span className="eyebrow">{editing ? "EDIT LEND" : "NEW LEND"}</span>
                <h2 id="lend-dialog-title">{editing ? "Edit lend" : "Add lend"}</h2>
              </div>
              <button type="button" className="close-button" onClick={() => setModalOpen(false)} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div className="form-grid">
                <label>
                  Person
                  <input
                    autoFocus
                    value={form.borrower}
                    onChange={(event) => setForm({ ...form, borrower: event.target.value })}
                    placeholder="Enter the person's name"
                  />
                </label>
                <label>
                  Amount ({user.currency})
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputMode="decimal"
                    value={form.amount}
                    onChange={(event) => setForm({ ...form, amount: event.target.value })}
                    placeholder="0.00"
                  />
                </label>
                <label>
                  Lent on
                  <input type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} />
                </label>
                <label>
                  Due date (optional)
                  <input type="date" value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} />
                </label>
              </div>
              <label className="expense-note">
                Note
                <textarea
                  value={form.note}
                  onChange={(event) => setForm({ ...form, note: event.target.value })}
                  placeholder="Optional details, like why you lent it"
                />
              </label>
            </div>
            <div className="modal-footer">
              <button type="button" className="secondary-button" onClick={() => setModalOpen(false)}>Cancel</button>
              <button
                type="button"
                className="primary-button"
                onClick={save}
                disabled={!form.borrower.trim() || !form.amount || Number(form.amount) <= 0}
              >
                {editing ? "Save changes" : "Save lend"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Lend;
