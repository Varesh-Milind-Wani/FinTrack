import { Banknote, Bell, BellRing, CircleDollarSign, LayoutDashboard, Menu, Plus, ReceiptText, X } from "lucide-react";
import { lazy, Suspense, useState, useEffect, useLayoutEffect, useRef } from "react";

import Sidebar from "./components/Sidebar";
import AddTransactionModal from "./components/AddTransactionModal";
import { useAppDialog } from "./components/AppDialog";
import { useTheme } from "./hooks/useTheme";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Analytics = lazy(() => import("./pages/Analytics"));
const ProfitLoss = lazy(() => import("./pages/ProfitLoss"));
const Settings = lazy(() => import("./pages/Settings"));
const Login = lazy(() => import("./pages/Login"));
const Transactions = lazy(() => import("./pages/Transactions"));
const TradeSignal = lazy(() => import("./pages/TradeSignal"));
const Withdrawals = lazy(() => import("./pages/Withdrawals"));
const Chat = lazy(() => import("./pages/Chat"));
const AIAnalysis = lazy(() => import("./pages/AIAnalysis"));
const InvestmentPage = lazy(() => import("./pages/Investment"));
const Expenses = lazy(() => import("./pages/Expenses"));
const Income = lazy(() => import("./pages/Income"));
const Lend = lazy(() => import("./pages/Lend"));
const Reports = lazy(() => import("./pages/Reports"));
const WeeklyAnalysis = lazy(() => import("./pages/WeeklyAnalysis"));
const Profile = lazy(() => import("./pages/Profile"));
const ScenarioLab = lazy(() => import("./pages/ScenarioLab"));
const Notifications = lazy(() => import("./pages/Notifications"));
const DiversificationAnalysis = lazy(() => import("./pages/DiversificationAnalysis"));
const RebalancePlanner = lazy(() => import("./pages/RebalancePlanner"));

import {
  addStorageChangeListener,
  getCurrentUser,
  logoutUser,
  updateUser,
  defaultFeatureFlags,
  isFeatureEnabled,
} from "./utils/storage";
import { calculateCurrentBalance } from "./utils/balance";
import { getMonthKey, getMonthLabel, isTransactionMonthLocked } from "./utils/monthLocks";
import { getTransactionDateValidationError } from "./utils/tradingDates";
import { getDailyTradingReminder, getUnreadWeekdayNotificationCount, markWeekdayNotificationsRead, recordWeekdayNotification, type DailyTradingReminder } from "./utils/weekdayNotifications";
import { checkAndTriggerExpenseReminder } from "./utils/expenseReminder";
import { setCurrencyDisplay } from "./utils/money";
import { mergeRecordsById } from "./utils/recordDataTransfer";
import { fetchLatestExchangeRates, readCachedExchangeRates } from "./services/exchangeRates";

import type {
  Expense,
  FeatureFlags,
  Investment,
  Transaction,
  UserAccount,
} from "./types/finance";

type AppPage =
  | "dashboard"
  | "transactions"
  | "trade-signal"
  | "analytics"
  | "profitloss"
  | "reports"
  | "weekly-analysis"
  | "notifications"
  | "withdrawals"
  | "income"
  | "settings"
  | "chat"
  | "money-chat"
  | "ai-analysis"
  | "investment"
  | "expenses"
  | "lend"
  | "profile"
  | "scenario-lab"
  | "diversification-analysis"
  | "rebalance-planner";

const AppLoader = () => (
  <div className="app-loading-screen" role="status" aria-live="polite" aria-label="Loading FinTrack">
    <div className="app-loading-mark"><CircleDollarSign size={25} /></div>
    <strong>FinTrack</strong>
    <span>Loading your workspace…</span>
    <div className="app-loading-track" aria-hidden="true"><span /></div>
  </div>
);

/** Shown when a user navigates directly to a disabled feature. */
const DisabledFeaturePage = ({ name, onGoHome }: { name: string; onGoHome: () => void }) => (
  <div className="page-content disabled-feature-page">
    <div className="disabled-feature-inner">
      <div className="disabled-feature-icon" aria-hidden="true">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
        </svg>
      </div>
      <strong className="disabled-feature-title">{name} is disabled</strong>
      <p className="disabled-feature-body">
        This module has been turned off. Enable it in{" "}
        <button type="button" className="disabled-feature-link" onClick={onGoHome}>
          Settings → Feature Management
        </button>{" "}
        to restore access.
      </p>
      <button type="button" className="primary-button" onClick={onGoHome}>
        Go to Settings
      </button>
    </div>
  </div>
);

