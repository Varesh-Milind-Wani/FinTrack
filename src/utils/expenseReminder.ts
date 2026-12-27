import type { UserAccount } from "../types/finance";
import { isFeatureEnabled } from "./storage";

export interface ExpenseReminderSettings {
  enabled: boolean;
  reminderTime: string;
  lastNotifiedDate: string;
}

const DEFAULT_SETTINGS: ExpenseReminderSettings = {
  enabled: false,
  reminderTime: "21:00",
  lastNotifiedDate: "",
};

const settingsKey = (userId: string) => `fintrack_expense_reminder_${userId}`;

const getLocalDateKey = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export const getExpenseReminderSettings = (userId: string): ExpenseReminderSettings => {
  try {
    const raw = localStorage.getItem(settingsKey(userId));
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ExpenseReminderSettings>;
    return {
      enabled: Boolean(parsed.enabled),
      reminderTime: typeof parsed.reminderTime === "string" && /^\d{2}:\d{2}$/.test(parsed.reminderTime)
        ? parsed.reminderTime
        : DEFAULT_SETTINGS.reminderTime,
      lastNotifiedDate: typeof parsed.lastNotifiedDate === "string" ? parsed.lastNotifiedDate : "",
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
};

export const saveExpenseReminderSettings = (userId: string, next: ExpenseReminderSettings) => {
  try {
    localStorage.setItem(settingsKey(userId), JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
};

export const isWebNotificationSupported = (): boolean =>
  typeof window !== "undefined" && "Notification" in window;

export const getNotificationPermissionStatus = (): NotificationPermission | "unsupported" =>
  isWebNotificationSupported() ? Notification.permission : "unsupported";

export const isStandalonePwa = (): boolean => {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return window.matchMedia?.("(display-mode: standalone)").matches === true || nav.standalone === true;
};

export const requestMobileNotificationPermission = async (): Promise<NotificationPermission | "unsupported"> => {
  if (!isWebNotificationSupported()) return "unsupported";
  if (Notification.permission === "granted") return "granted";
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
};

export const showExpenseWebNotification = async (
  title = "Reminder: Log today's expenses",
  body = "You haven't recorded any expenses for today yet. Tap to add them in FinTrack.",
): Promise<boolean> => {
  if (!isWebNotificationSupported() || Notification.permission !== "granted") return false;
  const options: NotificationOptions = {
    body,
    icon: "/FinTrack/favicon.svg",
    badge: "/FinTrack/favicon.svg",
    tag: "fintrack-daily-expense-reminder",
    data: { url: "/FinTrack/#/expenses" },
  };
  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration) {
        await registration.showNotification(title, options);
        return true;
      }
    }
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
};

export const checkAndTriggerExpenseReminder = async (user: UserAccount): Promise<boolean> => {
  if (!isFeatureEnabled(user.featureFlags, "notifications")) return false;
  if (!isWebNotificationSupported() || Notification.permission !== "granted") return false;
  const settings = getExpenseReminderSettings(user.id);
  if (!settings.enabled) return false;

  const now = new Date();
  const todayKey = getLocalDateKey(now);
  if (settings.lastNotifiedDate === todayKey) return false;

  const [hoursStr, minsStr] = settings.reminderTime.split(":");
  const targetMinutes = (Number(hoursStr) || 21) * 60 + (Number(minsStr) || 0);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  if (currentMinutes < targetMinutes) return false;

  const hasTodayExpense = (user.expenses ?? []).some((item) => item.date.slice(0, 10) === todayKey);
  if (hasTodayExpense) {
    saveExpenseReminderSettings(user.id, { ...settings, lastNotifiedDate: todayKey });
    return false;
  }

  const sent = await showExpenseWebNotification();
  if (sent) {
    saveExpenseReminderSettings(user.id, { ...settings, lastNotifiedDate: todayKey });
  }
  return sent;
};
