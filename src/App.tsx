import { Banknote, BarChart3, Bell, BellRing, CircleDollarSign, CreditCard, LayoutDashboard, Menu, Plus, ReceiptText, X } from "lucide-react";
import { lazy, Suspense, useState, useEffect } from "react";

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
  | "lend"
  | "settings"
  | "chat"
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

/** Maps each page key to the FeatureFlags key that guards it. */
const PAGE_FEATURE_MAP: Partial<Record<AppPage, keyof FeatureFlags>> = {
  income: "income",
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
  "scenario-lab": "scenarioLab",
  notifications: "notifications",
};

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
  lend: "Lend",
  settings: "Settings",
  chat: "Chat Assistant",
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
  "lend",
  "settings",
  "chat",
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

  const [modalOpen, setModalOpen] =
    useState(false);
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
  }, [user?.id]);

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
    if (!user) {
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
    setActivePage(page);
    try {
      localStorage.setItem(`fintrack_active_page_${user.id}`, page);
    } catch {
      // Navigation still works when browser storage is unavailable.
    }
    setMobileMenuOpen(false);
  };

  const flags: FeatureFlags = { ...defaultFeatureFlags(), ...(user.featureFlags ?? {}) };

  /** Returns true if the current page is accessible given the current flags. */
  const isPageEnabled = (page: AppPage): boolean => {
    const flagKey = PAGE_FEATURE_MAP[page];
    if (!flagKey) return true; // core pages always accessible
    return isFeatureEnabled(flags, flagKey);
  };

  /** Bottom bar tabs: only modules that are switched ON, max three. */
  const mobileTabs = [
    ...(isPageEnabled("transactions") ? [{ page: "transactions" as AppPage, label: "Trades", icon: CreditCard }] : []),
    ...(isPageEnabled("income") ? [{ page: "income" as AppPage, label: "Income", icon: CircleDollarSign }] : []),
    ...(isPageEnabled("expenses") ? [{ page: "expenses" as AppPage, label: "Expenses", icon: ReceiptText }] : []),
    { page: "lend" as AppPage, label: "Lend", icon: Banknote },
    ...(isPageEnabled("analytics") ? [{ page: "analytics" as AppPage, label: "Insights", icon: BarChart3 }] : []),
  ].slice(0, 3);
  const showMobileAdd = isPageEnabled("transactions");
  const mobileTabsBeforeAdd = showMobileAdd ? Math.ceil(mobileTabs.length / 2) : mobileTabs.length;
  const mobileTabColumns = 2 + mobileTabs.length + (showMobileAdd ? 1 : 0);

  const todayLabel = new Date().toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  const openNewTransaction = () => {
    setEditingTransaction(null);
    setModalOpen(true);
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

      <div className="app-content-shell">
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
              className="ft-topbar-brand"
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

            <button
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
            </button>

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

        <Suspense fallback={<AppLoader />}>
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
              onAddTransaction={handleSaveTransaction}
              user={user}
            />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["chat"]!} onGoHome={() => handlePageChange("settings")} />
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
            <Expenses user={user} onSave={(updatedUser) => { updateUser(updatedUser); setUser(updatedUser); }} />
          ) : (
            <DisabledFeaturePage name={PAGE_LABELS["expenses"]!} onGoHome={() => handlePageChange("settings")} />
          )
        ) : activePage === "lend" ? (
          <Lend
            user={user}
            onSave={(updatedUser) => {
              updateUser(updatedUser);
              setUser(updatedUser);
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

      </div>

        <footer className="app-footer">
          <div className="app-footer-main">
            <div className="app-footer-branding">
              <span className="app-footer-mark"><CircleDollarSign size={21} /></span>
              <div>
                <strong>FinTrack</strong>
                <span>Trade, investment, and expense tracking in one place.</span>
              </div>
            </div>
          </div>
          <div className="app-footer-bottom">
            <span className="app-footer-copy">&copy; {new Date().getFullYear()} FinTrack. All rights reserved.</span>
          </div>
        </footer>

      <nav
        className="ft-tabbar"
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

        {isPageEnabled("transactions") && (
          <button
            type="button"
            className="ft-tab ft-tab-add"
            onClick={openNewTransaction}
            aria-label="Add transaction"
          >
            <span className="ft-tab-add-circle"><Plus size={24} /></span>
          </button>
        )}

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

        <button
          type="button"
          className={mobileMenuOpen ? "ft-tab active" : "ft-tab"}
          onClick={() => setMobileMenuOpen(true)}
        >
          <Menu size={20} />
          <span>More</span>
        </button>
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

    </div>
  );
};

export default App;
