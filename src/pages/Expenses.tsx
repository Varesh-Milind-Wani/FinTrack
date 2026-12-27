import { useEffect, useMemo, useState } from "react";
import { BarChart3, ChevronRight, Crosshair, MapPin, Plus, ReceiptText, X } from "lucide-react";
import type { Expense, UserAccount } from "../types/finance";
import { formatCurrency } from "../utils/money";
import { useAppDialog } from "../components/AppDialog";
import PersonalCashFlowTable from "../components/PersonalCashFlowTable";
import PersonalFinanceAnalytics from "../components/PersonalFinanceAnalytics";
import ExpenseMonthChartDialog from "../components/ExpenseMonthChartDialog";
import LocationPickerMap from "../components/LocationPickerMap";
import { getCurrentCoordinates, reverseGeocode, type PickedLocation } from "../utils/location";
import RecordDataTools from "../components/RecordDataTools";
import { mergeRecordsById } from "../utils/recordDataTransfer";

interface Props {
  user: UserAccount;
  onSave: (user: UserAccount) => void;
}

const categories = ["Food", "Transport", "Shopping", "Bills", "Health", "Entertainment", "Other"];
const EMPTY_EXPENSES: Expense[] = [];
const monthKeyFor = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
type ExpenseForm = Omit<Expense, "id" | "amount" | "categories"> & { amount: number; categories: string[] };
const expenseCategories = (expense: Expense) => expense.categories?.length ? expense.categories : [expense.category];
const blank = (): ExpenseForm => ({
  name: "", category: "Food", categories: ["Food"], amount: 0,
  date: new Date().toISOString().slice(0, 10), note: "",
  location: "",
});

const evaluateAmountExpression = (expression: string): { value: number | null; error: string | null } => {
  const source = expression.replace(/[×x]/g, "*").replace(/÷/g, "/").replace(/\s+/g, "");
  if (!source) return { value: null, error: "Enter an amount or calculation." };
  if (source.length > 120) return { value: null, error: "Calculation is too long." };
  const tokens = source.match(/(?:\d+(?:\.\d*)?|\.\d+)|[()+\-*/]/g) ?? [];
  if (tokens.join("") !== source) return { value: null, error: "Use numbers, +, −, ×, ÷, and parentheses only." };
  let position = 0;
  function sum(): number {
    let value = product();
    while (tokens[position] === "+" || tokens[position] === "-") {
      const operator = tokens[position++];
      const right = product();
      value = operator === "+" ? value + right : value - right;
      if (!Number.isFinite(value)) throw new Error("Amount is outside the supported range.");
    }
    return value;
  }
  function product(): number {
    let value = unary();
    while (tokens[position] === "*" || tokens[position] === "/") {
      const operator = tokens[position++];
      const right = unary();
      if (operator === "/" && right === 0) throw new Error("Cannot divide by zero.");
      value = operator === "*" ? value * right : value / right;
      if (!Number.isFinite(value)) throw new Error("Amount is outside the supported range.");
    }
    return value;
  }
  function unary(): number {
    if (tokens[position] === "+" || tokens[position] === "-") {
      const negative = tokens[position++] === "-";
      const value = unary();
      return negative ? -value : value;
    }
    const token = tokens[position++];
    if (token === "(") {
      const value = sum();
      if (tokens[position++] !== ")") throw new Error("Close the parentheses.");
      return value;
    }
    if (token == null || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token)) throw new Error("Complete the calculation.");
    return Number(token);
  }
  try {
    const value = sum();
    return position === tokens.length
      ? { value, error: null }
      : { value: null, error: "Check the calculation format." };
  } catch (error) {
    return { value: null, error: error instanceof Error ? error.message : "Check the calculation." };
  }
};

