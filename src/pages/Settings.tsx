import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  Database,
  Download,
  Globe2,
  KeyRound,
  ListFilter,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  ToggleRight,
  Trash2,
  Upload,
  Wallet,
  BarChart3,
  ArrowUpDown,
  TrendingUp,
} from "lucide-react";

import "../settings-page.css";

import type { DefaultCostSchedule, FeatureFlags, UserAccount } from "../types/finance";
import { formatCurrency, getCurrencyRateDate } from "../utils/money";
import { calculateCurrentBalance } from "../utils/balance";
import { createBalancePinSalt, hashBalancePin, verifyBalancePin } from "../utils/balancePin";
import { usePersistentState } from "../hooks/usePersistentState";
import { useAppDialog } from "../components/AppDialog";
import { createApplicationBackup, readApplicationBackupFile, restoreApplicationBackup } from "../utils/applicationBackup";
import { exportApplicationBackupExcel, readApplicationBackupExcelFile } from "../utils/applicationBackupExcel";
import { defaultFeatureFlags } from "../utils/storage";

type SettingsTab = "account" | "security" | "costs" | "features" | "backup";
type StatusMessage = { text: string; type: "success" | "error" } | null;

const SUPPORTED_DISPLAY_CURRENCIES = ["INR", "USD", "GBP", "CAD", "JPY"] as const;

const getSafeDisplayCurrency = (user: UserAccount) => {
  const saved = user.displayCurrency ?? user.currency ?? "INR";
  return SUPPORTED_DISPLAY_CURRENCIES.includes(saved as (typeof SUPPORTED_DISPLAY_CURRENCIES)[number])
    ? saved
    : "INR";
};

const getTradingBalance = (user: UserAccount) =>
  user.currentBalance !== undefined && user.currentBalance !== null && user.currentBalance >= 0
    ? user.currentBalance
    : calculateCurrentBalance(user);

interface Props {
  user: UserAccount;
  onSave: (updatedUser: UserAccount) => void;
}

