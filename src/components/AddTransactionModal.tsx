import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  Check,
  Plus,
  Tag,
  X,
} from "lucide-react";
import type {
  DefaultCostSchedule,
  Transaction,
  TransactionType,
} from "../types/finance";
import { formatCurrency } from "../utils/money";
import { getTransactionDateValidationError } from "../utils/tradingDates";

interface Props {
  onClose: () => void;
  onSave: (transaction: Transaction) => void;
  currency: string;
  defaultCostAmount: number;
  defaultCostSchedules: DefaultCostSchedule[];
  expenseIncludedByDefault: boolean;
  initialTransaction?: Transaction | null;
}

const pad = (value: number) => value.toString().padStart(2, "0");

const toLocalDateTimeValue = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

const getScheduledCost = (
  dateTime: string,
  schedules: DefaultCostSchedule[],
  fallback: number
) => {
  const selectedDate = dateTime.slice(0, 10);

  return [...schedules]
    .filter((schedule) => schedule.startDate <= selectedDate)
    .sort((left, right) => right.startDate.localeCompare(left.startDate))[0]
    ?.amount ?? fallback;
};

const AddTransactionModal = ({
  onClose,
  onSave,
  currency,
  defaultCostAmount,
  defaultCostSchedules,
  expenseIncludedByDefault,
  initialTransaction,
}: Props) => {
  const isEditing = Boolean(initialTransaction);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const initialDate = initialTransaction
    ? new Date(initialTransaction.date)
    : new Date();

  const [profitAmount, setProfitAmount] = useState(
    initialTransaction?.type === "profit"
      ? String(initialTransaction.grossAmount ?? initialTransaction.amount)
      : ""
  );
  const [lossAmount, setLossAmount] = useState(
    initialTransaction?.type === "loss"
      ? String(initialTransaction.grossAmount ?? initialTransaction.amount)
      : ""
  );
  const [entryPrice, setEntryPrice] = useState(initialTransaction?.entryPrice?.toString() ?? "");
  const [exitPrice, setExitPrice] = useState(initialTransaction?.exitPrice?.toString() ?? "");
  const [quantity, setQuantity] = useState(initialTransaction?.quantity?.toString() ?? "");
  const [plannedRiskAmount, setPlannedRiskAmount] = useState(initialTransaction?.plannedRiskAmount?.toString() ?? "");
  const [optionType, setOptionType] = useState<"" | "CE" | "PE">(initialTransaction?.optionType ?? "");

  const handleProfitChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setProfitAmount(value);
    if (Number(value) > 0) setLossAmount("");
  };

  const handleLossChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setLossAmount(value);
    if (Number(value) > 0) setProfitAmount("");
  };

  const entry = Number(entryPrice);
  const exit = Number(exitPrice);
  const units = Number(quantity);
  const plannedRisk = Number(plannedRiskAmount);
  const enteredProfit = Number(profitAmount) || 0;
  const enteredLoss = Number(lossAmount) || 0;
  const hasCalculatedPnl = entryPrice !== "" && exitPrice !== "" && quantity !== "" && units > 0;
  const calculatedPnl = hasCalculatedPnl ? (exit - entry) * units : 0;
  const investedMoney = entryPrice !== "" && quantity !== "" && units > 0 ? entry * units : 0;
  const exitedMoney = exitPrice !== "" && quantity !== "" && units > 0 ? exit * units : 0;
  const currentType: TransactionType = hasCalculatedPnl
    ? calculatedPnl < 0 ? "loss" : "profit"
    : enteredLoss > 0 && enteredProfit === 0 ? "loss" : "profit";
  const activeAmount = hasCalculatedPnl ? Math.abs(calculatedPnl) : enteredProfit || enteredLoss;

  const [category, setCategory] = useState(
    initialTransaction?.category ?? "Business Trade"
  );
  const noteRef = useRef(initialTransaction?.note ?? "");
  const [expenseIncluded, setExpenseIncluded] = useState(
    initialTransaction
      ? (initialTransaction.costAmount ?? 0) > 0
      : expenseIncludedByDefault
  );
  const [dateTime, setDateTime] = useState(() =>
    toLocalDateTimeValue(initialDate)
  );
  const [dateError, setDateError] = useState(() => getTransactionDateValidationError(toLocalDateTimeValue(initialDate)) ?? "");
  
  // New confidence level states (always active, no checkbox)
  const [confidenceLevel, setConfidenceLevel] = useState(
    initialTransaction?.confidenceLevel ?? 50
  );

  const scheduledCost = useMemo(
    () => isEditing
      ? initialTransaction?.costAmount ?? 0
      : getScheduledCost(dateTime, defaultCostSchedules, defaultCostAmount),
    [dateTime, defaultCostAmount, defaultCostSchedules, initialTransaction, isEditing]
  );

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();

    const selectedDate = new Date(dateTime);
    const transactionDateError = getTransactionDateValidationError(dateTime);
    if (transactionDateError) {
      setDateError(transactionDateError);
      return;
    }
    setDateError("");
    if ((!activeAmount && !hasCalculatedPnl) || Number.isNaN(selectedDate.getTime())) return;

    // A saved transaction keeps the cost it was created with. Cost schedule
    // updates only affect new transactions.
    const appliedCost = isEditing
      ? initialTransaction?.costAmount ?? 0
      : expenseIncluded
        ? getScheduledCost(dateTime, defaultCostSchedules, defaultCostAmount)
        : 0;

    const grossSigned = currentType === "profit" ? activeAmount : -activeAmount;
    const netSigned = grossSigned - appliedCost;
    const netType: TransactionType = netSigned < 0 ? "loss" : "profit";

    const transaction: Transaction = {
      ...(initialTransaction ?? {}),
      id: initialTransaction?.id ?? crypto.randomUUID(),
      date: selectedDate.toISOString(),
      type: netType,
      amount: Math.abs(netSigned),
      grossAmount: activeAmount,
      costAmount: appliedCost,
      price: activeAmount,
      ...(hasCalculatedPnl ? { entryPrice: entry, exitPrice: exit, quantity: units, positionSide: initialTransaction?.positionSide ?? "long" as const } : {}),
      plannedRiskAmount: plannedRiskAmount.trim() && Number.isFinite(plannedRisk) && plannedRisk > 0 ? plannedRisk : undefined,
      ...(optionType ? { optionType } : {}),
      category,
      note: noteRef.current.trim() || (currentType === "profit" ? "Profit Trade" : "Loss Trade"),
      confidenceLevel: confidenceLevel,
    };

    onSave(transaction);
  };

  return (
    <div
      className="modal-overlay transaction-modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="transaction-modal" role="dialog" aria-modal="true">
        <div className="modal-header">
          <div className="modal-header-text">
            <span className="eyebrow">
              {isEditing ? "EDIT TRANSACTION" : "NEW TRANSACTION"}
            </span>
            <h2>{isEditing ? "Edit transaction" : "Add transaction"}</h2>
            <p>Record your profit or loss for any past or current date.</p>
          </div>

          <button
            type="button"
            className="close-button"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        <form className="modal-form" onSubmit={handleSubmit}>

          <label
            className={`checkbox-row transaction-checkbox ${
              expenseIncluded ? `is-checked is-${currentType}` : ""
            }`}
          >
            <input
              type="checkbox"
              checked={expenseIncluded}
              disabled={isEditing}
              onChange={(event) => setExpenseIncluded(event.target.checked)}
            />
            <div className="checkbox-content">
              <span className="checkbox-title">Expense included</span>
              <span className="checkbox-subtitle">
                {isEditing
                  ? `Cost saved with this transaction: ${formatCurrency(scheduledCost, currency)}. Cost schedule updates will not change it.`
                  : currentType === "profit"
                  ? expenseIncluded && scheduledCost > 0
                    ? `Cost/brokerage (-${formatCurrency(scheduledCost, currency)}) is deducted from gross profit.`
                    : "Include default charges/expenses in profit calculation."
                  : expenseIncluded && scheduledCost > 0
                  ? `Cost/brokerage (+${formatCurrency(scheduledCost, currency)}) is added to total loss.`
                  : "Include default charges/expenses in loss calculation."}
              </span>
            </div>
          </label>

          <div className="form-grid">
            <div className="form-group form-span-full">
              <label htmlFor="tx-datetime">
                <span className="field-label-text">
                  <Calendar size={14} /> Transaction date &amp; time
                </span>
                <span className="field-hint">
                  Choose when this transaction actually happened.
                </span>
              </label>
              <input
                id="tx-datetime"
                className="transaction-date-input"
                type="datetime-local"
                value={dateTime}
                onChange={(event) => {
                  const nextDateTime = event.target.value;
                  setDateTime(nextDateTime);
                  setDateError(nextDateTime ? getTransactionDateValidationError(nextDateTime) ?? "" : "");
                }}
                aria-invalid={Boolean(dateError)}
                aria-describedby={dateError ? "tx-datetime-error" : undefined}
                required
              />
              {dateError && <span id="tx-datetime-error" className="transaction-date-error" role="alert">{dateError}</span>}
            </div>

            <div className="form-section-divider" style={{ gridColumn: "1 / -1", height: "1px", background: "rgba(59,130,246,0.1)", margin: "8px 0" }}></div>

            <div style={{ gridColumn: "1 / -1" }}>
              <div style={{ fontSize: "10px", fontWeight: "700", color: "#5e6b80", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "16px" }}>Profit & Loss</div>
              <div className="form-grid" style={{ gap: "16px" }}>
                <div className="form-group">
                  <label htmlFor="tx-entry-price"><span className="field-label-text">Entry price</span></label>
                  <div className="input-with-prefix"><span className="prefix">{currency}</span><input id="tx-entry-price" type="number" min="0" step="any" value={entryPrice} onChange={(event) => setEntryPrice(event.target.value)} /></div>
                </div>
                <div className="form-group">
                  <label htmlFor="tx-exit-price"><span className="field-label-text">Exit price</span></label>
                  <div className="input-with-prefix"><span className="prefix">{currency}</span><input id="tx-exit-price" type="number" min="0" step="any" value={exitPrice} onChange={(event) => setExitPrice(event.target.value)} /></div>
                </div>
                <div className="form-group">
                  <label htmlFor="tx-quantity"><span className="field-label-text">Quantity</span></label>
                  <input id="tx-quantity" type="number" min="0" step="any" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
                </div>
                <div className="form-group">
                  <label htmlFor="tx-planned-risk"><span className="field-label-text">Planned risk (optional)</span></label>
                  <div className="input-with-prefix"><span className="prefix">{currency}</span><input id="tx-planned-risk" type="number" min="0" step="0.01" value={plannedRiskAmount} onChange={(event) => setPlannedRiskAmount(event.target.value)} aria-describedby="tx-planned-risk-hint" /></div>
                  <span id="tx-planned-risk-hint" className="field-hint">Amount you planned to lose if your risk limit was hit. Used for R-multiple analysis.</span>
                </div>
                <div className="form-group">
                  <label htmlFor="tx-option-type"><span className="field-label-text">Option type</span></label>
                  <select id="tx-option-type" value={optionType} onChange={(event) => setOptionType(event.target.value as "" | "CE" | "PE")}><option value="">Not applicable / unknown</option><option value="CE">CE</option><option value="PE">PE</option></select>
                </div>
                <div className="form-group">
                  <label htmlFor="tx-invested-money"><span className="field-label-text">Invested Money</span></label>
                  <input id="tx-invested-money" type="text" value={formatCurrency(investedMoney, currency)} readOnly />
                </div>
                <div className="form-group">
                  <label htmlFor="tx-exited-money"><span className="field-label-text">Exited Money</span></label>
                  <input id="tx-exited-money" type="text" value={formatCurrency(exitedMoney, currency)} readOnly />
                </div>
                {hasCalculatedPnl && <div className="form-group form-span-full" aria-live="polite"><span className="field-hint">Calculated {currentType === "profit" ? "profit" : "loss"}: {formatCurrency(activeAmount, currency)} ({formatCurrency(exit, currency)} − {formatCurrency(entry, currency)}) × {units}</span></div>}
                <div className="form-group">
                  <label htmlFor="tx-profit">
                    <span className="field-label-text">
                      <ArrowUpRight size={14} /> Profit Amount
                    </span>
                  </label>
                  <div className="input-with-prefix">
                    <span className="prefix">{currency}</span>
                    <input
                      id="tx-profit"
                      type="number"
                      min="0"
                      step="0.01"
                      value={hasCalculatedPnl ? currentType === "profit" ? activeAmount : "" : profitAmount}
                      disabled={hasCalculatedPnl}
                      onChange={handleProfitChange}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="tx-loss">
                    <span className="field-label-text">
                      <ArrowDownRight size={14} /> Loss Amount
                    </span>
                  </label>
                  <div className="input-with-prefix">
                    <span className="prefix">{currency}</span>
                    <input
                      id="tx-loss"
                      type="number"
                      min="0"
                      step="0.01"
                      value={hasCalculatedPnl ? currentType === "loss" ? activeAmount : "" : lossAmount}
                      disabled={hasCalculatedPnl}
                      onChange={handleLossChange}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="form-section-divider" style={{ gridColumn: "1 / -1", height: "1px", background: "rgba(59,130,246,0.1)", margin: "8px 0" }}></div>

            <div className="form-group">
              <label htmlFor="tx-category">
                <span className="field-label-text">
                  <Tag size={14} /> Category
                </span>
              </label>
              <select
                id="tx-category"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                <option value="Business Trade">Business Trade</option>
                <option value="Intraday Equity">Intraday Equity</option>
                <option value="Swing Trading">Swing Trading</option>
                <option value="Futures & Crypto">Futures & Crypto</option>
                <option value="Investment">Investment</option>
                <option value="Salary">Salary</option>
                <option value="Income">Income</option>
                <option value="Bills & Expenses">Bills & Expenses</option>
                <option value="Food & Dining">Food & Dining</option>
                <option value="Shopping">Shopping</option>
                <option value="Travel">Travel</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div className="form-group form-span-full">
              <label htmlFor="tx-note">
                <span className="field-label-text">Note</span>
              </label>
              <input
                id="tx-note"
                defaultValue={noteRef.current}
                onChange={(event) => { noteRef.current = event.target.value; }}
                placeholder="e.g. Took BankNifty CE trade on 15m breakout"
              />
            </div>

            {/* Enhanced Confidence Level Section */}
            <div className="form-section-divider" style={{ gridColumn: "1 / -1", height: "1px", background: "rgba(59,130,246,0.1)", margin: "16px 0" }}></div>
            
            <div className="form-group form-span-full confidence-level-section">
              <label htmlFor="confidence-slider" className="confidence-main-label">
                <span className="field-label-text">
                  Confidence Level: <span className="confidence-value">{confidenceLevel}%</span>
                </span>
                <span className="field-hint">
                  How confident were you in this trade decision?
                </span>
              </label>
              
              <div className="enhanced-slider-container">
                <input
                  id="confidence-slider"
                  type="range"
                  min="1"
                  max="100"
                  value={confidenceLevel}
                  onChange={(event) => setConfidenceLevel(Number(event.target.value))}
                  className="enhanced-confidence-slider"
                  aria-label="Trade decision confidence"
                />
                <div className="slider-track-labels">
                  <span className="track-label low">Low</span>
                  <span className="track-label medium">Medium</span>
                  <span className="track-label high">High</span>
                </div>
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="secondary-button"
              onClick={onClose}
            >
              Cancel
            </button>

            <button type="submit" className="primary-button save-tx-btn">
              {isEditing ? <Check size={16} /> : <Plus size={16} />}
              {isEditing ? "Save changes" : "Save transaction"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AddTransactionModal;
