import { Fragment, useMemo, useState } from "react";
import { Banknote, Check, ChevronLeft, ChevronRight, Pencil, Plus, RotateCcw, Search, Trash2, TriangleAlert, X } from "lucide-react";
import { useEffect } from "react";
import type { LendRecord, UserAccount } from "../types/finance";
import { formatCurrency } from "../utils/money";
import { useAppDialog } from "../components/AppDialog";
import RecordDataTools from "../components/RecordDataTools";
import { mergeRecordsById } from "../utils/recordDataTransfer";

interface Props {
  user: UserAccount;
  onSave: (user: UserAccount) => void;
}

type LendForm = {
  direction: "lent" | "receivable";
  borrower: string;
  amount: string;
  date: string;
  dueDate: string;
  note: string;
};

const EMPTY_LENDS: LendRecord[] = [];
const todayKey = () => new Date().toISOString().slice(0, 10);
const blankForm = (): LendForm => ({
  direction: "lent",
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
  const [directionFilter, setDirectionFilter] = useState<"all" | "lent" | "receivable">("all");
  const pageSize = 20;
  const [currentPage, setCurrentPage] = useState(1);

  const fmt = (value: number) => formatCurrency(value, user.currency);
  const importLends = (incoming: LendRecord[]) => {
    const existingIds = new Set(lends.map((entry) => entry.id));
    onSave({ ...user, lends: mergeRecordsById(lends, incoming.map((entry) => ({ ...entry, direction: entry.direction ?? "lent" }))) });
    return { imported: incoming.filter((entry) => !existingIds.has(entry.id)).length, updated: incoming.filter((entry) => existingIds.has(entry.id)).length };
  };

  const summary = useMemo(() => {
    return lends.reduce(
      (totals, lend) => {
        const direction = lend.direction ?? "lent";
        if (direction === "lent") {
          totals.lent += lend.amount;
          if (lend.status === "pending") totals.outstanding += lend.amount;
        } else if (lend.status === "pending") totals.receivable += lend.amount;
        if (lend.status === "returned") totals.completed += lend.amount;
        return totals;
      },
      { lent: 0, outstanding: 0, receivable: 0, completed: 0 },
    );
  }, [lends]);

  const overdueCount = useMemo(
    () => lends.filter((lend) => lend.status === "pending" && lend.dueDate && lend.dueDate.slice(0, 10) < todayKey()).length,
    [lends],
  );

  const filteredLends = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...lends]
      .filter((lend) => statusFilter === "all" || lend.status === statusFilter)
      .filter((lend) => directionFilter === "all" || (lend.direction ?? "lent") === directionFilter)
      .filter((lend) => !query || [lend.borrower, lend.note, lend.date, lend.dueDate ?? "", String(lend.amount)].join(" ").toLowerCase().includes(query))
      .sort((left, right) => right.date.localeCompare(left.date));
  }, [lends, search, statusFilter, directionFilter]);
  const pageCount = Math.max(1, Math.ceil(filteredLends.length / pageSize));
  const visiblePage = Math.min(currentPage, pageCount);
  const visibleLends = useMemo(() => {
    const start = (visiblePage - 1) * pageSize;
    return filteredLends.slice(start, start + pageSize);
  }, [filteredLends, visiblePage]);

  useEffect(() => setCurrentPage(1), [lends, search, statusFilter, directionFilter]);

  const openAdd = () => {
    setEditing(null);
    setForm(blankForm());
    setModalOpen(true);
  };

  const openEdit = (lend: LendRecord) => {
    setEditing(lend);
    setForm({
      direction: lend.direction ?? "lent",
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
      direction: form.direction,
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
          <RecordDataTools recordType="lends" records={lends} noun="lend record" onImport={importLends} importLabel="Import lends" />
          <button type="button" className="primary-button" onClick={openAdd}>
            <Plus size={16} /> Add lend
          </button>
        </div>
      </div>

      <div className="stats-grid-three expense-summary-grid lend-summary-grid" style={{ marginBottom: 24 }}>
        <div className="stat-card">
          <div className="stat-card-top"><div className="stat-icon blue"><Banknote size={19} /></div><span>Money lent</span></div>
          <div className="stat-value">{fmt(summary.lent)}</div>
          <div className="stat-trend neutral">Total cash given out</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-top"><div className="stat-icon cost"><Banknote size={19} /></div><span>Money yet to receive</span></div>
          <div className="stat-value cost">{fmt(summary.receivable)}</div>
          <div className="stat-trend neutral">Expected from others</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-top"><div className="stat-icon cost"><Banknote size={19} /></div><span>Still lent out</span></div>
          <div className="stat-value cost">{fmt(summary.outstanding)}</div>
          <div className="stat-trend neutral">
            {overdueCount > 0 ? `${overdueCount} past the due date` : "Still open"}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-card-top"><div className="stat-icon profit"><Check size={19} /></div><span>Completed</span></div>
          <div className="stat-value positive">{fmt(summary.completed)}</div>
          <div className="stat-trend neutral">Returned or received</div>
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
          <div className="lend-status-filter" role="group" aria-label="Filter by money type">
            {(["all", "lent", "receivable"] as const).map((value) => <button key={value} type="button" className={directionFilter === value ? "active" : ""} onClick={() => setDirectionFilter(value)}>{value === "all" ? "Both types" : value === "lent" ? "Money lent" : "Yet to receive"}</button>)}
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
          <>
          <div className="enterprise-table-wrapper lend-table-wrapper lend-desktop-table">
            <table className="enterprise-table transaction-list-table lend-record-table">
              <thead><tr><th>Person</th><th>Type</th><th>Date</th><th>Due</th><th className="numeric-cell">Amount</th><th>Status</th><th className="action-column">Actions</th></tr></thead>
              <tbody>
                {visibleLends.map((lend) => {
                  const overdue = lend.status === "pending" && Boolean(lend.dueDate) && lend.dueDate!.slice(0, 10) < todayKey();
                  return <Fragment key={lend.id}>
                    <tr>
                      <td className="lend-person-cell"><strong>{lend.borrower}</strong>{lend.note && <small>{lend.note}</small>}</td>
                      <td>{lend.direction === "receivable" ? "Yet to receive" : "Money lent"}</td>
                      <td>{dateLabel(lend.date)}</td>
                      <td>{dateLabel(lend.dueDate)}</td>
                      <td className="numeric-cell lend-row-amount">{fmt(lend.amount)}</td>
                      <td><span className={`lend-badge ${lend.status}${overdue ? " overdue" : ""}`}>{overdue ? <><TriangleAlert size={12} /> Overdue</> : lend.status === "returned" ? (lend.direction === "receivable" ? "Received" : "Returned") : (lend.direction === "receivable" ? "Yet to receive" : "Pending")}</span></td>
                      <td className="action-column"><div className="table-actions">
                        <button type="button" className="secondary-button lend-return-button" onClick={() => toggleReturned(lend)} title={lend.status === "returned" ? "Reopen lend" : lend.direction === "receivable" ? "Mark received" : "Mark returned"} aria-label={lend.status === "returned" ? `Reopen lend for ${lend.borrower}` : lend.direction === "receivable" ? `Mark ${lend.borrower} received` : `Mark ${lend.borrower} returned`}>{lend.status === "returned" ? <RotateCcw size={14} /> : <Check size={14} />}{lend.status === "returned" ? "Reopen" : lend.direction === "receivable" ? "Mark received" : "Mark returned"}</button>
                        <button type="button" className="table-btn-icon edit" onClick={() => openEdit(lend)} title="Edit lend" aria-label={`Edit ${lend.borrower}`}><Pencil size={15} /></button>
                        <button type="button" className="table-btn-icon delete" onClick={() => void remove(lend)} title="Delete lend" aria-label={`Delete ${lend.borrower}`}><Trash2 size={15} /></button>
                      </div></td>
                    </tr>
                  </Fragment>;
                })}
              </tbody>
            </table>
          </div>
          <div className="lend-mobile-list" aria-label="Lend records">
            {visibleLends.map((lend) => {
              const overdue = lend.status === "pending" && Boolean(lend.dueDate) && lend.dueDate!.slice(0, 10) < todayKey();
              const statusLabel = overdue ? "Overdue" : lend.status === "returned" ? (lend.direction === "receivable" ? "Received" : "Returned") : (lend.direction === "receivable" ? "Yet to receive" : "Pending");
              return <article className="lend-mobile-card" key={lend.id}>
                <div className="lend-mobile-card-heading">
                  <div className="lend-mobile-person"><strong>{lend.borrower}</strong>{lend.note && <p>{lend.note}</p>}</div>
                  <strong className="lend-mobile-amount">{fmt(lend.amount)}</strong>
                </div>
                <div className="lend-mobile-details">
                  <div><span>Type</span><strong>{lend.direction === "receivable" ? "Yet to receive" : "Money lent"}</strong></div>
                  <div><span>Date</span><strong>{dateLabel(lend.date)}</strong></div>
                  {lend.dueDate && <div><span>Due</span><strong>{dateLabel(lend.dueDate)}</strong></div>}
                </div>
                <div className="lend-mobile-card-footer">
                  <span className={`lend-badge ${lend.status}${overdue ? " overdue" : ""}`}>{statusLabel}</span>
                  <div className="lend-mobile-actions">
                    <button type="button" className="secondary-button lend-return-button" onClick={() => toggleReturned(lend)} aria-label={lend.status === "returned" ? `Reopen lend for ${lend.borrower}` : lend.direction === "receivable" ? `Mark ${lend.borrower} received` : `Mark ${lend.borrower} returned`}>{lend.status === "returned" ? <RotateCcw size={14} /> : <Check size={14} />}{lend.status === "returned" ? "Reopen" : lend.direction === "receivable" ? "Mark received" : "Mark returned"}</button>
                    <button type="button" className="table-btn-icon edit" onClick={() => openEdit(lend)} title="Edit lend" aria-label={`Edit ${lend.borrower}`}><Pencil size={15} /></button>
                    <button type="button" className="table-btn-icon delete" onClick={() => void remove(lend)} title="Delete lend" aria-label={`Delete ${lend.borrower}`}><Trash2 size={15} /></button>
                  </div>
                </div>
              </article>;
            })}
          </div>
          {filteredLends.length > pageSize && <div className="enterprise-table-footer">
            <div className="footer-stats">
              <span>Showing <strong>{(visiblePage - 1) * pageSize + 1}–{Math.min(visiblePage * pageSize, filteredLends.length)}</strong> of <strong>{filteredLends.length}</strong> filtered records ({lends.length} total)</span>
              <span className="page-size-label">{pageSize} per page</span>
            </div>
            <nav className="transaction-pagination" aria-label="Lend record pages">
              <button type="button" className="pagination-button" onClick={() => setCurrentPage((page) => Math.max(1, page - 1))} disabled={visiblePage <= 1} aria-label="Previous page"><ChevronLeft size={15} /> Previous</button>
              <span>Page <strong>{visiblePage}</strong> of <strong>{pageCount}</strong></span>
              <button type="button" className="pagination-button" onClick={() => setCurrentPage((page) => Math.min(pageCount, page + 1))} disabled={visiblePage >= pageCount} aria-label="Next page">Next <ChevronRight size={15} /></button>
            </nav>
          </div>}
          </>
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
                  Money type
                  <select value={form.direction} onChange={(event) => setForm({ ...form, direction: event.target.value as LendForm["direction"] })}>
                    <option value="lent">Money lent</option>
                    <option value="receivable">Money yet to receive</option>
                  </select>
                </label>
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


