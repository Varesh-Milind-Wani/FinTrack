import { useMemo, useState } from "react";
import { Check, CheckCircle2, CircleDollarSign, HandCoins, Pencil, Plus, RotateCcw, Search, Trash2, Wallet, X } from "lucide-react";
import type { Lending, LendingStatus, UserAccount } from "../types/finance";
import { formatCurrency } from "../utils/money";
import { getAuthoritativeBalance, getOutstandingLending } from "../utils/balance";
import { useAppDialog } from "../components/AppDialog";

interface Props {
  user: UserAccount;
  onSave: (user: UserAccount) => void;
}

type LendForm = {
  person: string;
  amount: string;
  date: string;
  dueDate: string;
  note: string;
  status: LendingStatus;
};

const EMPTY_LENDS: Lending[] = [];
const todayKey = () => new Date().toISOString().slice(0, 10);

const blank = (): LendForm => ({
  person: "",
  amount: "",
  date: todayKey(),
  dueDate: "",
  note: "",
  status: "pending",
});

const formatDay = (value?: string) => value
  ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
  : "—";

const Lend = ({ user, onSave }: Props) => {
  const { confirm } = useAppDialog();
  const lendings = user.lendings ?? EMPTY_LENDS;
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | LendingStatus>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Lending | null>(null);
  const [form, setForm] = useState<LendForm>(blank);
  const fmt = (value: number) => formatCurrency(value, user.currency);

  const summary = useMemo(() => {
    return lendings.reduce((totals, entry) => {
      if (!Number.isFinite(entry.amount)) return totals;
      totals.total += entry.amount;
      if (entry.status === "returned") totals.returned += entry.amount;
      else totals.pending += entry.amount;
      return totals;
    }, { total: 0, pending: 0, returned: 0 });
  }, [lendings]);

  const outstanding = getOutstandingLending(user);
  const availableBalance = getAuthoritativeBalance(user);

  const visibleLends = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return [...lendings]
      .filter((entry) => filter === "all" || entry.status === filter)
      .filter((entry) => !query || [entry.person, entry.note, entry.date, entry.dueDate ?? "", String(entry.amount)]
        .join(" ").toLocaleLowerCase().includes(query))
      .sort((left, right) => (right.date || "").localeCompare(left.date || ""));
  }, [filter, lendings, search]);

  const openAdd = () => {
    setEditing(null);
    setForm(blank());
    setModalOpen(true);
  };

  const openEdit = (entry: Lending) => {
    setEditing(entry);
    setForm({
      person: entry.person,
      amount: String(entry.amount),
      date: entry.date.slice(0, 10) || todayKey(),
      dueDate: entry.dueDate?.slice(0, 10) ?? "",
      note: entry.note,
      status: entry.status,
    });
    setModalOpen(true);
  };

  const save = () => {
    const amount = Number(form.amount);
    if (!form.person.trim() || !Number.isFinite(amount) || amount <= 0 || !form.date) return;
    const record = {
      person: form.person.trim(),
      amount,
      date: form.date,
      dueDate: form.dueDate || undefined,
      note: form.note.trim(),
      status: form.status,
      returnedDate: form.status === "returned" ? (editing?.returnedDate ?? todayKey()) : undefined,
    };
    const next = editing
      ? lendings.map((entry) => entry.id === editing.id ? { ...entry, ...record } : entry)
      : [{ id: crypto.randomUUID(), ...record }, ...lendings];
    onSave({ ...user, lendings: next });
    setModalOpen(false);
  };

  const setStatus = (entry: Lending, status: LendingStatus) => {
    const next = lendings.map((item) => item.id === entry.id
      ? { ...item, status, returnedDate: status === "returned" ? (item.returnedDate ?? todayKey()) : undefined }
      : item);
    onSave({ ...user, lendings: next });
  };

  const remove = async (entry: Lending) => {
    if (await confirm(`Delete the lend to ${entry.person}?`, "Delete lend")) {
      onSave({ ...user, lendings: lendings.filter((item) => item.id !== entry.id) });
    }
  };

  return (
    <div className="page-content lend-page">
      <div className="page-heading expense-page-heading">
        <div>
          <span className="eyebrow">PERSONAL FINANCE</span>
          <h1>Lend</h1>
          <p>Track money you lend to people, and see what is still to come back.</p>
        </div>
        <div className="heading-actions">
          <button className="primary-button" onClick={openAdd}><Plus size={16} /> Add lend</button>
        </div>
      </div>

      <div className="stats-grid lend-summary-grid">
        <div className="stat-card">
          <div className="stat-card-top"><div className="stat-icon blue"><HandCoins size={19} /></div><span>Total lent</span></div>
          <div className="stat-value">{fmt(summary.total)}</div>
          <div className="stat-trend neutral">All money given to people</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-top"><div className="stat-icon cost"><HandCoins size={19} /></div><span>Not returned</span></div>
          <div className={`stat-value ${summary.pending > 0 ? "cost" : ""}`}>{fmt(summary.pending)}</div>
          <div className="stat-trend negative">Removed from available balance while pending</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-top"><div className="stat-icon profit"><CheckCircle2 size={19} /></div><span>Returned</span></div>
          <div className="stat-value positive">{fmt(summary.returned)}</div>
          <div className="stat-trend positive">Added back to available balance</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-top"><div className="stat-icon blue"><Wallet size={19} /></div><span>Available balance</span></div>
          <div className="stat-value">{fmt(availableBalance)}</div>
          <div className="stat-trend neutral">
            {outstanding > 0 ? `${fmt(outstanding)} still out with people · ${lendings.length} ${lendings.length === 1 ? "record" : "records"}` : `All lent money is back · ${lendings.length} ${lendings.length === 1 ? "record" : "records"}`}
          </div>
        </div>
      </div>

      <section className="lend-panel" aria-label="Lend records">
        <div className="lend-toolbar">
          <label className="search-box shared-black-search lend-search">
            <Search size={16} className="search-icon" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by person, note, or amount"
              aria-label="Search lend records"
            />
          </label>
          <div className="lend-filters" role="group" aria-label="Filter lends by status">
            {(["all", "pending", "returned"] as const).map((value) => (
              <button
                key={value}
                type="button"
                className={filter === value ? "active" : ""}
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                {value === "all" ? "All" : value === "pending" ? "Pending" : "Returned"}
              </button>
            ))}
          </div>
        </div>

        {visibleLends.length ? (
          <ul className="lend-list">
            <li className="lend-list-head" aria-hidden="true">
              <span>Person</span>
              <span>Dates</span>
              <span>Amount</span>
              <span>Status</span>
              <span>Actions</span>
            </li>
            {visibleLends.map((entry) => (
              <li className="lend-row" key={entry.id}>
                <div className="lend-person">
                  <strong>{entry.person}</strong>
                  <span>{entry.note || "No note"}</span>
                </div>
                <div className="lend-dates">
                  <span><small>LENT</small>{formatDay(entry.date)}</span>
                  <span><small>DUE</small>{formatDay(entry.dueDate)}</span>
                </div>
                <div className="lend-amount">
                  <strong>{fmt(entry.amount)}</strong>
                </div>
                <div className="lend-status">
                  <span className={`lend-badge ${entry.status}`}>{entry.status === "returned" ? "Returned" : "Pending"}</span>
                </div>
                <div className="lend-actions">
                  <button
                    type="button"
                    className={`lend-toggle ${entry.status === "returned" ? "is-returned" : ""}`}
                    onClick={() => setStatus(entry, entry.status === "returned" ? "pending" : "returned")}
                    aria-label={entry.status === "returned" ? `Mark lend to ${entry.person} as not received` : `Mark lend to ${entry.person} as received`}
                    title={entry.status === "returned" ? "Mark as not received" : "Mark as received"}
                  >
                    {entry.status === "returned" ? <RotateCcw size={15} /> : <Check size={15} />}
                  </button>
                  <button type="button" className="lend-icon-button" onClick={() => openEdit(entry)} aria-label={`Edit lend to ${entry.person}`} title="Edit">
                    <Pencil size={15} />
                  </button>
                  <button type="button" className="lend-icon-button danger" onClick={() => { void remove(entry); }} aria-label={`Delete lend to ${entry.person}`} title="Delete">
                    <Trash2 size={15} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="lend-empty">
            <CircleDollarSign size={20} />
            <div>
              <strong>{lendings.length ? "No lends match your filters" : "No lends yet"}</strong>
              <span>{lendings.length ? "Change the search or status filter to see more records." : "Add your first lend to track money that must come back."}</span>
            </div>
            {lendings.length ? <button type="button" onClick={() => { setSearch(""); setFilter("all"); }}>Clear filters</button> : <button type="button" className="primary-button" onClick={openAdd}><Plus size={15} /> Add lend</button>}
          </div>
        )}

        <p className="lend-note">
          Maths: the available balance goes down by the amount you lend. Mark the lend as received to add the amount back.
        </p>
      </section>

      {modalOpen && (
        <div className="modal-overlay" onMouseDown={(event) => event.target === event.currentTarget && setModalOpen(false)}>
          <div className="transaction-modal expense-modal" role="dialog" aria-modal="true" aria-labelledby="lend-dialog-title">
            <div className="modal-header">
              <div><span className="eyebrow">{editing ? "EDIT LEND" : "NEW LEND"}</span><h2 id="lend-dialog-title">{editing ? "Edit lend" : "Add lend"}</h2></div>
              <button className="close-button" onClick={() => setModalOpen(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <div className="modal-body">
              <div className="form-grid">
                <label>Person<input autoFocus value={form.person} onChange={(event) => setForm({ ...form, person: event.target.value })} placeholder="e.g. Ravi" /></label>
                <label>Amount ({user.currency})<input type="number" min="0.01" step="0.01" inputMode="decimal" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} placeholder="0.00" /></label>
                <label>Date lent<input type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} /></label>
                <label>Due date (optional)<input type="date" value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} /></label>
                <label>Status<select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as LendingStatus })}><option value="pending">Pending — not received</option><option value="returned">Returned — received back</option></select></label>
              </div>
              <label className="expense-note">Note<textarea value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} placeholder="Optional details" /></label>
            </div>
            <div className="modal-footer">
              <button className="secondary-button" onClick={() => setModalOpen(false)}>Cancel</button>
              <button className="primary-button" onClick={save} disabled={!form.person.trim() || !form.amount || Number(form.amount) <= 0}>{editing ? "Save changes" : "Save lend"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Lend;