const QuickExpenseDialog = ({ currency, onClose, onSave }: { currency: string; onClose: () => void; onSave: (expense: Expense) => void }) => {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Other");
  const [date, setDate] = useState(() => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`; });
  const [note, setNote] = useState("");
  const save = () => {
    const value = Number(amount);
    if (!name.trim() || !Number.isFinite(value) || value <= 0) return;
    onSave({ id: crypto.randomUUID(), name: name.trim(), category, categories: [category], amount: value, date, note: note.trim() });
  };
  return <div className="modal-overlay" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><div className="transaction-modal expense-modal" role="dialog" aria-modal="true" aria-labelledby="quick-expense-title"><div className="modal-header"><div><span className="eyebrow">PERSONAL FINANCE</span><h2 id="quick-expense-title">Add expense</h2></div><button type="button" className="close-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div><div className="modal-body"><div className="form-grid"><label>Expense<input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Groceries" /></label><label>Amount ({currency})<input type="number" min="0.01" step="0.01" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></label><label>Category<select value={category} onChange={(event) => setCategory(event.target.value)}>{["Food", "Bills", "Transport", "Shopping", "Health", "Other"].map((item) => <option key={item}>{item}</option>)}</select></label><label>Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label></div><label className="expense-note">Note<textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional note" /></label></div><div className="modal-footer"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button type="button" className="primary-button" onClick={save} disabled={!name.trim() || !amount || Number(amount) <= 0}>Save expense</button></div></div></div>;
};

/** Maps each page key to the FeatureFlags key that guards it. */
const PAGE_FEATURE_MAP: Partial<Record<AppPage, keyof FeatureFlags>> = {
  income: "income",
  lend: "lend",
  expenses: "expenses",
  transactions: "transactions",
  "trade-signal": "tradeSignal",
  analytics: "analytics",
  profitloss: "profitLoss",
  withdrawals: "withdrawals",
  reports: "reports",
  "weekly-analysis": "weeklyAnalysis",
  investment: "investment",
  "diversification-analysis": "diversificationAnalysis",
  "rebalance-planner": "rebalancePlanner",
  "ai-analysis": "aiAnalysis",
  chat: "chat",
  "money-chat": "moneyChat",
  "scenario-lab": "scenarioLab",
  notifications: "notifications",
};

const TRANSACTION_DEPENDENT_PAGES: AppPage[] = [
  "trade-signal", "analytics", "profitloss", "withdrawals", "reports", "weekly-analysis",
  "investment", "diversification-analysis", "rebalance-planner", "chat", "ai-analysis", "scenario-lab", "notifications",
];

/** Human-readable labels for disabled-feature screen. */
const PAGE_LABELS: Partial<Record<AppPage, string>> = {
  income: "Income",
  expenses: "Expenses",
  transactions: "Transactions",
  "trade-signal": "Trade Signals",
  analytics: "Analytics",
  profitloss: "P&L",
  withdrawals: "Withdrawals",
  reports: "Reports",
  "weekly-analysis": "Weekly Analysis",
  investment: "Investment",
  "diversification-analysis": "Diversification Analysis",
  "rebalance-planner": "Rebalancing Planner",
  "ai-analysis": "AI Analysis",
  chat: "Chat Assistant",
  "money-chat": "Money Chat",
  "scenario-lab": "Scenario Lab",
  notifications: "Notifications",
};

/** Page titles for the top bar breadcrumb and mobile navigation. */
const PAGE_TITLES: Record<AppPage, string> = {
  dashboard: "Dashboard",
  transactions: "Transactions",
  "trade-signal": "Trade Signal",
  analytics: "Analytics",
  profitloss: "Profit & Loss",
  reports: "Reports",
  "weekly-analysis": "Weekly Analysis",
  notifications: "Notifications",
  withdrawals: "Withdrawals",
  income: "Income",
  settings: "Settings",
  chat: "Chat Assistant",
  "money-chat": "Money Chat",
  "ai-analysis": "AI Analysis",
  investment: "Investment",
  expenses: "Expenses",
  lend: "Lend",
  profile: "Profile",
  "scenario-lab": "Scenario Lab",
  "diversification-analysis": "Diversification Analysis",
  "rebalance-planner": "Rebalancing Planner",
};

const APP_PAGES: AppPage[] = [
  "dashboard",
  "transactions",
  "trade-signal",
  "analytics",
  "profitloss",
  "reports",
  "weekly-analysis",
  "notifications",
  "withdrawals",
  "income",
  "settings",
  "chat",
  "money-chat",
  "ai-analysis",
  "investment",
  "expenses",
  "lend",
  "profile",
  "scenario-lab",
  "diversification-analysis",
  "rebalance-planner",
];

const getPageFromHash = (): AppPage | null => {
  try {
    const raw = window.location.hash.replace(/^#\/?/, "").trim();
    return APP_PAGES.includes(raw as AppPage) ? (raw as AppPage) : null;
  } catch {
    return null;
  }
};

const getSavedPage = (userId: string): AppPage => {
  const hashPage = getPageFromHash();
  if (hashPage) return hashPage;
  try {
    const savedPage = localStorage.getItem(`fintrack_active_page_${userId}`);
    return APP_PAGES.includes(savedPage as AppPage) ? (savedPage as AppPage) : "dashboard";
  } catch {
    return "dashboard";
  }
};

const App = () => {
  const { alert: showAlert, confirm: showConfirm } = useAppDialog();
  const { theme, setTheme } = useTheme();
  const [user, setUser] =
    useState<UserAccount | null>(
      () => getCurrentUser()
    );
  const [, setExchangeRateVersion] = useState(0);

  useEffect(() => {
    if (!user) {
      setCurrencyDisplay("INR", null);
      return;
    }
    const targetCurrency = user.displayCurrency ?? user.currency ?? "INR";
    const cachedRates = readCachedExchangeRates();
    setCurrencyDisplay(targetCurrency, cachedRates);
    if (cachedRates) setExchangeRateVersion((version) => version + 1);

    const controller = new AbortController();
    let active = true;
    let lastRefreshAttempt = Date.now();
    const refreshRates = () => {
      lastRefreshAttempt = Date.now();
      void fetchLatestExchangeRates(controller.signal).then((snapshot) => {
      if (!active) return;
      setCurrencyDisplay(targetCurrency, snapshot);
      setExchangeRateVersion((version) => version + 1);
      }).catch(() => {
        // When rates are unavailable, formatters retain the source currency instead of mislabeling values.
      });
    };
    refreshRates();
    const timer = window.setInterval(refreshRates, 24 * 60 * 60 * 1000);
    const refreshOnReturn = () => {
      if (document.visibilityState === "visible" && Date.now() - lastRefreshAttempt >= 20 * 60 * 60 * 1000) refreshRates();
    };
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => { active = false; controller.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", refreshOnReturn); };
  }, [user?.id, user?.currency, user?.displayCurrency]);

  const [activePage, setActivePage] = useState<AppPage>(() => {
    const currentUser = getCurrentUser();
    return currentUser ? getSavedPage(currentUser.id) : (getPageFromHash() ?? "dashboard");
  });
  const [isPageTransitioning, setIsPageTransitioning] = useState(false);
  const pageTransitionTimer = useRef<number | null>(null);

  useEffect(() => () => {
    if (pageTransitionTimer.current !== null) window.clearTimeout(pageTransitionTimer.current);
  }, []);

  const resetPageScroll = () => {
    const targets = [
      document.scrollingElement,
      document.documentElement,
      document.body,
      ...document.querySelectorAll<HTMLElement>("body *"),
    ].filter((element): element is HTMLElement => element instanceof HTMLElement);
    targets.forEach((element) => {
      const overflowY = window.getComputedStyle(element).overflowY;
      if (element === document.documentElement || element === document.body || element === document.scrollingElement ||
          element.matches(".main-area, .app-content-shell, .app-layout") || overflowY === "auto" || overflowY === "scroll") {
        element.scrollTop = 0;
        element.scrollLeft = 0;
      }
    });
    window.scrollTo(0, 0);
  };

  useLayoutEffect(() => {
    let secondFrame = 0;
    resetPageScroll();
    const firstFrame = window.requestAnimationFrame(() => {
      resetPageScroll();
      secondFrame = window.requestAnimationFrame(resetPageScroll);
    });
    const settleTimer = window.setTimeout(resetPageScroll, 90);
    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
      window.clearTimeout(settleTimer);
    };
  }, [activePage]);

  const [modalOpen, setModalOpen] =
    useState(false);
  const [quickExpenseOpen, setQuickExpenseOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] =
    useState<Transaction | null>(null);

  const [mobileMenuOpen, setMobileMenuOpen] =
    useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [weekdayToast, setWeekdayToast] = useState<DailyTradingReminder | null>(null);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);

  useEffect(() => {
    if (!user) return;
    const runCheck = () => {
      void checkAndTriggerExpenseReminder(user);
    };
    runCheck();
    const timer = window.setInterval(runCheck, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") runCheck();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user]);

  useEffect(() => {
    if (!user) {
      setUnreadNotificationCount(0);
      return;
    }
    if (!isFeatureEnabled(user.featureFlags, "notifications")) {
      setUnreadNotificationCount(0);
      return;
    }
    const refreshUnreadCount = () => setUnreadNotificationCount(getUnreadWeekdayNotificationCount(user.id));
    refreshUnreadCount();
    window.addEventListener("fintrack-weekday-notification-history", refreshUnreadCount);
    window.addEventListener("fintrack-weekday-notification-read", refreshUnreadCount);
    window.addEventListener("storage", refreshUnreadCount);
    return () => {
      window.removeEventListener("fintrack-weekday-notification-history", refreshUnreadCount);
      window.removeEventListener("fintrack-weekday-notification-read", refreshUnreadCount);
      window.removeEventListener("storage", refreshUnreadCount);
    };
  }, [user?.id, user?.featureFlags?.notifications]);

  const openNotifications = () => {
    if (user) markWeekdayNotificationsRead(user.id);
    setUnreadNotificationCount(0);
    setActivePage("notifications");
    if (user) {
      try { localStorage.setItem(`fintrack_active_page_${user.id}`, "notifications"); } catch { /* Page navigation still works without storage. */ }
    }
    setMobileMenuOpen(false);
  };

  useEffect(() => {
    if (!user || !isFeatureEnabled(user.featureFlags, "notifications")) {
      setWeekdayToast(null);
      return;
    }
    const currentUser = user;
    const storageKey = `fintrack_weekday_notice_v5_${currentUser.id}`;
    const legacyStorageKey = `fintrack_weekday_notice_v4_${currentUser.id}`;
    let dismissTimer = 0;
    let reminderTimer = 0;
    const getDayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const scheduleNextDay = (now: Date) => {
      const nextReminder = new Date(now);
      nextReminder.setDate(nextReminder.getDate() + 1);
      nextReminder.setHours(19, 45, 0, 0);
      reminderTimer = window.setTimeout(showDailyReminder, Math.max(1000, nextReminder.getTime() - now.getTime()));
    };
    function showDailyReminder() {
      const now = new Date();
      const reminderTime = new Date(now);
      reminderTime.setHours(19, 45, 0, 0);
      if (now < reminderTime) {
        reminderTimer = window.setTimeout(showDailyReminder, reminderTime.getTime() - now.getTime());
        return;
      }
      const dayKey = getDayKey(now);
      let alreadyShown = false;
      try {
        alreadyShown = localStorage.getItem(storageKey) === dayKey || localStorage.getItem(legacyStorageKey) === dayKey;
        if (!alreadyShown) localStorage.setItem(storageKey, dayKey);
      } catch {
        // Still show this in-session reminder when browser storage is unavailable.
      }
      if (!alreadyShown) {
        const outlook = getDailyTradingReminder(currentUser.transactions, now, currentUser.currency);
        if (outlook.shouldToast) {
          recordWeekdayNotification(currentUser.id, outlook, currentUser.currency, now);
          setWeekdayToast(outlook);
          dismissTimer = window.setTimeout(() => setWeekdayToast(null), 12000);
        }
      }
      scheduleNextDay(now);
    }
    // Defer the first check by one task so React StrictMode's development
    // setup/cleanup replay cancels the first timer before it records the day.
    const initialTimer = window.setTimeout(showDailyReminder, 0);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearTimeout(dismissTimer);
      window.clearTimeout(reminderTimer);
    };
  }, [user]);

  useEffect(() => {
    const handleStorage = () => {
      setUser(getCurrentUser());
    };

    window.addEventListener("storage", handleStorage);
    const removeStorageListener = addStorageChangeListener(
      handleStorage
    );

    return () => {
      window.removeEventListener("storage", handleStorage);
      removeStorageListener();
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileMenuOpen(false);
    };

    document.addEventListener("keydown", handleEscape);
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.removeEventListener("keydown", handleEscape);
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!user) return;
    try {
      localStorage.setItem(`fintrack_active_page_${user.id}`, activePage);
    } catch {
      // Navigation still works when browser storage is unavailable.
    }
    try {
      const targetHash = `#/${activePage}`;
      if (window.location.hash !== targetHash) {
        window.history.replaceState(null, "", targetHash);
      }
    } catch {
      // History API may be restricted in some environments.
    }
  }, [activePage, user?.id]);

  useEffect(() => {
    const onHashChange = () => {
      const next = getPageFromHash();
      if (next) setActivePage(next);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  if (!user) {
    return (
      <Suspense fallback={<AppLoader />}>
        <Login
          onAuthenticated={(newUser) => {
            setUser(newUser);
            setActivePage(getSavedPage(newUser.id));
            setMobileMenuOpen(false);
          }}
        />
      </Suspense>
    );
  }

  const handleSaveTransaction = (
    transaction: Transaction
  ) => {
    const dateError = getTransactionDateValidationError(transaction.date);
    if (dateError) {
      void showAlert(dateError, "Invalid transaction date");
      return false;
    }
    const existingTransaction = user.transactions.find((item) => item.id === transaction.id);
    const transactionExists = Boolean(existingTransaction);
    const lockedMonths = user.lockedMonths ?? [];

    if (
      isTransactionMonthLocked(transaction, lockedMonths) ||
      (existingTransaction && isTransactionMonthLocked(existingTransaction, lockedMonths))
    ) {
      const lockedMonthKey = isTransactionMonthLocked(transaction, lockedMonths)
        ? getMonthKey(transaction.date)
        : getMonthKey(existingTransaction!.date);
      void showAlert(`${getMonthLabel(lockedMonthKey)} is locked. Unlock that month in Reports before changing its transactions.`, "Month locked");
      return false;
    }

    const transactionToSave = transactionExists
      ? transaction
      : { ...transaction, createdAt: transaction.createdAt ?? new Date().toISOString() };
    const nextTransactions = transactionExists
      ? user.transactions.map((item) =>
          item.id === transaction.id ? transactionToSave : item
        )
      : [transactionToSave, ...user.transactions];

    const updatedUser: UserAccount = {
      ...user,
      transactions: nextTransactions,
    };

    const finalUser: UserAccount = {
      ...updatedUser,
      // Transaction amounts are already net of any applied cost. Recompute for
      // every save, including edits, so every page receives the same balance.
      currentBalance: calculateCurrentBalance(updatedUser),
    };

    updateUser(finalUser);
    setUser(finalUser);
    setModalOpen(false);
    setEditingTransaction(null);
    return true;
  };

  const handleSaveReviewedTrades = (transactions: Transaction[], openInvestments: Investment[]) => {
    if (!transactions.length && !openInvestments.length) return false;
    const weekendTransaction = transactions.find((transaction) => getTransactionDateValidationError(transaction.date));
    if (weekendTransaction) {
      void showAlert(getTransactionDateValidationError(weekendTransaction.date) ?? "Choose a weekday for every transaction.", "Invalid transaction date");
      return false;
    }
    const lockedTransaction = transactions.find((transaction) => isTransactionMonthLocked(transaction, user.lockedMonths));
    if (lockedTransaction) {
      void showAlert(`${getMonthLabel(getMonthKey(lockedTransaction.date))} is locked. Unlock that month in Reports before importing these trades.`, "Month locked");
      return false;
    }
    const createdAt = new Date().toISOString();
    const newlyCreatedTransactions: Transaction[] = transactions.map((transaction) => ({
      ...transaction,
      createdAt: transaction.createdAt ?? createdAt,
    }));
    const nextUser: UserAccount = {
      ...user,
      transactions: [...newlyCreatedTransactions, ...user.transactions],
      investments: [...openInvestments, ...(user.investments ?? [])],
    };
    const updatedUser = { ...nextUser, currentBalance: calculateCurrentBalance(nextUser) };
    updateUser(updatedUser);
    setUser(updatedUser);
    return true;
  };

  const handleImportTransactions = (importedTransactions: Transaction[]) => {
    const weekdayTransactions = importedTransactions.filter((transaction) => !getTransactionDateValidationError(transaction.date));
    const existingById = new Map(user.transactions.map((transaction) => [transaction.id, transaction]));
    const allowed = weekdayTransactions.filter((transaction) =>
      !isTransactionMonthLocked(transaction, user.lockedMonths)
      && !isTransactionMonthLocked(existingById.get(transaction.id) ?? transaction, user.lockedMonths),
    );
    const now = new Date().toISOString();
    const normalized = allowed.map((transaction) => ({
      ...transaction,
      createdAt: transaction.createdAt ?? existingById.get(transaction.id)?.createdAt ?? now,
    }));
    const updatedCount = normalized.filter((transaction) => existingById.has(transaction.id)).length;
    const nextUser = {
      ...user,
      transactions: mergeRecordsById(user.transactions, normalized),
    };
    const updatedUser = { ...nextUser, currentBalance: calculateCurrentBalance(nextUser) };
    updateUser(updatedUser);
    setUser(updatedUser);
    return {
      imported: normalized.length - updatedCount,
      updated: updatedCount,
      skipped: importedTransactions.length - normalized.length,
    };
  };

  const handleDeleteTransaction = async (
    id: string
  ) => {
    const transaction = user.transactions.find((item) => item.id === id);
    if (transaction && isTransactionMonthLocked(transaction, user.lockedMonths)) {
      await showAlert(`${getMonthLabel(getMonthKey(transaction.date))} is locked. Unlock that month in Reports before deleting this transaction.`, "Month locked");
      return;
    }

    const confirmed = await showConfirm("Are you sure you want to delete this transaction?", "Delete transaction");

    if (!confirmed) {
      return;
    }

    const filteredTransactions = user.transactions.filter(
      (transaction) => transaction.id !== id
    );

    const transactionsUpdatedUser: UserAccount = {
      ...user,
      transactions: filteredTransactions,
    };
    const updatedUser: UserAccount = {
      ...transactionsUpdatedUser,
      currentBalance: calculateCurrentBalance(transactionsUpdatedUser),
    };

    updateUser(updatedUser);
    setUser(updatedUser);
  };

  const handleEditTransaction = (
    transaction: Transaction
  ) => {
    if (isTransactionMonthLocked(transaction, user.lockedMonths)) {
      void showAlert(`${getMonthLabel(getMonthKey(transaction.date))} is locked. Unlock that month in Reports before editing this transaction.`, "Month locked");
      return;
    }
    setEditingTransaction(transaction);
    setModalOpen(true);
  };

  const handleLogout = () => {
    logoutUser();

    setUser(null);
  };

  const handlePageChange = (
    page: AppPage
  ) => {
    if (page !== activePage) {
      if (pageTransitionTimer.current !== null) window.clearTimeout(pageTransitionTimer.current);
      setIsPageTransitioning(true);
      setActivePage(page);
      pageTransitionTimer.current = window.setTimeout(() => {
        setIsPageTransitioning(false);
        pageTransitionTimer.current = null;
      }, 1000);
    }
    try {
      localStorage.setItem(`fintrack_active_page_${user.id}`, page);
    } catch {
      // Navigation still works when browser storage is unavailable.
    }
    setMobileMenuOpen(false);
  };

  const flags: FeatureFlags = {
    ...defaultFeatureFlags(),
    ...(user.featureFlags ?? {}),
    income: true,
    expenses: true,
    moneyChat: true,
    lend: true,
  };

  /** Returns true if the current page is accessible given the current flags. */
  const isPageEnabled = (page: AppPage): boolean => {
    if (TRANSACTION_DEPENDENT_PAGES.includes(page) && !isFeatureEnabled(flags, "transactions")) return false;
    const flagKey = PAGE_FEATURE_MAP[page];
    if (!flagKey) return true; // core pages always accessible
    return isFeatureEnabled(flags, flagKey);
  };

  /** Core mobile navigation: Home, Income, Add expense, Expenses, and Lend. */
  const mobileTabs = [
    { page: "income" as AppPage, label: "Income", icon: CircleDollarSign },
    { page: "expenses" as AppPage, label: "Expenses", icon: ReceiptText },
    { page: "lend" as AppPage, label: "Lend", icon: Banknote },
  ];
  const mobileTabsBeforeAdd = 1;
  const mobileTabColumns = 5;

  const todayLabel = new Date().toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  const openNewTransaction = () => {
    setEditingTransaction(null);
    setModalOpen(true);
  };

  const saveQuickExpense = (expense: Expense) => {
    const updated = { ...user, expenses: [expense, ...(user.expenses ?? [])] };
    const balanced = { ...updated, currentBalance: calculateCurrentBalance(updated) };
    updateUser(balanced);
    setUser(balanced);
    setQuickExpenseOpen(false);
  };

  return (
    <div className={`app-layout ${sidebarCollapsed ? "sidebar-is-collapsed" : ""}`}>
      <Sidebar
        user={user}
        featureFlags={flags}
        activePage={activePage}
        onPageChange={handlePageChange}
        notificationsOpen={activePage === "notifications"}
        unreadNotificationCount={unreadNotificationCount}
        onOpenNotifications={openNotifications}
        onLogout={handleLogout}
        mobileOpen={mobileMenuOpen}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((collapsed) => !collapsed)}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {weekdayToast && <aside className={`weekday-toast ${weekdayToast.status}`} role="status" aria-live="polite">
        <div className="weekday-toast-icon"><BellRing size={18} /></div>
        <button type="button" className="weekday-toast-open" onClick={() => { openNotifications(); setWeekdayToast(null); }}>
          <span className="weekday-toast-kicker">DAILY TRADING CHECK-IN</span>
          <strong>{weekdayToast.catchUp
            ? weekdayToast.status === "positive" ? `Good work Friday · Monday ahead` : weekdayToast.status === "loss" ? "Be careful Monday · Friday was a loss" : weekdayToast.status === "flat" ? "Break-even Friday · Monday ahead" : "No Friday trades · Monday ahead"
            : weekdayToast.status === "positive" ? `Good work today · ${weekdayToast.dayName}` : weekdayToast.status === "loss" ? `Be careful tomorrow · ${weekdayToast.nextDayName}` : weekdayToast.status === "flat" ? `Stay patient · ${weekdayToast.nextDayName}` : `All the best for ${weekdayToast.nextDayName}`}</strong>
          <span>{weekdayToast.message}</span>
          <b>View notification center <span aria-hidden="true">→</span></b>
        </button>
        <button type="button" className="weekday-toast-dismiss" aria-label="Dismiss weekday reminder" onClick={() => setWeekdayToast(null)}><X size={16} /></button>
      </aside>}

      {mobileMenuOpen && (
        <button
          type="button"
          className="mobile-nav-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation"
        />
      )}

      <div className="app-content-shell" inert={isPageTransitioning}>
        <header className="ft-topbar">
          <div className="ft-topbar-left">
            <button
              type="button"
              className="ft-topbar-menu"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              aria-expanded={mobileMenuOpen}
            >
              <Menu size={20} />
            </button>

            <button
              type="button"
              className={`ft-topbar-brand ${activePage === "lend" ? "is-lend-page" : ""}`}
              onClick={() => handlePageChange("dashboard")}
              aria-label="FinTrack dashboard"
            >
              <span className="ft-topbar-logo"><CircleDollarSign size={17} /></span>
              <span>FinTrack</span>
            </button>

            <nav className="ft-breadcrumb" aria-label="Breadcrumb">
              <span>Workspace</span>
              <i aria-hidden="true">/</i>
              <strong>{PAGE_TITLES[activePage]}</strong>
            </nav>
          </div>

          <div className="ft-topbar-right">
            <span className="ft-topbar-date">{todayLabel}</span>

            {isPageEnabled("notifications") && <button
              type="button"
              className="ft-icon-button"
              onClick={openNotifications}
              aria-label={unreadNotificationCount ? `Notifications, ${unreadNotificationCount} unread` : "Notifications"}
            >
              <Bell size={18} />
              {unreadNotificationCount > 0 && (
                <span className="ft-badge" aria-hidden="true">
                  {unreadNotificationCount > 99 ? "99+" : unreadNotificationCount}
                </span>
              )}
            </button>}

            {isPageEnabled("transactions") && (
              <button type="button" className="primary-button ft-topbar-add" onClick={openNewTransaction}>
                <Plus size={16} />
                <span>New transaction</span>
              </button>
            )}

            <button
              type="button"
              className="ft-avatar"
              onClick={() => handlePageChange("profile")}
              aria-label={`Open profile for ${user.name}`}
              title={user.name}
            >
              {user.name.charAt(0).toUpperCase()}
            </button>
          </div>
        </header>

      <main className="main-area">

        <Suspense fallback={null}>
        {activePage === "dashboard" ? (
          <Dashboard
            user={user}
            transactionsEnabled={isFeatureEnabled(flags, "transactions")}
            onAdd={() =>
              setModalOpen(true)
            }
          />
        ) : activePage === "profile" ? (
          <Profile
            user={user}
            theme={theme}
            onThemeChange={setTheme}
            onSave={(updatedUser) => {
              updateUser(updatedUser);
              setUser(updatedUser);
            }}
          />
        ) : activePage === "transactions" ? (
          isPageEnabled("transactions") ? (
            <Transactions
              user={user}
              onAdd={() => {
                setEditingTransaction(null);
                setModalOpen(true);
              }}
              onDelete={handleDeleteTransaction}
              onEdit={handleEditTransaction}
              onImport={handleImportTransactions}
            />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["transactions"]!} onGoHome={() => handlePageChange("settings")} />
          )
        ) : activePage === "trade-signal" ? (
          isPageEnabled("trade-signal") ? (
            <TradeSignal user={user} />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["trade-signal"]!} onGoHome={() => handlePageChange("settings")} />
          )
        ) : activePage === "analytics" ? (
          isPageEnabled("analytics") ? (
            <Analytics user={user} onOpenNotifications={openNotifications} />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["analytics"]!} onGoHome={() => handlePageChange("settings")} />
          )
        ) : activePage === "profitloss" ? (
          isPageEnabled("profitloss") ? (
            <ProfitLoss user={user} />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["profitloss"]!} onGoHome={() => handlePageChange("settings")} />
          )
        ) : activePage === "reports" ? (
          isPageEnabled("reports") ? (
            <Reports
              user={user}
              onToggleMonthLock={(monthKey) => {
                const lockedMonths = user.lockedMonths ?? [];
                const isLocked = lockedMonths.includes(monthKey);
                const updatedUser = {
                  ...user,
                  lockedMonths: isLocked
                    ? lockedMonths.filter((month) => month !== monthKey)
                    : [...lockedMonths, monthKey],
                };
                updateUser(updatedUser);
                setUser(updatedUser);
              }}
            />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["reports"]!} onGoHome={() => handlePageChange("settings")} />
          )
        ) : activePage === "weekly-analysis" ? (
          isPageEnabled("weekly-analysis") ? (
            <WeeklyAnalysis user={user} onImportTransactions={handleImportTransactions} />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["weekly-analysis"]!} onGoHome={() => handlePageChange("settings")} />
          )
        ) : activePage === "notifications" ? (
          isPageEnabled("notifications") ? (
            <Notifications user={user} />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["notifications"]!} onGoHome={() => handlePageChange("settings")} />
          )
        ) : activePage === "withdrawals" ? (
          isPageEnabled("withdrawals") ? (
            <Withdrawals
              user={user}
              onSave={(updatedUser) => {
                updateUser(updatedUser);
                setUser(updatedUser);
              }}
            />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["withdrawals"]!} onGoHome={() => handlePageChange("settings")} />
          )
        ) : activePage === "chat" ? (
          isPageEnabled("chat") ? (
            <Chat
              key="trade-chat"
              onAddTransaction={handleSaveTransaction}
              user={user}
            />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["chat"]!} onGoHome={() => handlePageChange("settings")} />
          )
        ) : activePage === "money-chat" ? (
          isPageEnabled("money-chat") ? (
            <Chat key="money-chat" user={user} mode="money" onSaveUser={(updatedUser) => { const balancedUser = { ...updatedUser, currentBalance: calculateCurrentBalance(updatedUser) }; updateUser(balancedUser); setUser(balancedUser); }} />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["money-chat"]!} onGoHome={() => handlePageChange("settings")} />
          )
        ) : activePage === "ai-analysis" ? (
          isPageEnabled("ai-analysis") ? (
            <AIAnalysis user={user} onSave={handleSaveTransaction} onSaveReviewed={handleSaveReviewedTrades} />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["ai-analysis"]!} onGoHome={() => handlePageChange("settings")} />
          )
        ) : activePage === "investment" ? (
          isPageEnabled("investment") ? (
            <InvestmentPage
              user={user}
              onSave={(updatedUser) => {
                updateUser(updatedUser);
                setUser(updatedUser);
              }}
            />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["investment"]!} onGoHome={() => handlePageChange("settings")} />
          )
        ) : activePage === "expenses" ? (
          isPageEnabled("expenses") ? (
            <Expenses user={user} onSave={(updatedUser) => { const balancedUser = { ...updatedUser, currentBalance: calculateCurrentBalance(updatedUser) }; updateUser(balancedUser); setUser(balancedUser); }} />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["expenses"]!} onGoHome={() => handlePageChange("settings")} />
          )
        ) : activePage === "lend" ? (
          <Lend
            user={user}
            onSave={(updatedUser) => {
              const balancedUser = { ...updatedUser, currentBalance: calculateCurrentBalance(updatedUser) };
              updateUser(balancedUser);
              setUser(balancedUser);
            }}
          />
        ) : activePage === "income" ? (
          isPageEnabled("income") ? (
            <Income user={user} onSave={(updatedUser) => { updateUser(updatedUser); setUser(updatedUser); }} />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["income"]!} onGoHome={() => handlePageChange("settings")} />
          )
        ) : activePage === "scenario-lab" ? (
          isPageEnabled("scenario-lab") ? (
            <ScenarioLab user={user} />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["scenario-lab"]!} onGoHome={() => handlePageChange("settings")} />
          )
        ) : activePage === "diversification-analysis" ? (
          isPageEnabled("diversification-analysis") ? (
            <DiversificationAnalysis user={user} />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["diversification-analysis"]!} onGoHome={() => handlePageChange("settings")} />
          )
        ) : activePage === "rebalance-planner" ? (
          isPageEnabled("rebalance-planner") ? (
            <RebalancePlanner user={user} />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["rebalance-planner"]!} onGoHome={() => handlePageChange("settings")} />
          )
        ) : (
          <Settings
            user={user}
            onSave={(updatedUser) => {
              updateUser(updatedUser);
              setUser(updatedUser);
            }}
          />
        )}
        </Suspense>

      </main>

        <footer className="app-footer">
          <div className="app-footer-main">
            <div className="app-footer-branding">
              <span className="app-footer-mark"><CircleDollarSign size={21} /></span>
              <div>
                <strong>FinTrack</strong>
                <span>Keep your income, spending, lending, and trading records in one place.</span>
              </div>
            </div>
            <nav className="app-footer-links" aria-label="Footer navigation">
              <details open><summary>Personal finance</summary><button type="button" onClick={() => handlePageChange("income")}>Income</button><button type="button" onClick={() => handlePageChange("expenses")}>Expenses</button><button type="button" onClick={() => handlePageChange("lend")}>Lend</button></details>
              <details open><summary>Workspace</summary><button type="button" onClick={() => handlePageChange("dashboard")}>Dashboard</button><button type="button" onClick={() => handlePageChange("money-chat")}>Money Chat</button><button type="button" onClick={() => handlePageChange("settings")}>Settings and backups</button></details>
              <details open><summary>Your data</summary><p>Records are saved with your FinTrack account on this device.</p><button type="button" onClick={() => handlePageChange("settings")}>Manage account data</button></details>
            </nav>
          </div>
          <div className="app-footer-bottom"><span className="app-footer-copy">© {new Date().getFullYear()} FinTrack. All rights reserved.</span><span className="app-footer-local-note">Income · Expenses · Lend · Trading</span></div>
        </footer>
      </div>

      {isPageTransitioning && <div className="page-transition-overlay" role="status" aria-live="polite" aria-label={`Opening ${PAGE_TITLES[activePage]}`}>
        <div className="page-transition-card">
          <span className="page-transition-visual" aria-hidden="true"><CircleDollarSign size={20} /></span>
          <span className="page-transition-copy"><strong>Loading {PAGE_TITLES[activePage]}</strong><small>Preparing your workspace</small></span>
        </div>
      </div>}

      <nav
        className="ft-tabbar"
        inert={isPageTransitioning}
        aria-label="Mobile navigation"
        style={{
          gridTemplateColumns: `repeat(${mobileTabColumns}, minmax(0, 1fr))`,
        }}
      >
        <button
          type="button"
          className={activePage === "dashboard" ? "ft-tab active" : "ft-tab"}
          onClick={() => handlePageChange("dashboard")}
          aria-current={activePage === "dashboard" ? "page" : undefined}
        >
          <LayoutDashboard size={20} />
          <span>Home</span>
        </button>

        {mobileTabs.slice(0, mobileTabsBeforeAdd).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.page}
              type="button"
              className={activePage === tab.page ? "ft-tab active" : "ft-tab"}
              onClick={() => handlePageChange(tab.page)}
              aria-current={activePage === tab.page ? "page" : undefined}
            >
              <Icon size={20} />
              <span>{tab.label}</span>
            </button>
          );
        })}

        <button type="button" className={activePage === "money-chat" ? "ft-tab ft-tab-add active" : "ft-tab ft-tab-add"} onClick={() => handlePageChange("money-chat")} aria-label="Open Money Chat" aria-current={activePage === "money-chat" ? "page" : undefined}>
          <span className="ft-tab-add-circle"><Plus size={23} /></span>
          <span className="ft-tab-add-label">Chat</span>
        </button>

        {mobileTabs.slice(mobileTabsBeforeAdd).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.page}
              type="button"
              className={activePage === tab.page ? "ft-tab active" : "ft-tab"}
              onClick={() => handlePageChange(tab.page)}
              aria-current={activePage === tab.page ? "page" : undefined}
            >
              <Icon size={20} />
              <span>{tab.label}</span>
            </button>
          );
        })}

      </nav>

      {modalOpen && (
        <AddTransactionModal
          currency={user.currency}
          defaultCostAmount={user.defaultCostAmount}
          defaultCostSchedules={user.defaultCostSchedules}
          expenseIncludedByDefault={
            user.expenseIncludedByDefault
          }
          onClose={() => {
            setModalOpen(false);
            setEditingTransaction(null);
          }}
          onSave={handleSaveTransaction}
          initialTransaction={editingTransaction}
        />
      )}

      {quickExpenseOpen && <QuickExpenseDialog currency={user.currency} onClose={() => setQuickExpenseOpen(false)} onSave={saveQuickExpense} />}

    </div>
  );
};

export default App;