const Expenses = ({ user, onSave }: Props) => {
  const { confirm } = useAppDialog();
  const expenses = user.expenses ?? EMPTY_EXPENSES;
  const importExpenses = (incoming: Expense[]) => {
    const existingIds = new Set(expenses.map((entry) => entry.id));
    onSave({ ...user, expenses: mergeRecordsById(expenses, incoming) });
    return { imported: incoming.filter((entry) => !existingIds.has(entry.id)).length, updated: incoming.filter((entry) => existingIds.has(entry.id)).length };
  };
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [form, setForm] = useState(blank());
  const [amountExpression, setAmountExpression] = useState("");
  const [currentMonthKey, setCurrentMonthKey] = useState(() => monthKeyFor(new Date()));
  const [expenseChartOpen, setExpenseChartOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationStatus, setLocationStatus] = useState<string | null>(null);
  useEffect(() => {
    const now = new Date();
    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 2);
    const timer = window.setTimeout(() => setCurrentMonthKey(monthKeyFor(new Date())), Math.max(1000, nextMonth.getTime() - now.getTime()));
    return () => window.clearTimeout(timer);
  }, [currentMonthKey]);
  const previousMonthKey = useMemo(() => {
    const [year, month] = currentMonthKey.split("-").map(Number);
    const previous = new Date(year, month - 2, 1);
    return monthKeyFor(previous);
  }, [currentMonthKey]);
  const { total, thisMonth, lastMonth } = useMemo(() => {
    return expenses.reduce((totals, expense) => {
      if (!Number.isFinite(expense.amount)) return totals;
      totals.total += expense.amount;
      const monthKey = expense.date.slice(0, 7);
      if (monthKey === currentMonthKey) totals.thisMonth += expense.amount;
      if (monthKey === previousMonthKey) totals.lastMonth += expense.amount;
      return totals;
    }, { total: 0, thisMonth: 0, lastMonth: 0 });
  }, [currentMonthKey, expenses, previousMonthKey]);
  const monthChange = lastMonth > 0 ? (thisMonth - lastMonth) / lastMonth * 100 : null;
  const fmt = (value: number) => formatCurrency(value, user.currency);
  const currentMonthIncome = (user.incomes ?? []).reduce((sum, income) => income.date.slice(0, 7) === currentMonthKey ? sum + income.amount : sum, 0);
  const cashLeft = currentMonthIncome - thisMonth;
  const amountCalculation = useMemo(() => evaluateAmountExpression(amountExpression), [amountExpression]);
  const analyticsRecords = useMemo(
    () => expenses.map((expense) => ({
      label: expense.name,
      categories: expenseCategories(expense),
      amount: expense.amount,
      date: expense.date,
    })),
    [expenses],
  );
  const openAdd = () => { setEditing(null); setForm(blank()); setAmountExpression(""); setLocationStatus(null); setModalOpen(true); };

  const applyLocation = (value: PickedLocation) => {
    setForm((current) => ({ ...current, location: value.label, latitude: value.latitude, longitude: value.longitude }));
    setLocationStatus(null);
  };

  const findCurrentExpenseLocation = async () => {
    setLocating(true);
    setLocationStatus(null);
    try {
      const coords = await getCurrentCoordinates();
      const label = await reverseGeocode(coords.latitude, coords.longitude);
      applyLocation({ label, latitude: coords.latitude, longitude: coords.longitude });
    } catch (error) {
      setLocationStatus(error instanceof Error ? error.message : "Could not get your location.");
    } finally {
      setLocating(false);
    }
  };

  const clearLocation = () => {
    setForm((current) => ({ ...current, location: "", latitude: undefined, longitude: undefined }));
    setLocationStatus(null);
  };
  const openEdit = (expense: Expense) => {
    setEditing(expense);
    const selectedCategories = expenseCategories(expense);
    setForm({ ...expense, categories: selectedCategories, category: selectedCategories[0] ?? expense.category, date: expense.date.slice(0, 10) });
    setAmountExpression(String(expense.amount));
    setModalOpen(true);
  };
  const toggleExpenseCategory = (selected: string) => setForm((current) => {
    const next = current.categories.includes(selected)
      ? current.categories.filter((item) => item !== selected)
      : [...current.categories, selected];
    return { ...current, categories: next, category: next[0] ?? "" };
  });
  const save = () => {
    const amount = amountCalculation.value;
    if (!form.name.trim() || !form.categories.length || amount == null || !Number.isFinite(amount) || amount <= 0) return;
    const savedForm = { ...form, category: form.categories[0], categories: [...form.categories], amount, location: form.location?.trim() ?? "" };
    const next = editing
      ? expenses.map((expense) => expense.id === editing.id ? { ...editing, ...savedForm } : expense)
      : [{ id: crypto.randomUUID(), ...savedForm }, ...expenses];
    onSave({ ...user, expenses: next });
    setModalOpen(false);
  };
  const remove = async (id: string) => {
    if (await confirm("Delete this expense?", "Delete expense")) onSave({ ...user, expenses: expenses.filter((expense) => expense.id !== id) });
  };

  const hasCoordinates = typeof form.latitude === "number" && typeof form.longitude === "number";
  const locationField = (
    <div className="expense-location-block">
      <span className="expense-location-heading"><MapPin size={14} /> Location <em>(optional)</em></span>
      <div className="expense-location-input-row">
        <input
          value={form.location ?? ""}
          onChange={(event) => setForm({ ...form, location: event.target.value, latitude: undefined, longitude: undefined })}
          placeholder="Type a place, or use a button below"
          aria-label="Expense location"
        />
        <button type="button" className="secondary-button expense-location-button" onClick={() => void findCurrentExpenseLocation()} disabled={locating}>
          <Crosshair size={15} /> {locating ? "Locating…" : "Current location"}
        </button>
        <button type="button" className="secondary-button expense-location-button" onClick={() => setMapOpen(true)}>
          <MapPin size={15} /> Pick on map
        </button>
      </div>
      {hasCoordinates && (
        <div className="expense-location-pinned">
          <span>Pin saved at {form.latitude!.toFixed(4)}, {form.longitude!.toFixed(4)}</span>
          <button type="button" className="expense-location-clear" onClick={clearLocation}>Remove</button>
        </div>
      )}
      {locationStatus && <div className="expense-location-error" role="status">{locationStatus}</div>}
    </div>
  );

  return <div className="page-content expenses-page">
    <div className="page-heading expense-page-heading">
      <div><span className="eyebrow">PERSONAL FINANCE</span><h1>Expense tracker</h1><p>Keep personal spending separate from trades and investments.</p></div>
      <div className="heading-actions"><RecordDataTools recordType="expenses" records={expenses} noun="expenses" onImport={importExpenses} /><button className="primary-button" onClick={openAdd}><Plus size={16} /> Add expense</button></div>
    </div>
    <div className="stats-grid-three expense-summary-grid" style={{ marginBottom: 24 }}>
      <div className="stat-card"><div className="stat-card-top"><div className="stat-icon loss"><ReceiptText size={19} /></div><span>Total expenses</span></div><div className="stat-value negative">{fmt(total)}</div><div className="stat-trend neutral">All recorded spending</div></div>
      <button type="button" className="stat-card stat-card-action" onClick={() => setExpenseChartOpen(true)} aria-label={`View ${new Date(`${currentMonthKey}-01T12:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" })} spending chart`}><div className="stat-card-top"><div className="stat-icon cost"><ReceiptText size={19} /></div><span>This month</span></div><div className="stat-value cost">{fmt(thisMonth)}</div><div className="stat-trend neutral">Open this month chart</div></button>
      <div className="stat-card"><div className="stat-card-top"><div className="stat-icon blue"><ReceiptText size={19} /></div><span>Records</span></div><div className="stat-value">{expenses.length}</div><div className="stat-trend neutral">Expense entries saved</div></div>
      <div className={`stat-card cash-left-summary-card ${cashLeft < 0 ? "is-negative" : ""}`}><div className="stat-card-top"><div className="stat-icon profit"><ReceiptText size={19} /></div><span>Cash left this month</span></div><div className={`stat-value ${cashLeft < 0 ? "negative" : "positive"}`}>{fmt(cashLeft)}</div><div className="stat-trend neutral">Income minus expenses</div></div>
    </div>
    <button type="button" className="cashflow-analytics-card is-expense" onClick={() => setAnalyticsOpen(true)}>
      <span className="cashflow-analytics-card-icon"><BarChart3 size={18} /></span>
      <span className="cashflow-analytics-card-text">
        <strong>Analytics</strong>
        <small>Monthly spending trend, category split, and your biggest expense items.</small>
      </span>
      <span className="cashflow-analytics-card-cta">Open analytics <ChevronRight size={16} /></span>
    </button>
    <PersonalCashFlowTable mode="expense" incomes={user.incomes ?? []} expenses={expenses} currency={user.currency} onEditExpense={openEdit} onDeleteExpense={(id) => { void remove(id); }} />
    {analyticsOpen && <PersonalFinanceAnalytics mode="expenses" currency={user.currency} records={analyticsRecords} onClose={() => setAnalyticsOpen(false)} />}
    {expenseChartOpen && <ExpenseMonthChartDialog expenses={expenses} monthKey={currentMonthKey} currency={user.currency} onClose={() => setExpenseChartOpen(false)} />}
    {mapOpen && <LocationPickerMap initial={hasCoordinates ? { latitude: form.latitude!, longitude: form.longitude! } : null} onClose={() => setMapOpen(false)} onSelect={(value) => { applyLocation(value); setMapOpen(false); }} />}
    {modalOpen && <div className="modal-overlay" onMouseDown={(event) => event.target === event.currentTarget && setModalOpen(false)}><div className="transaction-modal expense-modal"><div className="modal-header"><div><span className="eyebrow">{editing ? "EDIT EXPENSE" : "NEW EXPENSE"}</span><h2>{editing ? "Edit expense" : "Add expense"}</h2></div><button className="close-button" onClick={() => setModalOpen(false)} aria-label="Close"><X size={18} /></button></div><div className="modal-body"><div className="form-grid"><label>Expense name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Grocery shopping" /></label><fieldset className="expense-category-field"><legend>Categories</legend><div className="expense-category-options">{categories.map((item) => <label key={item}><input type="checkbox" checked={form.categories.includes(item)} onChange={() => toggleExpenseCategory(item)} /><span>{item}</span></label>)}</div><small>Select every category that applies.</small></fieldset><label>Amount ({user.currency})<input type="text" inputMode="decimal" value={amountExpression} onChange={(event) => setAmountExpression(event.target.value)} placeholder="e.g. 56 + 443" aria-describedby="expense-amount-help" /><small id="expense-amount-help" className={amountCalculation.error ? "expense-calculation-error" : "expense-calculation-result"}>{amountCalculation.value == null ? amountCalculation.error : `Calculated amount: ${new Intl.NumberFormat(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(amountCalculation.value)} ${user.currency}`}</small><div className="expense-calculation-keys" aria-label="Calculation operators">{["+", "−", "×", "÷", "(", ")"].map((operator) => <button type="button" key={operator} onClick={() => setAmountExpression((value) => `${value}${operator}`)}>{operator}</button>)}</div></label><label>Date<input type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} /></label></div>{locationField}<label className="expense-note">Note<textarea value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} placeholder="Optional details" /></label><span className="expense-currency-hint">Entered in {user.currency}; amounts are displayed in your selected currency.</span></div><div className="modal-footer"><button className="secondary-button" onClick={() => setModalOpen(false)}>Cancel</button><button className="primary-button" onClick={save} disabled={!form.name.trim() || !form.categories.length || amountCalculation.value == null || amountCalculation.value <= 0}>Save expense</button></div></div></div>}
  </div>;
};

export default Expenses;
