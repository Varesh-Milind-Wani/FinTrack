import {
  Activity,
  Banknote,
  BarChart3,
  BellRing,
  ChartCandlestick,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  CreditCard,
  FileBarChart,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  PieChart,
  PiggyBank,
  ReceiptText,
  Settings,
  SlidersHorizontal,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import type { ComponentType } from "react";
import type { FeatureFlags, UserAccount } from "../types/finance";
import { isFeatureEnabled } from "../utils/storage";

type PageKey =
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
  | "money-chat"
  | "ai-analysis"
  | "investment"
  | "expenses"
  | "profile"
  | "scenario-lab"
  | "diversification-analysis"
  | "rebalance-planner";

interface SidebarProps {
  user: UserAccount;
  featureFlags: FeatureFlags;
  activePage: PageKey;
  onPageChange: (page: PageKey) => void;
  notificationsOpen: boolean;
  unreadNotificationCount: number;
  onOpenNotifications: () => void;
  onLogout: () => void;
  mobileOpen: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onCloseMobile?: () => void;
}

interface NavItem {
  page: PageKey;
  label: string;
  icon: ComponentType<{ size?: number }>;
  visible: boolean;
  beta?: boolean;
  action?: "notifications";
}

interface NavGroup {
  label: string;
  items: NavItem[];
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
  onCloseMobile,
}: SidebarProps) => {
  const feat = (key: keyof FeatureFlags) => isFeatureEnabled(featureFlags, key);
  const transactionsEnabled = feat("transactions");

  const groups: NavGroup[] = [
    {
      label: "Overview",
      items: [
        { page: "dashboard", label: "Dashboard", icon: LayoutDashboard, visible: true },
        { page: "analytics", label: "Analytics", icon: BarChart3, visible: transactionsEnabled && feat("analytics") },
      ],
    },
    {
      label: "Trading",
      items: [
        { page: "transactions", label: "Transactions", icon: CreditCard, visible: feat("transactions") },
        { page: "trade-signal", label: "Trade Signal", icon: Activity, visible: transactionsEnabled && feat("tradeSignal") },
        { page: "profitloss", label: "P&L", icon: TrendingUp, visible: transactionsEnabled && feat("profitLoss") },
        { page: "withdrawals", label: "Withdrawals", icon: TrendingDown, visible: transactionsEnabled && feat("withdrawals") },
        { page: "scenario-lab", label: "Scenario Lab", icon: ChartCandlestick, visible: transactionsEnabled && feat("scenarioLab"), beta: true },
      ],
    },
    {
      label: "Portfolio",
      items: [
        { page: "investment", label: "Investment", icon: PiggyBank, visible: transactionsEnabled && feat("investment") },
        { page: "diversification-analysis", label: "Diversification", icon: PieChart, visible: transactionsEnabled && feat("diversificationAnalysis") },
        { page: "rebalance-planner", label: "Rebalancing Planner", icon: SlidersHorizontal, visible: transactionsEnabled && feat("rebalancePlanner") },
      ],
    },
    {
      label: "Personal finance",
      items: [
        { page: "income", label: "Income", icon: CircleDollarSign, visible: feat("income") },
        { page: "expenses", label: "Expenses", icon: ReceiptText, visible: feat("expenses") },
        { page: "lend", label: "Lend", icon: Banknote, visible: feat("lend") },
        { page: "reports", label: "Reports", icon: FileBarChart, visible: transactionsEnabled && feat("reports") },
        { page: "weekly-analysis", label: "Weekly Analysis", icon: Activity, visible: transactionsEnabled && feat("weeklyAnalysis") },
      ],
    },
    {
      label: "Assistant",
      items: [
        { page: "chat", label: "Chat Assistant", icon: MessageCircle, visible: transactionsEnabled && feat("chat"), beta: true },
        { page: "money-chat", label: "Money Chat", icon: CircleDollarSign, visible: feat("moneyChat") },
        { page: "ai-analysis", label: "AI Analysis", icon: Sparkles, visible: transactionsEnabled && feat("aiAnalysis"), beta: true },
      ],
    },
    {
      label: "Workspace",
      items: [
        { page: "notifications", label: "Notifications", icon: BellRing, visible: transactionsEnabled && feat("notifications"), action: "notifications" },
        { page: "settings", label: "Settings", icon: Settings, visible: true },
      ],
    },
  ];

  const visibleGroups = groups
    .map((group) => ({ ...group, items: group.items.filter((item) => item.visible) }))
    .filter((group) => group.items.length > 0);

  return (
    <aside
      className={`sidebar ${mobileOpen ? "sidebar-open" : ""} ${collapsed ? "sidebar-collapsed" : ""}`}
      aria-label="Primary navigation"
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

        <button
          type="button"
          className="sidebar-mobile-close"
          onClick={() => onCloseMobile?.()}
          aria-label="Close navigation"
        >
          <X size={18} />
        </button>
      </div>

      <nav className="sidebar-nav">
        {visibleGroups.map((group) => (
          <div className="nav-section" key={group.label}>
            <span className="nav-section-label">{group.label}</span>

            {group.items.map((item) => {
              const Icon = item.icon;
              const isNotifications = item.action === "notifications";
              const isActive = isNotifications ? notificationsOpen : activePage === item.page;
              const handleClick = () => {
                if (isNotifications) onOpenNotifications();
                else onPageChange(item.page);
                onCloseMobile?.();
              };

              return (
                <button
                  key={item.page}
                  type="button"
                  className={isActive ? "nav-button active" : "nav-button"}
                  onClick={handleClick}
                  aria-label={
                    isNotifications && unreadNotificationCount
                      ? `Notifications, ${unreadNotificationCount} unread`
                      : item.label
                  }
                  aria-current={isActive ? "page" : undefined}
                  title={collapsed ? item.label : undefined}
                >
                  <Icon size={18} />
                  <span className="nav-label">{item.label}</span>
                  {item.beta && <span className="nav-beta-badge">Beta</span>}
                  {isNotifications && unreadNotificationCount > 0 && (
                    <span className="nav-notification-badge" aria-hidden="true">
                      {unreadNotificationCount > 99 ? "99+" : unreadNotificationCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <button
          type="button"
          className={`profile-card ${activePage === "profile" ? "active" : ""}`}
          onClick={() => {
            onPageChange("profile");
            onCloseMobile?.();
          }}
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
          type="button"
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
