import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Settings,
  TrendingDown,
  TrendingUp,
  ReceiptText,
  MessageCircle,
  PiggyBank,
  FileBarChart,
  Sparkles,
  Activity,
  ChartCandlestick,
  BellRing,
  PieChart,
  SlidersHorizontal,
} from "lucide-react";
import type { FeatureFlags, UserAccount } from "../types/finance";
import { isFeatureEnabled } from "../utils/storage";

interface SidebarProps {
  user: UserAccount;
  featureFlags: FeatureFlags;
  activePage: "dashboard" | "transactions" | "trade-signal" | "analytics" | "profitloss" | "reports" | "weekly-analysis" | "notifications" | "withdrawals" | "income" | "settings" | "chat" | "ai-analysis" | "investment" | "expenses" | "profile" | "scenario-lab" | "diversification-analysis" | "rebalance-planner";
  onPageChange: (
    page: "dashboard" | "transactions" | "trade-signal" | "analytics" | "profitloss" | "reports" | "weekly-analysis" | "notifications" | "withdrawals" | "income" | "settings" | "chat" | "ai-analysis" | "investment" | "expenses" | "profile" | "scenario-lab" | "diversification-analysis" | "rebalance-planner"
  ) => void;
  notificationsOpen: boolean;
  unreadNotificationCount: number;
  onOpenNotifications: () => void;
  onLogout: () => void;
  mobileOpen: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

const Sidebar = ({
  user,
  featureFlags,
  activePage,
  onPageChange,
  notificationsOpen,
  unreadNotificationCount,
  onOpenNotifications,
  onLogout,
  mobileOpen,
  collapsed,
  onToggleCollapse,
}: SidebarProps) => {
  const feat = (key: keyof FeatureFlags) => isFeatureEnabled(featureFlags, key);

  return (
    <aside
      className={`sidebar ${mobileOpen ? "sidebar-open" : ""} ${collapsed ? "sidebar-collapsed" : ""}`}
    >
      <div className="brand">
        <div className="brand-logo">
          <CircleDollarSign size={21} />
        </div>

        <span>FinTrack</span>
        <button
          type="button"
          className="sidebar-collapse-button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
        </button>
      </div>

      <nav className="sidebar-nav">
        {/* ── Always visible core ── */}
        <button
          className={activePage === "dashboard" ? "nav-button active" : "nav-button"}
          onClick={() => onPageChange("dashboard")}
          aria-label="Dashboard"
          title={collapsed ? "Dashboard" : undefined}
        >
          <LayoutDashboard size={18} />
          <span className="nav-label">Dashboard</span>
        </button>

        {/* ── Toggleable modules ── */}
        {feat("transactions") && (
          <button
            className={activePage === "transactions" ? "nav-button active" : "nav-button"}
            onClick={() => onPageChange("transactions")}
            aria-label="Transactions"
            title={collapsed ? "Transactions" : undefined}
          >
            <CreditCard size={18} />
            <span className="nav-label">Transactions</span>
          </button>
        )}

        {feat("tradeSignal") && (
          <button
            className={activePage === "trade-signal" ? "nav-button active" : "nav-button"}
            onClick={() => onPageChange("trade-signal")}
            aria-label="Trade Signal"
            title={collapsed ? "Trade Signal" : undefined}
          >
            <Activity size={18} />
            <span className="nav-label">Trade Signal</span>
          </button>
        )}

        {feat("analytics") && (
          <button
            className={activePage === "analytics" ? "nav-button active" : "nav-button"}
            onClick={() => onPageChange("analytics")}
            aria-label="Analytics"
            title={collapsed ? "Analytics" : undefined}
          >
            <BarChart3 size={18} />
            <span className="nav-label">Analytics</span>
          </button>
        )}

        {feat("profitLoss") && (
          <button
            className={activePage === "profitloss" ? "nav-button active" : "nav-button"}
            onClick={() => onPageChange("profitloss")}
            aria-label="Profit and Loss"
            title={collapsed ? "P&L" : undefined}
          >
            <TrendingUp size={18} />
            <span className="nav-label">P&amp;L</span>
          </button>
        )}

        {feat("withdrawals") && (
          <button
            className={activePage === "withdrawals" ? "nav-button active" : "nav-button"}
            onClick={() => onPageChange("withdrawals")}
            aria-label="Withdrawals"
            title={collapsed ? "Withdrawals" : undefined}
          >
            <TrendingDown size={18} />
            <span className="nav-label">Withdrawals</span>
          </button>
        )}

        {/* Income & Expenses are always-on (not in the toggle list) */}
        <button
          className={activePage === "income" ? "nav-button active" : "nav-button"}
          onClick={() => onPageChange("income")}
          aria-label="Income"
          title={collapsed ? "Income" : undefined}
        >
          <CircleDollarSign size={18} />
          <span className="nav-label">Income</span>
        </button>

        <button
          className={activePage === "expenses" ? "nav-button active" : "nav-button"}
          onClick={() => onPageChange("expenses")}
          aria-label="Expenses"
          title={collapsed ? "Expenses" : undefined}
        >
          <ReceiptText size={18} />
          <span className="nav-label">Expenses</span>
        </button>

        {feat("reports") && (
          <button
            className={activePage === "reports" ? "nav-button active" : "nav-button"}
            onClick={() => onPageChange("reports")}
            aria-label="Reports"
            title={collapsed ? "Reports" : undefined}
          >
            <FileBarChart size={18} />
            <span className="nav-label">Reports</span>
          </button>
        )}

        {feat("weeklyAnalysis") && (
          <button
            className={activePage === "weekly-analysis" ? "nav-button active" : "nav-button"}
            onClick={() => onPageChange("weekly-analysis")}
            aria-label="Weekly Analysis"
            title={collapsed ? "Weekly Analysis" : undefined}
          >
            <Activity size={18} />
            <span className="nav-label">Weekly Analysis</span>
          </button>
        )}

        {feat("investment") && (
          <button
            className={activePage === "investment" ? "nav-button active" : "nav-button"}
            onClick={() => onPageChange("investment")}
            aria-label="Investment"
            title={collapsed ? "Investment" : undefined}
          >
            <PiggyBank size={18} />
            <span className="nav-label">Investment</span>
          </button>
        )}

        {feat("diversificationAnalysis") && (
          <button
            className={activePage === "diversification-analysis" ? "nav-button active" : "nav-button"}
            onClick={() => onPageChange("diversification-analysis")}
            aria-label="Diversification Analysis"
            title={collapsed ? "Diversification Analysis" : undefined}
          >
            <PieChart size={18} />
            <span className="nav-label">Diversification Analysis</span>
          </button>
        )}

        {feat("rebalancePlanner") && (
          <button
            className={activePage === "rebalance-planner" ? "nav-button active" : "nav-button"}
            onClick={() => onPageChange("rebalance-planner")}
            aria-label="Rebalancing Planner"
            title={collapsed ? "Rebalancing Planner" : undefined}
          >
            <SlidersHorizontal size={18} />
            <span className="nav-label">Rebalancing Planner</span>
          </button>
        )}

        {/* Chat is always-on */}
        <button
          className={activePage === "chat" ? "nav-button active" : "nav-button"}
          onClick={() => onPageChange("chat")}
          aria-label="Chat Assistant"
          title={collapsed ? "Chat Assistant · Beta" : undefined}
        >
          <MessageCircle size={18} />
          <span className="nav-label">Chat Assistant</span>
          <span className="nav-beta-badge">Beta</span>
        </button>

        {feat("aiAnalysis") && (
          <button
            className={activePage === "ai-analysis" ? "nav-button active" : "nav-button"}
            onClick={() => onPageChange("ai-analysis")}
            aria-label="AI Analysis"
            title={collapsed ? "AI Analysis · Beta" : undefined}
          >
            <Sparkles size={18} />
            <span className="nav-label">AI Analysis</span>
            <span className="nav-beta-badge">Beta</span>
          </button>
        )}

        {feat("scenarioLab") && (
          <button
            className={activePage === "scenario-lab" ? "nav-button active" : "nav-button"}
            onClick={() => onPageChange("scenario-lab")}
            aria-label="Scenario Lab"
            title={collapsed ? "Scenario Lab · Beta" : undefined}
          >
            <ChartCandlestick size={18} />
            <span className="nav-label">Scenario Lab</span>
            <span className="nav-beta-badge">Beta</span>
          </button>
        )}

        {feat("notifications") && (
          <button
            className={notificationsOpen ? "nav-button active" : "nav-button"}
            onClick={onOpenNotifications}
            aria-label={unreadNotificationCount ? `Notifications, ${unreadNotificationCount} unread` : "Notifications"}
            aria-current={notificationsOpen ? "page" : undefined}
            title={collapsed ? `Notifications${unreadNotificationCount ? ` (${unreadNotificationCount} unread)` : ""}` : undefined}
          >
            <BellRing size={18} />
            <span className="nav-label">Notifications</span>
            {unreadNotificationCount > 0 && (
              <span className="nav-notification-badge" aria-hidden="true">
                {unreadNotificationCount > 99 ? "99+" : unreadNotificationCount}
              </span>
            )}
          </button>
        )}

        <button
          className={activePage === "settings" ? "nav-button active" : "nav-button"}
          onClick={() => onPageChange("settings")}
          aria-label="Settings"
          title={collapsed ? "Settings" : undefined}
        >
          <Settings size={18} />
          <span className="nav-label">Settings</span>
        </button>
      </nav>

      <div className="sidebar-bottom">
        <button
          type="button"
          className={`profile-card ${activePage === "profile" ? "active" : ""}`}
          onClick={() => onPageChange("profile")}
          aria-label={`Open profile for ${user.name}`}
          aria-current={activePage === "profile" ? "page" : undefined}
          title={collapsed ? `Profile: ${user.name}` : undefined}
        >
          <div className="profile-avatar">
            {user.name.charAt(0).toUpperCase()}
          </div>

          <div className="profile-info">
            <strong>{user.name}</strong>
            <span>{user.email}</span>
          </div>
        </button>

        <button
          className="logout-button"
          onClick={onLogout}
          aria-label="Logout"
          title={collapsed ? "Logout" : undefined}
        >
          <LogOut size={16} />
          <span className="nav-label">Logout</span>
        </button>
      </div>

    </aside>
  );
};

export default Sidebar;