const Settings = ({ user, onSave }: Props) => {
  const { alert: showAlert, confirm: showConfirm } = useAppDialog();
  const backupInputRef = useRef<HTMLInputElement>(null);
  const excelBackupInputRef = useRef<HTMLInputElement>(null);
  const [backupStatus, setBackupStatus] = useState<StatusMessage>(null);
  const [activeTab, setActiveTab] = useState<SettingsTab>("account");

  const baseTradingBalance = useMemo(() => getTradingBalance(user), [user]);
  const openInvestmentTotal = useMemo(
    () => (user.investments ?? []).reduce((sum, inv) => sum + (inv.isClosed ? 0 : inv.currentValue), 0),
    [user.investments],
  );

  const [startingBalance, setStartingBalance] = useState(
    String(user.startingBalance)
  );
  const [isStartingBalanceLocked, setIsStartingBalanceLocked] = useState(
    user.startingBalanceLocked ?? false
  );
  const [showUnlockPrompt, setShowUnlockPrompt] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState("");
  const [unlockMethod, setUnlockMethod] = useState<"pin" | "account">("pin");
  const [unlockStatus, setUnlockStatus] = useState<StatusMessage>(null);
  const [currentBalancePassword, setCurrentBalancePassword] = useState("");
  const [newBalancePassword, setNewBalancePassword] = useState("");
  const [confirmBalancePassword, setConfirmBalancePassword] = useState("");
  const [resetBalancePinMode, setResetBalancePinMode] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<StatusMessage>(null);
  const [currentBalanceInput, setCurrentBalanceInput] = useState(
    String(baseTradingBalance)
  );
  const [isBalanceManuallyEdited, setIsBalanceManuallyEdited] = useState(false);
  const [isEditingBalance, setIsEditingBalance] = useState(false);
  const currency = user.currency ?? "INR";
  const [displayCurrency, setDisplayCurrency] = useState(() => getSafeDisplayCurrency(user));
  const [dailyLossLimit, setDailyLossLimit] = useState(String(user.dailyLossLimit ?? 0));
  const [investmentIncluded, setInvestmentIncluded] = useState(
    user.investmentIncluded ?? false
  );
  const [incomeTrackingEnabled, setIncomeTrackingEnabled] = useState(
    user.incomeTrackingEnabled !== false
  );
  const [expenseTrackingEnabled, setExpenseTrackingEnabled] = useState(
    user.expenseTrackingEnabled !== false
  );
  const [status, setStatus] = useState<StatusMessage>(null);
  const [schedules, setSchedules] = useState<DefaultCostSchedule[]>(
    user.defaultCostSchedules ?? []
  );
  const [scheduleName, setScheduleName] = useState("");
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleAmount, setScheduleAmount] = useState("");
  const [scheduleStatus, setScheduleStatus] = useState<StatusMessage>(null);
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [scheduleSearch, setScheduleSearch] = usePersistentState("settings.costScheduleSearch", "");
  const [scheduleDateFilter, setScheduleDateFilter] = usePersistentState("settings.costScheduleDate", "all");
  const [scheduleSort, setScheduleSort] = usePersistentState<{ key: "date" | "name" | "amount"; direction: "asc" | "desc" }>("settings.costScheduleSort", { key: "date", direction: "desc" });

  // Feature flags state - merged with defaults
  const [featureFlags, setFeatureFlags] = useState<FeatureFlags>(
    () => ({ ...defaultFeatureFlags(), ...(user.featureFlags ?? {}) })
  );

  // Sync local form state when switching to a different user account
  const [trackedUserId, setTrackedUserId] = useState(user.id);
  if (trackedUserId !== user.id) {
    setTrackedUserId(user.id);
    setStartingBalance(String(user.startingBalance));
    setIsStartingBalanceLocked(user.startingBalanceLocked ?? false);
    setCurrentBalanceInput(String(getTradingBalance(user)));
    setIsBalanceManuallyEdited(false);
    setIsEditingBalance(false);
    setDisplayCurrency(getSafeDisplayCurrency(user));
    setDailyLossLimit(String(user.dailyLossLimit ?? 0));
    setInvestmentIncluded(user.investmentIncluded ?? false);
    setIncomeTrackingEnabled(user.incomeTrackingEnabled !== false);
    setExpenseTrackingEnabled(user.expenseTrackingEnabled !== false);
    setSchedules(user.defaultCostSchedules ?? []);
    setFeatureFlags({ ...defaultFeatureFlags(), ...(user.featureFlags ?? {}) });
    setShowUnlockPrompt(false);
    setUnlockPassword("");
    setUnlockStatus(null);
    setPasswordStatus(null);
    setStatus(null);
    setScheduleStatus(null);
    setBackupStatus(null);
  }

  const handleSave = () => {
    const rawStartingBalance = startingBalance.trim();
    const nextBalance = Number(rawStartingBalance);
    const rawDailyLossLimit = dailyLossLimit.trim();
    const nextDailyLossLimit = rawDailyLossLimit === "" ? 0 : Number(rawDailyLossLimit);

    // If starting balance is locked, don't allow changes to it
    if (isStartingBalanceLocked && user.startingBalanceLocked && nextBalance !== user.startingBalance) {
      setStatus({ text: "Starting balance is locked. Unlock to make changes.", type: "error" });
      return;
    }

    if (rawStartingBalance === "" || !Number.isFinite(nextBalance) || nextBalance < 0) {
      setStatus({ text: "Starting balance must be a valid non-negative number.", type: "error" });
      return;
    }

    if (!Number.isFinite(nextDailyLossLimit) || nextDailyLossLimit < 0) {
      setStatus({ text: "Daily loss limit must be zero or a positive amount.", type: "error" });
      return;
    }

    let nextCurrentBalance: number | undefined = user.currentBalance;
    let nextBalanceAdjustment = user.balanceAdjustment ?? 0;

    if (isBalanceManuallyEdited) {
      const rawCurrentBalance = currentBalanceInput.trim();
      const parsedCurrentBalance = Number(rawCurrentBalance);
      if (rawCurrentBalance === "" || !Number.isFinite(parsedCurrentBalance) || parsedCurrentBalance < 0) {
        setStatus({ text: "Current balance must be a valid non-negative number.", type: "error" });
        return;
      }
      const balanceBeforeManualAdjustment = calculateCurrentBalance({
        ...user,
        startingBalance: nextBalance,
        balanceAdjustment: 0,
      });
      nextCurrentBalance = parsedCurrentBalance;
      // Keep the manual rebalance as an offset so future transaction changes
      // preserve it instead of resetting the balance back to the raw total.
      nextBalanceAdjustment = parsedCurrentBalance - balanceBeforeManualAdjustment;
    } else if (nextBalance !== user.startingBalance) {
      // Starting balance changed without manually overriding current balance:
      // recalculate from the new starting balance.
      nextCurrentBalance = undefined;
      nextBalanceAdjustment = 0;
    }

    const updatedUser: UserAccount = {
      ...user,
      startingBalance: nextBalance,
      startingBalanceLocked: isStartingBalanceLocked,
      currentBalance: nextCurrentBalance,
      balanceAdjustment: nextBalanceAdjustment,
      currency,
      displayCurrency,
      dailyLossLimit: nextDailyLossLimit,
      investmentIncluded,
      incomeTrackingEnabled,
      expenseTrackingEnabled,
      defaultCostAmount: user.defaultCostAmount ?? 0,
      defaultCostSchedules: schedules,
      transactions: user.transactions,
      featureFlags,
    };

    try {
      onSave(updatedUser);
      setIsEditingBalance(false);
      setIsBalanceManuallyEdited(false);
      setCurrentBalanceInput(String(getTradingBalance(updatedUser)));
      setUnlockStatus(null);
      setStatus({ text: "Settings saved successfully.", type: "success" });
    } catch (error) {
      setStatus({
        text: error instanceof Error ? error.message : "Settings could not be saved. Please try again.",
        type: "error",
      });
    }
  };

  const handleLockToggle = () => {
    setPasswordStatus(null);
    setUnlockStatus(null);
    if (isStartingBalanceLocked) {
      setUnlockMethod(user.startingBalancePasswordHash && user.startingBalancePasswordSalt ? "pin" : "account");
      setUnlockPassword("");
      setShowUnlockPrompt(true);
      return;
    }

    if (!user.startingBalancePasswordHash || !user.startingBalancePasswordSalt) {
      setUnlockStatus({
        text: "Set a 4-digit PIN in the Security tab before locking the starting balance.",
        type: "error",
      });
      return;
    }
    setIsStartingBalanceLocked(true);
    try {
      onSave({ ...user, startingBalanceLocked: true });
      setUnlockStatus({ text: "Starting balance locked.", type: "success" });
    } catch (error) {
      setUnlockStatus({
        text: error instanceof Error ? error.message : "Could not save lock state.",
        type: "error",
      });
    }
  };

  const handleUnlockBalance = async () => {
    setUnlockStatus(null);
    try {
      if (unlockMethod === "account") {
        if (!unlockPassword) {
          setUnlockStatus({ text: "Enter your account password.", type: "error" });
          return;
        }
        if (unlockPassword !== user.password) {
          setUnlockStatus({ text: "Incorrect account password. Please try again.", type: "error" });
          return;
        }
      } else {
        if (!user.startingBalancePasswordHash || !user.startingBalancePasswordSalt) return;
        if (!/^\d{4}$/.test(unlockPassword)) {
          setUnlockStatus({ text: "Enter your 4-digit PIN.", type: "error" });
          return;
        }
        if (!(await verifyBalancePin(unlockPassword, user))) {
          setUnlockStatus({ text: "Incorrect PIN. Please try again.", type: "error" });
          return;
        }
      }
      setIsStartingBalanceLocked(false);
      setShowUnlockPrompt(false);
      setUnlockPassword("");
      onSave({ ...user, startingBalanceLocked: false });
      setUnlockStatus({ text: "Starting balance unlocked.", type: "success" });
      setPasswordStatus({ text: "Starting balance unlocked.", type: "success" });
    } catch {
      setUnlockStatus({ text: "PIN verification is unavailable in this browser.", type: "error" });
    }
  };

  const handleSaveBalancePassword = async () => {
    setPasswordStatus(null);
    if (!/^\d{4}$/.test(newBalancePassword)) {
      setPasswordStatus({ text: "Choose a PIN with exactly 4 digits.", type: "error" });
      return;
    }
    if (newBalancePassword !== confirmBalancePassword) {
      setPasswordStatus({ text: "The new PINs do not match.", type: "error" });
      return;
    }

    try {
      if (user.startingBalancePasswordHash) {
        if (resetBalancePinMode) {
          if (!currentBalancePassword || currentBalancePassword !== user.password) {
            setPasswordStatus({ text: "Enter your account password to reset the PIN.", type: "error" });
            return;
          }
        } else if (user.startingBalancePasswordSalt) {
          if (!(await verifyBalancePin(currentBalancePassword, user))) {
            setPasswordStatus({ text: "Enter your current PIN to change it, or use Reset PIN with your account password.", type: "error" });
            return;
          }
        } else {
          setPasswordStatus({ text: "This PIN cannot be verified. Use Reset PIN with your account password.", type: "error" });
          return;
        }
      }

      const salt = createBalancePinSalt();
      const passwordHash = await hashBalancePin(newBalancePassword, salt);
      onSave({
        ...user,
        startingBalancePasswordSalt: salt,
        startingBalancePasswordHash: passwordHash,
      });
      setCurrentBalancePassword("");
      setNewBalancePassword("");
      setConfirmBalancePassword("");
      setPasswordStatus({
        text: resetBalancePinMode ? "Starting balance PIN reset successfully." : "Starting balance PIN saved.",
        type: "success",
      });
      setResetBalancePinMode(false);
    } catch {
      setPasswordStatus({ text: "Could not save the PIN in this browser.", type: "error" });
    }
  };

  const handleToggleFeature = (key: keyof FeatureFlags) => {
    const nextFlags: FeatureFlags = {
      ...featureFlags,
      [key]: !featureFlags[key],
    };
    setFeatureFlags(nextFlags);
    // Persist immediately so sidebar + routing reflect the change at once
    onSave({ ...user, featureFlags: nextFlags });
  };

  const handleDisplayCurrencyChange = (nextCurrency: string) => {
    setDisplayCurrency(nextCurrency);
    try {
      onSave({ ...user, displayCurrency: nextCurrency });
      setStatus({ text: `Display currency updated to ${nextCurrency}.`, type: "success" });
    } catch (error) {
      setStatus({
        text: error instanceof Error ? error.message : "Could not update display currency.",
        type: "error",
      });
    }
  };

  const getScheduleStatus = (schedule: DefaultCostSchedule) => {
    const today = new Date();
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const activeSchedule = [...schedules]
      .filter((item) => item.startDate <= todayKey)
      .sort((left, right) => right.startDate.localeCompare(left.startDate))[0];

    if (schedule.startDate > todayKey) return "Scheduled";
    if (activeSchedule?.id === schedule.id) return "Active";
    return "Past";
  };

  const handleCreateSchedule = () => {
    const amount = Number(scheduleAmount);

    if (!scheduleName.trim() || !scheduleDate) {
      setScheduleStatus({ text: "Enter a name and start date.", type: "error" });
      return;
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      setScheduleStatus({ text: "Cost must be greater than zero.", type: "error" });
      return;
    }

    const nextSchedule = {
      id: editingScheduleId ?? crypto.randomUUID(),
      startDate: scheduleDate,
      name: scheduleName.trim(),
      amount,
    };
    const nextSchedules = (editingScheduleId
      ? schedules.map((schedule) =>
          schedule.id === editingScheduleId ? nextSchedule : schedule
        )
      : [...schedules, nextSchedule]
    ).sort((left, right) => right.startDate.localeCompare(left.startDate));

    try {
      onSave({ ...user, defaultCostSchedules: nextSchedules });
      setSchedules(nextSchedules);
    } catch (error) {
      setScheduleStatus({
        text: error instanceof Error ? error.message : "Cost schedule could not be saved.",
        type: "error",
      });
      return;
    }
    setScheduleName("");
    setScheduleDate("");
    setScheduleAmount("");
    setEditingScheduleId(null);
    setScheduleStatus({
      text: editingScheduleId
        ? "Cost schedule updated successfully."
        : "Cost schedule created successfully.",
      type: "success",
    });
  };

  const handleEditSchedule = (schedule: DefaultCostSchedule) => {
    setEditingScheduleId(schedule.id);
    setScheduleDate(schedule.startDate);
    setScheduleName(schedule.name);
    setScheduleAmount(String(schedule.amount));
    setScheduleStatus(null);
  };

  const handleClearScheduleForm = () => {
    setEditingScheduleId(null);
    setScheduleDate("");
    setScheduleName("");
    setScheduleAmount("");
    setScheduleStatus(null);
  };

  const handleDeleteSchedule = (id: string) => {
    const nextSchedules = schedules.filter((schedule) => schedule.id !== id);
    try {
      onSave({ ...user, defaultCostSchedules: nextSchedules });
      setSchedules(nextSchedules);
      setScheduleStatus({ text: "Cost schedule deleted.", type: "success" });
      if (editingScheduleId === id) handleClearScheduleForm();
    } catch (error) {
      setScheduleStatus({
        text: error instanceof Error ? error.message : "Cost schedule could not be deleted.",
        type: "error",
      });
    }
  };

  const parsedBalanceInput = currentBalanceInput.trim() === "" ? NaN : Number(currentBalanceInput);
  const parsedStartingBalance = startingBalance.trim() === "" ? NaN : Number(startingBalance);
  const shownTradingBalance = isBalanceManuallyEdited && Number.isFinite(parsedBalanceInput)
    ? parsedBalanceInput
    : Number.isFinite(parsedStartingBalance) && parsedStartingBalance !== user.startingBalance
      ? calculateCurrentBalance({ ...user, startingBalance: parsedStartingBalance, balanceAdjustment: 0 })
      : baseTradingBalance;
  const shownCurrentBalance = shownTradingBalance + (investmentIncluded ? openInvestmentTotal : 0);

  const sortMark = (key: "date" | "name" | "amount") => {
    if (scheduleSort.key !== key) return <ChevronsUpDown size={13} />;
    return scheduleSort.direction === "asc" ? <ChevronUp size={13} /> : <ChevronDown size={13} />;
  };

  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const thirtyDaysAgo = new Date(today);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const thirtyDaysAgoKey = `${thirtyDaysAgo.getFullYear()}-${String(thirtyDaysAgo.getMonth() + 1).padStart(2, "0")}-${String(thirtyDaysAgo.getDate()).padStart(2, "0")}`;
  const visibleSchedules = schedules
    .filter((schedule) => {
      const matchesName = schedule.name.toLowerCase().includes(scheduleSearch.trim().toLowerCase());
      const matchesDate = scheduleDateFilter === "all"
        || (scheduleDateFilter === "30days" && schedule.startDate >= thirtyDaysAgoKey && schedule.startDate <= todayKey)
        || (scheduleDateFilter === "year" && schedule.startDate.startsWith(String(today.getFullYear())));
      return matchesName && matchesDate;
    })
    .sort((left, right) => {
      const comparison = scheduleSort.key === "date"
        ? left.startDate.localeCompare(right.startDate)
        : scheduleSort.key === "name"
          ? left.name.localeCompare(right.name)
          : left.amount - right.amount;
      return scheduleSort.direction === "asc" ? comparison : -comparison;
    });

  const toggleScheduleSort = (key: "date" | "name" | "amount") => {
    setScheduleSort((current) => ({
      key,
      direction: current.key === key && current.direction === "asc" ? "desc" : "asc",
    }));
  };

  const handleExportApplicationData = () => {
    try {
      const backup = createApplicationBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `fintrack-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setBackupStatus({
        text: "Full FinTrack backup downloaded with all saved accounts, records, and app preferences.",
        type: "success",
      });
    } catch (error) {
      setBackupStatus({
        text: error instanceof Error ? error.message : "Could not export application data.",
        type: "error",
      });
    }
  };

  const handleExportApplicationExcel = () => {
    try {
      const counts = exportApplicationBackupExcel();
      setBackupStatus({
        text: `Complete Excel backup downloaded: ${counts.accounts} accounts, ${counts.transactions} trades, ${counts.investments} investments, ${counts.expenses} expenses, ${counts.incomes} income entries, ${counts.withdrawals} withdrawals, ${counts.costSchedules} cost schedules, and ${counts.storageKeys} full-app data keys.`,
        type: "success",
      });
    } catch (error) {
      setBackupStatus({
        text: error instanceof Error ? error.message : "Could not export application data to Excel.",
        type: "error",
      });
    }
  };

  const handleImportApplicationData = async (file?: File, format: "json" | "excel" = "json") => {
    if (!file) return;
    setBackupStatus(null);
    try {
      const validated = format === "excel"
        ? await readApplicationBackupExcelFile(file)
        : await readApplicationBackupFile(file);
      const { accounts, transactions, investments, expenses, incomes, withdrawals } = validated.recordCounts;
      const confirmed = await showConfirm(
        `Restore ${accounts} account${accounts === 1 ? "" : "s"} and all saved data (${transactions} trades, ${investments} investments, ${expenses} expenses, ${incomes} income entries, and ${withdrawals} withdrawals)? This replaces all FinTrack data in this browser. Export your current backup first if you may need it.`,
        "Restore full application backup",
      );
      if (!confirmed) return;
      restoreApplicationBackup(validated);
      window.location.reload();
    } catch (error) {
      await showAlert(error instanceof Error ? error.message : "Could not restore this backup.", "Import failed");
    } finally {
      if (backupInputRef.current) backupInputRef.current.value = "";
      if (excelBackupInputRef.current) excelBackupInputRef.current.value = "";
    }
  };

  return (
    <div className="page-content settings-page">
      {/* Page header */}
      <div className="settings-page-header">
        <div className="settings-header-info">
          <span className="eyebrow">ACCOUNT</span>
          <h1>Settings</h1>
          <p>Configure your account, security, trading costs, feature access, and backups.</p>
        </div>
        <div className="settings-header-stats">
          <div className="settings-stat-chip">
            <Wallet size={16} />
            <div>
              <small>Balance</small>
              <strong>{formatCurrency(shownCurrentBalance, currency)}</strong>
            </div>
          </div>
          <div className="settings-stat-chip">
            <BarChart3 size={16} />
            <div>
              <small>Trades</small>
              <strong>{user.transactions.length}</strong>
            </div>
          </div>
          <div className="settings-stat-chip">
            <TrendingUp size={16} />
            <div>
              <small>Currency</small>
              <strong>{displayCurrency}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Tab bar */}
      <nav className="settings-tab-bar" role="tablist" aria-label="Settings sections">
        {(
          [
            { id: "account",  icon: <Globe2 size={15} />,      label: "Account"       },
            { id: "security", icon: <ShieldCheck size={15} />, label: "Security"      },
            { id: "costs",    icon: <Database size={15} />,    label: "Trading Costs" },
            { id: "features", icon: <ToggleRight size={15} />, label: "Features"      },
            { id: "backup",   icon: <Download size={15} />,    label: "Backup"        },
          ] as { id: SettingsTab; icon: ReactNode; label: string }[]
        ).map(({ id, icon, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className={`settings-tab-btn ${activeTab === id ? "active" : ""}`}
            onClick={() => setActiveTab(id)}
          >
            {icon}
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* TAB: ACCOUNT */}
      {activeTab === "account" && (
        <div className="settings-tab-content">
          <div className="settings-two-col">

            {/* Starting balance card */}
            <section className="settings-card" id="settings-account-defaults">
              <div className="settings-card-header">
                <div className="settings-card-icon-wrap accent-blue"><Globe2 size={16} /></div>
                <div>
                  <h3>Account Defaults</h3>
                  <p>Starting balance, currency, and daily risk limit.</p>
                </div>
              </div>

              <div className="settings-fields">
                <div className="settings-field-block">
                  <div className="settings-balance-label-row">
                    <label htmlFor="settings-starting-balance">Starting Balance</label>
                    <button
                      type="button"
                      onClick={handleLockToggle}
                      className={`settings-lock-button ${isStartingBalanceLocked ? "locked" : "unlocked"}`}
                      title={isStartingBalanceLocked ? "Click to unlock" : "Click to lock"}
                      aria-pressed={isStartingBalanceLocked}
                    >
                      {isStartingBalanceLocked ? <Lock size={13} /> : <LockOpen size={13} />}
                      {isStartingBalanceLocked ? "Locked" : "Unlocked"}
                    </button>
                  </div>
                  <input
                    id="settings-starting-balance"
                    type="number"
                    min="0"
                    value={startingBalance}
                    onChange={(e) => {
                      if (!isStartingBalanceLocked) {
                        setStartingBalance(e.target.value);
                        setStatus(null);
                      }
                    }}
                    disabled={isStartingBalanceLocked}
                    placeholder="50000"
                    className={isStartingBalanceLocked ? "settings-locked-input" : undefined}
                  />
                  <span className="settings-field-help">Opening amount used to calculate your trading balance.</span>

                  {showUnlockPrompt && isStartingBalanceLocked && (
                    <div className="balance-unlock-form">
                      <label>
                        {unlockMethod === "pin" ? "4-digit PIN" : "Account password"}
                        <input
                          type="password"
                          inputMode={unlockMethod === "pin" ? "numeric" : undefined}
                          pattern={unlockMethod === "pin" ? "[0-9]*" : undefined}
                          maxLength={unlockMethod === "pin" ? 4 : undefined}
                          autoComplete="current-password"
                          value={unlockPassword}
                          onChange={(e) => {
                            setUnlockPassword(unlockMethod === "pin" ? e.target.value.replace(/\D/g, "").slice(0, 4) : e.target.value);
                            setUnlockStatus(null);
                          }}
                          onKeyDown={(e) => { if (e.key === "Enter") void handleUnlockBalance(); }}
                          placeholder={unlockMethod === "pin" ? "Enter 4-digit PIN" : "Enter account password"}
                        />
                      </label>
                      <button type="button" className="primary-button" onClick={() => void handleUnlockBalance()}><LockOpen size={15} /> Unlock</button>
                      <button type="button" className="secondary-button" onClick={() => { setShowUnlockPrompt(false); setUnlockPassword(""); setUnlockStatus(null); }}>Cancel</button>
                      <button type="button" className="balance-pin-reset-button" onClick={() => { setUnlockMethod(unlockMethod === "pin" ? "account" : "pin"); setUnlockPassword(""); setUnlockStatus(null); }}>
                        {unlockMethod === "pin" ? "Use account password" : "Use 4-digit PIN"}
                      </button>
                    </div>
                  )}
                  {unlockStatus && (
                    <div className={unlockStatus.type === "success" ? "field-hint" : "error-message"} role="status">
                      {unlockStatus.text}{" "}
                      {unlockStatus.text.includes("Security tab") && (
                        <button
                          type="button"
                          className="balance-pin-reset-button"
                          onClick={() => {
                            setActiveTab("security");
                            setUnlockStatus(null);
                          }}
                        >
                          Go to Security
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="settings-field-block">
                  <label htmlFor="settings-display-currency"><span className="settings-field-label">Display Currency</span></label>
                  <select
                    id="settings-display-currency"
                    value={displayCurrency}
                    onChange={(e) => handleDisplayCurrencyChange(e.target.value)}
                  >
                    <option value="INR">Indian Rupee (INR)</option>
                    <option value="USD">US Dollar (USD)</option>
                    <option value="GBP">British Pound (GBP)</option>
                    <option value="CAD">Canadian Dollar (CAD)</option>
                    <option value="JPY">Japanese Yen (JPY)</option>
                  </select>
                  <span className="settings-field-help">
                    {getCurrencyRateDate() ? `Rate date: ${getCurrencyRateDate()}.` : "Exchange rates loading."} Amounts you enter stay in {currency}.
                  </span>
                </div>

                <div className="settings-field-block">
                  <label htmlFor="settings-daily-loss"><span className="settings-field-label">Daily Loss Limit</span></label>
                  <input
                    id="settings-daily-loss"
                    type="number"
                    min="0"
                    step="1"
                    inputMode="decimal"
                    value={dailyLossLimit}
                    onChange={(e) => {
                      setDailyLossLimit(e.target.value);
                      setStatus(null);
                    }}
                    placeholder="0"
                  />
                  <span className="settings-field-help">Dashboard warning triggers when today's loss hits this amount. Set 0 to disable.</span>
                </div>
              </div>
            </section>

            {/* Balance overview card */}
            <section className="settings-card" id="settings-account-summary">
              <div className="settings-card-header">
                <div className="settings-card-icon-wrap accent-green"><Wallet size={16} /></div>
                <div>
                  <h3>Balance Overview</h3>
                  <p>Current snapshot. Edit balance directly if needed.</p>
                </div>
              </div>

              <div className="settings-balance-overview">
                <div className="settings-balance-big">
                  <span className="settings-balance-label">Current Balance</span>
                  {isEditingBalance ? (
                    <div className="settings-balance-editor">
                      <label htmlFor="settings-current-balance">{currency}</label>
                      <input
                        id="settings-current-balance"
                        type="number"
                        min="0"
                        step="0.01"
                        value={currentBalanceInput}
                        onChange={(e) => {
                          setCurrentBalanceInput(e.target.value);
                          setIsBalanceManuallyEdited(true);
                          setStatus(null);
                        }}
                        onKeyDown={(e) => { if (e.key === "Enter") setIsEditingBalance(false); }}
                        autoFocus
                        placeholder="0.00"
                      />
                      <button type="button" onClick={() => setIsEditingBalance(false)} className="settings-icon-button" title="Done">
                        <Check size={18} />
                      </button>
                    </div>
                  ) : (
                    <div className="settings-balance-value">
                      <strong>{formatCurrency(shownCurrentBalance, currency)}</strong>
                      <button
                        type="button"
                        onClick={() => {
                          if (!isBalanceManuallyEdited) {
                            setCurrentBalanceInput(String(shownTradingBalance));
                          }
                          setIsEditingBalance(true);
                        }}
                        className="settings-icon-button"
                        title="Edit trading balance"
                      >
                        <Pencil size={15} />
                      </button>
                    </div>
                  )}
                  {isEditingBalance && investmentIncluded && openInvestmentTotal > 0 && (
                    <span className="settings-field-help">
                      Editing trading balance only (open investments are added automatically).
                    </span>
                  )}
                </div>

                <div className="settings-overview-stats">
                  <div className="settings-overview-stat">
                    <span>Transactions</span>
                    <strong>{user.transactions.length}</strong>
                  </div>
                  <div className="settings-overview-stat">
                    <span>Starting balance</span>
                    <strong>{formatCurrency(user.startingBalance, currency)}</strong>
                  </div>
                  <div className="settings-overview-stat">
                    <span>Withdrawals</span>
                    <strong>{user.withdrawals?.length ?? 0}</strong>
                  </div>
                  <div className="settings-overview-stat">
                    <span>Investments</span>
                    <strong>{user.investments?.length ?? 0}</strong>
                  </div>
                </div>

                <div className="settings-toggle-row">
                  <div className="settings-toggle-info">
                    <ArrowUpDown size={15} />
                    <div>
                      <strong>Include Investments in Balance</strong>
                      <span>{investmentIncluded ? "Balance = Trading + Investments" : "Balance = Trading only"}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setInvestmentIncluded((v) => !v);
                      setStatus(null);
                    }}
                    className={`fm-toggle-switch ${investmentIncluded ? "on" : "off"}`}
                    aria-checked={investmentIncluded}
                    role="switch"
                    aria-label="Include investments in balance"
                  >
                    <span className="fm-toggle-thumb" />
                  </button>
                </div>

                <div className="settings-toggle-row">
                  <div className="settings-toggle-info">
                    <ArrowUpDown size={15} />
                    <div>
                      <strong>Income tracking</strong>
                      <span>Turn OFF to hide the income summary cards on the dashboard</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIncomeTrackingEnabled((value) => !value);
                      setStatus(null);
                    }}
                    className={`fm-toggle-switch ${incomeTrackingEnabled ? "on" : "off"}`}
                    aria-checked={incomeTrackingEnabled}
                    role="switch"
                    aria-label="Income tracking"
                  >
                    <span className="fm-toggle-thumb" />
                  </button>
                </div>

                <div className="settings-toggle-row">
                  <div className="settings-toggle-info">
                    <ArrowUpDown size={15} />
                    <div>
                      <strong>Expense tracking</strong>
                      <span>Turn OFF to exclude expenses from the balance and hide the expense summary cards</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setExpenseTrackingEnabled((value) => !value);
                      setStatus(null);
                    }}
                    className={`fm-toggle-switch ${expenseTrackingEnabled ? "on" : "off"}`}
                    aria-checked={expenseTrackingEnabled}
                    role="switch"
                    aria-label="Expense tracking"
                  >
                    <span className="fm-toggle-thumb" />
                  </button>
                </div>
              </div>
            </section>
          </div>

          {/* Save bar */}
          <div className="settings-save-bar">
            {status && (
              <div className={status.type === "success" ? "field-hint" : "error-message"} role="status">
                {status.text}
              </div>
            )}
            <button type="button" className="primary-button" onClick={handleSave}><Save size={16} /> Save Settings</button>
          </div>
        </div>
      )}

      {/* TAB: SECURITY */}
      {activeTab === "security" && (
        <div className="settings-tab-content">
          <section className="settings-card settings-card-full" id="settings-balance-security">
            <div className="settings-card-header">
              <div className="settings-card-icon-wrap accent-amber"><KeyRound size={16} /></div>
              <div>
                <h3>Starting Balance PIN</h3>
                <p>{resetBalancePinMode ? "Verify your account password and choose a new 4-digit PIN." : user.startingBalancePasswordHash ? "Update the PIN required to unlock your starting balance." : "Set a 4-digit PIN to lock your starting balance."}</p>
              </div>
              <span className={`settings-pin-badge ${user.startingBalancePasswordHash ? "set" : "unset"}`}>
                {user.startingBalancePasswordHash ? "PIN SET" : "SETUP REQUIRED"}
              </span>
            </div>

            <div className="balance-password-fields">
              {user.startingBalancePasswordHash && (
                <label>
                  {resetBalancePinMode ? "Account password" : "Current PIN"}
                  <input
                    type="password"
                    inputMode={resetBalancePinMode ? undefined : "numeric"}
                    pattern={resetBalancePinMode ? undefined : "[0-9]*"}
                    maxLength={resetBalancePinMode ? undefined : 4}
                    autoComplete="current-password"
                    value={currentBalancePassword}
                    onChange={(e) => setCurrentBalancePassword(
                      resetBalancePinMode ? e.target.value : e.target.value.replace(/\D/g, "").slice(0, 4)
                    )}
                    onKeyDown={(e) => { if (e.key === "Enter") void handleSaveBalancePassword(); }}
                    placeholder={resetBalancePinMode ? "Account password" : "Current 4-digit PIN"}
                  />
                </label>
              )}
              <label>
                New 4-digit PIN
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  autoComplete="new-password"
                  value={newBalancePassword}
                  onChange={(e) => setNewBalancePassword(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  onKeyDown={(e) => { if (e.key === "Enter") void handleSaveBalancePassword(); }}
                  placeholder="4 digits"
                />
              </label>
              <label>
                Confirm PIN
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  autoComplete="new-password"
                  value={confirmBalancePassword}
                  onChange={(e) => setConfirmBalancePassword(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  onKeyDown={(e) => { if (e.key === "Enter") void handleSaveBalancePassword(); }}
                  placeholder="Re-enter 4 digits"
                />
              </label>
              <button type="button" className="primary-button" onClick={() => void handleSaveBalancePassword()}>
                <KeyRound size={15} /> {resetBalancePinMode ? "Reset PIN" : user.startingBalancePasswordHash ? "Update PIN" : "Set PIN"}
              </button>
            </div>

            {user.startingBalancePasswordHash && (
              <button type="button" className="balance-pin-reset-button"
                onClick={() => { setResetBalancePinMode((a) => !a); setCurrentBalancePassword(""); setNewBalancePassword(""); setConfirmBalancePassword(""); setPasswordStatus(null); }}>
                {resetBalancePinMode ? "Cancel PIN reset" : "Forgot PIN? Reset with account password"}
              </button>
            )}
            {passwordStatus && (
              <div className={passwordStatus.type === "success" ? "field-hint" : "error-message"} role="status">
                {passwordStatus.text}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB: TRADING COSTS */}
      {activeTab === "costs" && (
        <div className="settings-tab-content">
          <section className="settings-card settings-card-full default-cost-panel" id="settings-cost-schedules">
            <div className="settings-card-header">
              <div className="settings-card-icon-wrap accent-purple"><Database size={16} /></div>
              <div>
                <h3>Default Cost Schedules</h3>
                <p>Create dated costs that apply automatically when you add a transaction.</p>
              </div>
              <span className="live-badge">DATE BASED</span>
            </div>

            <div className="default-cost-create">
              <div className="cost-create-heading">
                <div className="create-card-icon"><Plus size={18} /></div>
                <div>
                  <strong>{editingScheduleId ? "Edit Cost Schedule" : "Add Cost Schedule"}</strong>
                  <span>Set a start date, name, and cost amount.</span>
                </div>
              </div>
              <div className="default-cost-fields">
                <label>
                  <span className="cost-field-label">Start date <span className="required-mark">*</span></span>
                  <input
                    type="date"
                    required
                    value={scheduleDate}
                    onChange={(e) => setScheduleDate(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") handleCreateSchedule(); }}
                  />
                </label>
                <label>
                  <span className="cost-field-label">Name <span className="required-mark">*</span></span>
                  <input
                    required
                    value={scheduleName}
                    onChange={(e) => setScheduleName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") handleCreateSchedule(); }}
                    placeholder="e.g. Brokerage, Service Fee"
                  />
                </label>
                <label>
                  <span className="cost-field-label">Cost ({currency}) <span className="required-mark">*</span></span>
                  <div className="cost-amount-input">
                    <span>{new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 }).formatToParts(0).find((p) => p.type === "currency")?.value ?? currency}</span>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      value={scheduleAmount}
                      onChange={(e) => setScheduleAmount(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") handleCreateSchedule(); }}
                      placeholder="500"
                    />
                  </div>
                </label>
                <div className="cost-form-actions">
                  <button type="button" className="secondary-button clear-cost-button" onClick={handleClearScheduleForm}><RotateCcw size={15} /> Clear</button>
                  <button type="button" className="primary-button create-cost-button" onClick={handleCreateSchedule}><Plus size={16} /> {editingScheduleId ? "Update" : "Add Schedule"}</button>
                </div>
              </div>
            </div>

            {scheduleStatus && (
              <div className={scheduleStatus.type === "success" ? "field-hint" : "error-message"} role="status">
                {scheduleStatus.text}
              </div>
            )}

            <div className="default-cost-history">
              <div className="history-heading">
                <div className="history-title">
                  <span className="history-icon"><ListFilter size={17} /></span>
                  <div><strong>Full history</strong><span>Every dated default cost</span></div>
                </div>
                <div className="history-controls">
                  <label className="history-search">
                    <Search size={15} />
                    <input value={scheduleSearch} onChange={(e) => setScheduleSearch(e.target.value)} placeholder="Search by name..." aria-label="Search cost schedules" />
                  </label>
                  <label className="history-date-filter">
                    <CalendarDays size={15} />
                    <select value={scheduleDateFilter} onChange={(e) => setScheduleDateFilter(e.target.value)} aria-label="Filter by date">
                      <option value="all">All dates</option>
                      <option value="30days">Last 30 days</option>
                      <option value="year">This year</option>
                    </select>
                  </label>
                </div>
              </div>

              {schedules.length > 0 ? (
                <div className="table-wrapper">
                  <table className="transaction-table default-cost-table">
                    <thead>
                      <tr>
                        <th><button type="button" className="cost-sort-button" onClick={() => toggleScheduleSort("date")}>Start date {sortMark("date")}</button></th>
                        <th><button type="button" className="cost-sort-button" onClick={() => toggleScheduleSort("name")}>Name {sortMark("name")}</button></th>
                        <th><button type="button" className="cost-sort-button" onClick={() => toggleScheduleSort("amount")}>Cost ({currency}) {sortMark("amount")}</button></th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleSchedules.map((schedule) => {
                        const sv = getScheduleStatus(schedule);
                        return (
                          <tr key={schedule.id}>
                            <td>{new Date(`${schedule.startDate}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</td>
                            <td><strong>{schedule.name}</strong></td>
                            <td className="amount">{formatCurrency(schedule.amount, currency)}</td>
                            <td><span className={`schedule-badge ${sv.toLowerCase()}`}>{sv}</span></td>
                            <td>
                              <div className="row-actions">
                                <button type="button" className="edit-button" onClick={() => handleEditSchedule(schedule)} title="Edit"><Pencil size={15} /></button>
                                <button type="button" className="delete-button" onClick={() => handleDeleteSchedule(schedule.id)} title="Delete"><Trash2 size={15} /></button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {visibleSchedules.length === 0 && <div className="cost-filter-empty">No schedules match these filters.</div>}
                  <div className="cost-table-footer">Showing {visibleSchedules.length} of {schedules.length} {schedules.length === 1 ? "record" : "records"}</div>
                </div>
              ) : (
                <div className="empty-schedule">No dated costs yet. Create your first schedule above.</div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB: FEATURES */}
      {activeTab === "features" && (
        <div className="settings-tab-content">
          <section className="settings-card settings-card-full feature-management-panel" id="settings-features">
            <div className="settings-card-header">
              <div className="settings-card-icon-wrap accent-blue"><ToggleRight size={16} /></div>
              <div>
                <h3>Feature Management</h3>
                <p>Turn modules ON to enable them or OFF to hide and disable them across your application.</p>
              </div>
              <span className="live-badge">MODULES</span>
            </div>

            <div className="features-grid">
              {(
                [
                  { key: "income"                 as const, label: "Income",                 description: "Track salary, dividends, and other income outside trading." },
                  { key: "expenses"               as const, label: "Expenses",               description: "Track personal spending and include it in your balance." },
                  { key: "transactions"           as const, label: "Transactions",             description: "Full trading ledger. Add, edit, and review every profit and loss entry." },
                  { key: "tradeSignal"             as const, label: "Trade Signals",            description: "Live market signals, fear & greed index, and VIX momentum indicators." },
                  { key: "analytics"               as const, label: "Analytics",                description: "Deep performance charts, drawdown analysis, and trading pattern insights." },
                  { key: "profitLoss"              as const, label: "P&L",                      description: "Monthly profit and loss calendar with detailed day-level breakdowns." },
                  { key: "withdrawals"             as const, label: "Withdrawals",              description: "Track and manage fund withdrawals with method and status records." },
                  { key: "reports"                 as const, label: "Reports",                  description: "Exportable monthly reports with month-locking for finalized periods." },
                  { key: "weeklyAnalysis"          as const, label: "Weekly Analysis",          description: "Week-over-week performance trends and trade import from broker statements." },
                  { key: "investment"              as const, label: "Investment",               description: "Portfolio tracker for stocks, mutual funds, crypto, gold, and FDs." },
                  { key: "diversificationAnalysis" as const, label: "Diversification Analysis", description: "Visual breakdown of your portfolio allocation across asset classes." },
                  { key: "rebalancePlanner"        as const, label: "Rebalancing Planner",      description: "Target-weight rebalancing tool to keep your portfolio allocation on track." },
                  { key: "chat"                    as const, label: "Chat Assistant",          description: "Ask questions about your saved money data in a chat, and add records from the chat." },
                  { key: "aiAnalysis"              as const, label: "AI Analysis",              description: "AI-powered trade review, pattern detection, and smart entry suggestions." },
                  { key: "scenarioLab"             as const, label: "Scenario Lab",             description: "What-if simulation tool to model risk and project trading outcomes." },
                  { key: "notifications"           as const, label: "Notifications",            description: "Daily trading reminders and weekday check-in notification history." },
                ] as const
              ).map(({ key, label, description }) => {
                const enabled = featureFlags[key] !== false;
                return (
                  <div key={key} className={`feature-card ${enabled ? "enabled" : "disabled"}`}>
                    <div className="feature-card-top">
                      <div className="feature-card-meta">
                        <strong>{label}</strong>
                        <span className={`feature-status-pill ${enabled ? "on" : "off"}`}>
                          {enabled ? "On" : "Off"}
                        </span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        aria-label={`${enabled ? "Disable" : "Enable"} ${label}`}
                        className={`fm-toggle-switch ${enabled ? "on" : "off"}`}
                        onClick={() => handleToggleFeature(key)}
                      >
                        <span className="fm-toggle-thumb" />
                      </button>
                    </div>
                    <p className="feature-card-desc">{description}</p>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* TAB: BACKUP */}
      {activeTab === "backup" && (
        <div className="settings-tab-content">
          <section className="settings-card settings-card-full application-data-panel" id="settings-data-backup">
            <div className="settings-card-header">
              <div className="settings-card-icon-wrap accent-green"><Database size={16} /></div>
              <div>
                <h3>Application Data</h3>
                <p>Back up or restore all FinTrack accounts, records, settings, and saved views.</p>
              </div>
            </div>

            <div className="settings-backup-grid">
              <div className="settings-backup-card export">
                <div className="settings-backup-card-icon"><Download size={22} /></div>
                <div className="settings-backup-card-body">
                  <strong>Export Full Backup</strong>
                  <p>Save every account and all FinTrack data as JSON or a readable Excel workbook.</p>
                </div>
                <div className="settings-backup-card-actions">
                  <button type="button" className="secondary-button" onClick={handleExportApplicationData}><Download size={15} /> Export JSON</button>
                  <button type="button" className="secondary-button" onClick={handleExportApplicationExcel}><Download size={15} /> Export Excel</button>
                </div>
              </div>

              <div className="settings-backup-card import">
                <div className="settings-backup-card-icon"><Upload size={22} /></div>
                <div className="settings-backup-card-body">
                  <strong>Import Full Backup</strong>
                  <p>Restore a validated full FinTrack JSON or Excel backup to this browser.</p>
                </div>
                <div className="settings-backup-card-actions">
                  <input ref={backupInputRef} className="application-backup-file" type="file" accept=".json,application/json" aria-label="Choose FinTrack JSON backup" onChange={(e) => void handleImportApplicationData(e.target.files?.[0])} />
                  <input ref={excelBackupInputRef} className="application-backup-file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-label="Choose FinTrack Excel backup" onChange={(e) => void handleImportApplicationData(e.target.files?.[0], "excel")} />
                  <button type="button" className="primary-button" onClick={() => backupInputRef.current?.click()}><Upload size={15} /> Import JSON</button>
                  <button type="button" className="primary-button" onClick={() => excelBackupInputRef.current?.click()}><Upload size={15} /> Import Excel</button>
                </div>
              </div>
            </div>

            <div className="settings-backup-notice">
              <ShieldCheck size={15} />
              <span>Full backups include account credentials, PIN data, financial records, preferences, and saved views. Keep backup files private. Import replaces all FinTrack data in this browser.</span>
            </div>

            {backupStatus && (
              <div className={backupStatus.type === "success" ? "field-hint" : "error-message"} role="status">
                {backupStatus.text}
              </div>
            )}
          </section>
        </div>
      )}

    </div>
  );
};

export default Settings;
