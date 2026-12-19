import { useEffect, useMemo, useState, type ComponentProps } from "react";
import Highcharts from "highcharts";
import HighchartsReact from "highcharts-react-official";
import ReactECharts from "echarts-for-react";
import * as echarts from "echarts";
import { ECHARTS_THEME, echartsTheme, highchartsThemeOptions } from "../utils/chartTheme";

Highcharts.setOptions(highchartsThemeOptions);
echarts.registerTheme(ECHARTS_THEME, echartsTheme);
import {
  BarChart3,
  Activity,
  ArrowUpRight,
  ArrowDownRight,
  TrendingUp,
  TrendingDown,
  Wallet,
  DollarSign,
  Lock,
  LockOpen,
  Pencil,
  Check,
  CalendarDays,
  RotateCcw,
  BellRing,
  ArrowRight,
  Maximize2,
} from "lucide-react";

import ChartPanel from "../components/ChartPanel";
import { calculateDailyPnlVolatility } from "../utils/volatility";
import { calculateDailyTradeVolume, calculateTradeVolume } from "../utils/tradeVolume";
import { getWeekdayOutlook } from "../utils/weekdayNotifications";

import type { Investment, InvestmentType, UserAccount } from "../types/finance";
import { formatCurrency as formatAppCurrency, getCurrencyRateDate } from "../utils/money";
const CHART_GRID_LINE_COLOR = "#1b1d21";

const HighchartsChart =
  (HighchartsReact as unknown as {
    default?: typeof HighchartsReact;
  }).default ?? HighchartsReact;

const RawEChartsChart =
  (ReactECharts as unknown as {
    default?: typeof ReactECharts;
  }).default ?? ReactECharts;

const EChartsChart = (props: ComponentProps<typeof RawEChartsChart>) => (
  <RawEChartsChart theme={ECHARTS_THEME} {...props} />
);

interface Props {
  user: UserAccount;
  onSave?: (updatedUser: UserAccount) => void;
  onOpenNotifications?: () => void;
}

const formatMoney = (value: number, currency: string = "INR") => formatAppCurrency(value, currency, 2);

const formatPreciseMoney = (value: number, currency: string = "INR") => formatAppCurrency(value, currency, 2);

const formatChartMoney = (value: number, currency: string = "INR") => formatAppCurrency(Number.isFinite(value) ? value : 0, currency, 2);

const parseLocalDate = (value: string) => {
  const date = value.includes("T")
    ? new Date(value)
    : new Date(`${value}T00:00:00`);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
};

const getDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const WORKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const getEffectiveWorkdayDate = (date: Date) => {
  const effectiveDate = new Date(date);
  if (effectiveDate.getDay() === 6) effectiveDate.setDate(effectiveDate.getDate() - 1);
  if (effectiveDate.getDay() === 0) effectiveDate.setDate(effectiveDate.getDate() + 1);
  return effectiveDate;
};

const INVESTMENT_TYPE_LABELS: Record<InvestmentType, string> = {
  stocks: "Stocks",
  mutual_fund: "Mutual Fund",
  crypto: "Crypto",
  gold: "Gold",
  real_estate: "Real Estate",
  fd: "Fixed Deposit",
  other: "Other",
};

const INVESTMENT_TYPE_COLORS: Record<InvestmentType, string> = {
  stocks: "#4f8cff",
  mutual_fund: "#22c55e",
  crypto: "#fbbf24",
  gold: "#facc15",
  real_estate: "#a78bfa",
  fd: "#22d3ee",
  other: "#94a3b8",
};

const getInvestmentValue = (item: Investment) =>
  item.isClosed && item.exitPrice != null
    ? item.exitPrice * (item.quantity ?? 1)
    : item.currentValue;

const getInvestmentPnl = (item: Investment) =>
  item.positionSide === "short"
    ? item.amount - getInvestmentValue(item)
    : getInvestmentValue(item) - item.amount;

const Analytics = ({ user, onSave, onOpenNotifications }: Props) => {
  const [isEditingCost, setIsEditingCost] = useState(false);
  const [costInput, setCostInput] = useState(String(user.defaultCostAmount ?? 0));
  const [isCostLocked, setIsCostLocked] = useState(user.costLocked ?? false);
  const [period, setPeriod] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [comparePrevious, setComparePrevious] = useState(false);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [granularity, setGranularity] = useState("month");
  const [weekdayChartMode, setWeekdayChartMode] = useState<"pnl" | "volume">("pnl");
  const [todayKey, setTodayKey] = useState(() => getDateKey(new Date()));
  const [currentHour, setCurrentHour] = useState(() => new Date().getHours());
  const [selectedWeekday, setSelectedWeekday] = useState<string | null>(null);
  const [selectedWeekdayPage, setSelectedWeekdayPage] = useState(1);
  const [showInvestmentTrend, setShowInvestmentTrend] = useState(false);
  const [expandedDetailCard, setExpandedDetailCard] = useState<"rhythm" | "volatility" | "volume" | "costs" | "monthly" | "health" | null>(null);
  const [detailChartView, setDetailChartView] = useState<"both" | "trend" | "bar">("both");

  useEffect(() => {
    if (!showInvestmentTrend && !expandedDetailCard) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowInvestmentTrend(false);
        setExpandedDetailCard(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expandedDetailCard, showInvestmentTrend]);

  const investmentSummary = useMemo(() => {
    const items = user.investments ?? [];
    let openInvested = 0;
    let portfolioValue = 0;
    let totalInvested = 0;
    let totalValue = 0;
    let totalPnl = 0;
    let openCount = 0;
    let closedCount = 0;

    const byDate = new Map<string, { invested: number; value: number; pnl: number; count: number }>();
    const byTypeMap = new Map<InvestmentType, { invested: number; value: number; pnl: number; count: number }>();

    for (const item of items) {
      const value = getInvestmentValue(item);
      const pnl = getInvestmentPnl(item);
      totalInvested += item.amount;
      totalValue += value;
      totalPnl += pnl;
      if (item.isClosed) {
        closedCount += 1;
      } else {
        openCount += 1;
        openInvested += item.amount;
        portfolioValue += value;
      }

      const dateKey = (item.date || "").slice(0, 10) || "Unknown";
      const d = byDate.get(dateKey) ?? { invested: 0, value: 0, pnl: 0, count: 0 };
      d.invested += item.amount;
      d.value += value;
      d.pnl += pnl;
      d.count += 1;
      byDate.set(dateKey, d);

      const t = byTypeMap.get(item.type) ?? { invested: 0, value: 0, pnl: 0, count: 0 };
      t.invested += item.amount;
      t.value += value;
      t.pnl += pnl;
      t.count += 1;
      byTypeMap.set(item.type, t);
    }

    const sortedDates = [...byDate.keys()].sort((a, b) => a.localeCompare(b));
    let runningInvested = 0;
    let runningValue = 0;
    let runningPnl = 0;
    const trendDates: string[] = [];
    const cumulativeInvested: number[] = [];
    const cumulativeValue: number[] = [];
    const cumulativePnl: number[] = [];

    for (const key of sortedDates) {
      const row = byDate.get(key)!;
      runningInvested += row.invested;
      runningValue += row.value;
      runningPnl += row.pnl;
      const parsed = key !== "Unknown" ? parseLocalDate(key) : null;
      trendDates.push(parsed ? parsed.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" }) : key);
      cumulativeInvested.push(Number(runningInvested.toFixed(2)));
      cumulativeValue.push(Number(runningValue.toFixed(2)));
      cumulativePnl.push(Number(runningPnl.toFixed(2)));
    }

    const byType = [...byTypeMap.entries()]
      .map(([type, data]) => ({
        type,
        label: INVESTMENT_TYPE_LABELS[type] ?? type,
        color: INVESTMENT_TYPE_COLORS[type] ?? "#94a3b8",
        ...data,
      }))
      .sort((a, b) => b.value - a.value);

    const roiPct = totalInvested > 0 ? (totalPnl / totalInvested) * 100 : 0;

    return {
      count: items.length,
      openCount,
      closedCount,
      openInvested,
      portfolioValue,
      totalInvested,
      totalValue,
      totalPnl,
      roiPct,
      trendDates,
      cumulativeInvested,
      cumulativeValue,
      cumulativePnl,
      byType,
    };
  }, [user.investments]);

  const investmentTrendOption = useMemo(() => ({
    backgroundColor: "transparent",
    grid: { left: 16, right: 18, top: 38, bottom: 28, containLabel: true },
    legend: { top: 0, textStyle: { color: "#aab5c7", fontSize: 11 } },
    tooltip: {
      trigger: "axis",
      confine: true,
      backgroundColor: "#0b0c0e",
      borderColor: "rgba(34, 211, 238, 0.28)",
      textStyle: { color: "#e6edf7", fontSize: 11 },
      formatter: (params: unknown) => {
        const list = (Array.isArray(params) ? params : []) as { dataIndex?: number; axisValue?: string }[];
        const idx = list[0]?.dataIndex ?? 0;
        const label = list[0]?.axisValue ?? "";
        const inv = investmentSummary.cumulativeInvested[idx] ?? 0;
        const val = investmentSummary.cumulativeValue[idx] ?? 0;
        const pnl = investmentSummary.cumulativePnl[idx] ?? 0;
        const pnlColor = pnl >= 0 ? "#22c55e" : "#ef4444";
        return `<strong>${label}</strong><br/>Cumulative invested: <b>${formatMoney(inv, user.currency)}</b><br/>Cumulative value: <b>${formatMoney(val, user.currency)}</b><br/>Net P&amp;L: <b style="color:${pnlColor}">${pnl >= 0 ? "+" : ""}${formatMoney(pnl, user.currency)}</b>`;
      },
    },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: investmentSummary.trendDates,
      axisLabel: { color: "#8795a9", fontSize: 10, hideOverlap: true },
      axisLine: { lineStyle: { color: "rgba(148, 163, 184, 0.2)" } },
      axisTick: { show: false },
    },
    yAxis: {
      type: "value",
      axisLabel: { color: "#8795a9", fontSize: 10, formatter: (value: number) => formatChartMoney(value, user.currency) },
      splitLine: { lineStyle: { color: CHART_GRID_LINE_COLOR } },
    },
    series: [
      {
        name: "Cumulative invested",
        type: "line",
        smooth: true,
        symbolSize: 6,
        data: investmentSummary.cumulativeInvested,
        lineStyle: { color: "#4f8cff", width: 2.5 },
        itemStyle: { color: "#4f8cff" },
        areaStyle: { color: "rgba(96, 165, 250, 0.12)" },
      },
      {
        name: "Cumulative value",
        type: "line",
        smooth: true,
        symbolSize: 6,
        data: investmentSummary.cumulativeValue,
        lineStyle: { color: investmentSummary.totalPnl >= 0 ? "#22c55e" : "#ef4444", width: 2.5 },
        itemStyle: { color: investmentSummary.totalPnl >= 0 ? "#22c55e" : "#ef4444" },
        areaStyle: { color: investmentSummary.totalPnl >= 0 ? "rgba(52, 211, 153, 0.12)" : "rgba(251, 113, 133, 0.12)" },
      },
    ],
  }), [investmentSummary, user.currency]);

  const investmentBreakdownOption = useMemo(() => ({
    backgroundColor: "transparent",
    grid: { left: 12, right: 24, top: 14, bottom: 18, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      confine: true,
      backgroundColor: "#0b0c0e",
      borderColor: "rgba(34, 211, 238, 0.28)",
      textStyle: { color: "#e6edf7", fontSize: 11 },
      formatter: (params: unknown) => {
        const list = (Array.isArray(params) ? params : []) as { dataIndex?: number }[];
        const row = investmentSummary.byType[list[0]?.dataIndex ?? 0];
        if (!row) return "";
        const pnlColor = row.pnl >= 0 ? "#22c55e" : "#ef4444";
        return `<strong>${row.label}</strong> (${row.count})<br/>Invested: <b>${formatMoney(row.invested, user.currency)}</b><br/>Value: <b>${formatMoney(row.value, user.currency)}</b><br/>P&amp;L: <b style="color:${pnlColor}">${row.pnl >= 0 ? "+" : ""}${formatMoney(row.pnl, user.currency)}</b>`;
      },
    },
    xAxis: {
      type: "value",
      axisLabel: { color: "#8795a9", fontSize: 10, formatter: (value: number) => formatChartMoney(value, user.currency) },
      splitLine: { lineStyle: { color: CHART_GRID_LINE_COLOR } },
    },
    yAxis: {
      type: "category",
      inverse: true,
      data: investmentSummary.byType.map((row) => row.label),
      axisLabel: { color: "#cbd5e1", fontSize: 11 },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: [
      {
        name: "Value",
        type: "bar",
        barMaxWidth: 22,
        data: investmentSummary.byType.map((row) => ({
          value: Number(row.value.toFixed(2)),
          itemStyle: { color: row.color, borderRadius: [0, 6, 6, 0] },
        })),
      },
    ],
  }), [investmentSummary, user.currency]);
  useEffect(() => {
    const refreshLocalDay = () => {
      const now = new Date();
      setTodayKey(getDateKey(now));
      setCurrentHour(now.getHours());
    };
    const timer = window.setInterval(refreshLocalDay, 60_000);
    document.addEventListener("visibilitychange", refreshLocalDay);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshLocalDay);
    };
  }, []);
  const dailyPnlVolatilityPoints = useMemo(
    () => calculateDailyPnlVolatility(user.transactions),
    [user.transactions],
  );
  const currentDailyPnlVolatility = dailyPnlVolatilityPoints.at(-1);
  const dailyPnlVolatilityDate = (date: string) => new Intl.DateTimeFormat("en-IN", {
    day: "2-digit", month: "short", year: "numeric", timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
  const dailyVolatilityChartOption = useMemo(() => {
    const points = dailyPnlVolatilityPoints.slice(-30);
    return {
      animation: false,
      grid: { top: 20, right: 10, bottom: 24, left: 42 },
      tooltip: {
        trigger: "axis",
        formatter: (items: Array<{ dataIndex: number }>) => {
          const point = points[items[0]?.dataIndex ?? -1];
          return point ? `${dailyPnlVolatilityDate(point.date)}<br/>${point.direction === "up" ? "P&L up" : point.direction === "down" ? "P&L down" : "Unchanged"}: ${point.percent.toFixed(2)}%` : "";
        },
      },
      xAxis: { type: "category", data: points.map((point) => point.date), boundaryGap: true, axisLabel: { color: "#7f8799", fontSize: 10, formatter: (value: string) => value.slice(5) }, axisLine: { lineStyle: { color: "#2a2d33" } }, axisTick: { show: false } },
      yAxis: { type: "value", min: 0, axisLabel: { color: "#7f8799", fontSize: 10, formatter: (value: number) => `${value}%` }, splitLine: { lineStyle: { color: CHART_GRID_LINE_COLOR } } },
      series: [{
        name: "Daily P&L volatility",
        type: "bar",
        barMaxWidth: 18,
        data: points.map((point) => ({ value: point.percent, itemStyle: { color: point.direction === "up" ? "#22c55e" : point.direction === "down" ? "#ef4444" : "#94a3b8", borderRadius: [3, 3, 0, 0] } })),
      }],
    };
  }, [dailyPnlVolatilityPoints]);
  const filteredTransactions = useMemo(() => {
    const now = new Date();
    let start: Date | null = null;
    if (period === "today") start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (period === "week") { start = new Date(now); start.setDate(now.getDate() - ((now.getDay() + 6) % 7)); start.setHours(0, 0, 0, 0); }
    if (period === "month") start = new Date(now.getFullYear(), now.getMonth(), 1);
    if (period === "lastMonth") start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    if (period === "3m") start = new Date(now.getFullYear(), now.getMonth() - 2, 1);
    if (period === "6m") start = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    if (period === "year") start = new Date(now.getFullYear(), 0, 1);
    const end = period === "lastMonth" ? new Date(now.getFullYear(), now.getMonth(), 1) : null;
    return user.transactions.filter((tx) => {
      const date = parseLocalDate(tx.date);
      return date && (!start || date >= start) && (!end || date < end)
        && (!fromDate || getDateKey(date) >= fromDate) && (!toDate || getDateKey(date) <= toDate)
        && (categoryFilter === "all" || tx.category === categoryFilter)
        && (typeFilter === "all" || tx.type === typeFilter);
    });
  }, [user.transactions, period, fromDate, toDate, categoryFilter, typeFilter, todayKey]);
  const dailyFinancialRows = useMemo(() => {
    const byDate = new Map<string, { date: string; net: number }>();
    filteredTransactions.forEach((transaction) => {
      const parsed = parseLocalDate(transaction.date);
      if (!parsed) return;
      const date = getDateKey(parsed);
      const row = byDate.get(date) ?? { date, net: 0 };
      row.net += transaction.type === "profit" ? transaction.amount : -transaction.amount;
      byDate.set(date, row);
    });
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [filteredTransactions]);
  const profitableDays = dailyFinancialRows.filter((row) => row.net > 0);
  const losingDays = dailyFinancialRows.filter((row) => row.net < 0);
  const flatDays = dailyFinancialRows.filter((row) => row.net === 0);
  const profitableDayRate = dailyFinancialRows.length
    ? (profitableDays.length / dailyFinancialRows.length) * 100
    : 0;
  const averageGreenDay = profitableDays.length
    ? profitableDays.reduce((sum, row) => sum + row.net, 0) / profitableDays.length
    : null;
  const averageRedDay = losingDays.length
    ? losingDays.reduce((sum, row) => sum + Math.abs(row.net), 0) / losingDays.length
    : null;
  const bestPnlDay = dailyFinancialRows.reduce<(typeof dailyFinancialRows)[number] | null>(
    (best, row) => !best || row.net > best.net ? row : best,
    null,
  );
  const worstPnlDay = dailyFinancialRows.reduce<(typeof dailyFinancialRows)[number] | null>(
    (worst, row) => !worst || row.net < worst.net ? row : worst,
    null,
  );
  const dailyOutcomeRows = useMemo(() => {
    const byDate = new Map<string, { date: string; wins: number; losses: number }>();
    filteredTransactions.forEach((transaction) => {
      const date = parseLocalDate(transaction.date);
      if (!date) return;
      const key = getDateKey(date);
      const row = byDate.get(key) ?? { date: key, wins: 0, losses: 0 };
      if (transaction.type === "profit") row.wins += 1;
      else row.losses += 1;
      byDate.set(key, row);
    });
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-30);
  }, [filteredTransactions]);
  const dailyTradeVolumeRows = useMemo(
    () => calculateDailyTradeVolume(user.transactions),
    [user.transactions],
  );
  const dailyTradeVolumeOption = useMemo(() => ({
    animation: false,
    grid: { top: 28, right: 8, bottom: 24, left: 46 },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (params: unknown) => {
        const points = (Array.isArray(params) ? params : []) as { axisValue?: string; seriesName?: string; value?: number }[];
        const date = points[0]?.axisValue;
        return date ? `<strong>${dailyPnlVolatilityDate(date)}</strong><br/>${points.map((point) => `${point.seriesName}: ${formatMoney(Number(point.value ?? 0), user.currency)}`).join("<br/>")}` : "";
      },
    },
    legend: { top: 0, right: 0, itemWidth: 8, itemHeight: 8, textStyle: { color: "#8995a8", fontSize: 10 } },
    xAxis: { type: "category", data: dailyTradeVolumeRows.map((row) => row.date), axisLabel: { color: "#7f8799", fontSize: 10, interval: Math.max(0, Math.ceil(dailyTradeVolumeRows.length / 6) - 1), formatter: (value: string) => value.slice(5) }, axisLine: { lineStyle: { color: "#2a2d33" } }, axisTick: { show: false } },
    yAxis: { type: "value", axisLabel: { color: "#7f8799", fontSize: 10, formatter: (value: number) => formatMoney(value, user.currency) }, splitLine: { lineStyle: { color: CHART_GRID_LINE_COLOR } } },
    series: [
      { name: "Transaction volume", type: "bar", barMaxWidth: 16, itemStyle: { color: "#4f8cff", borderRadius: [3, 3, 0, 0] }, data: dailyTradeVolumeRows.map((row) => row.total) },
    ],
  }), [dailyTradeVolumeRows, user.currency, user.displayCurrency, getCurrencyRateDate()]);
  const dailyTransactionCostRows = useMemo(() => {
    const byDate = new Map<string, { date: string; total: number }>();
    filteredTransactions.forEach((transaction) => {
      const parsed = parseLocalDate(transaction.date);
      if (!parsed) return;
      const date = getDateKey(parsed);
      const row = byDate.get(date) ?? { date, total: 0 };
      row.total += Math.max(0, transaction.costAmount ?? 0);
      byDate.set(date, row);
    });
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [filteredTransactions]);
  const dailyTransactionCostOption = useMemo(() => ({
    animation: false,
    grid: { top: 28, right: 8, bottom: 24, left: 46 },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (params: unknown) => {
        const points = (Array.isArray(params) ? params : []) as { axisValue?: string; seriesName?: string; value?: number }[];
        const date = points[0]?.axisValue;
        return date ? `<strong>${dailyPnlVolatilityDate(date)}</strong><br/>${points.map((point) => `${point.seriesName}: ${formatMoney(Number(point.value ?? 0), user.currency)}`).join("<br/>")}` : "";
      },
    },
    legend: { top: 0, right: 0, itemWidth: 8, itemHeight: 8, textStyle: { color: "#8995a8", fontSize: 10 } },
    xAxis: { type: "category", data: dailyTransactionCostRows.map((row) => row.date), axisLabel: { color: "#7f8799", fontSize: 10, interval: Math.max(0, Math.ceil(dailyTransactionCostRows.length / 6) - 1), formatter: (value: string) => value.slice(5) }, axisLine: { lineStyle: { color: "#2a2d33" } }, axisTick: { show: false } },
    yAxis: { type: "value", axisLabel: { color: "#7f8799", fontSize: 10, formatter: (value: number) => formatMoney(value, user.currency) }, splitLine: { lineStyle: { color: CHART_GRID_LINE_COLOR } } },
    series: [
      { name: "Transaction costs", type: "bar", barMaxWidth: 16, itemStyle: { color: "#f5a524", borderRadius: [3, 3, 0, 0] }, data: dailyTransactionCostRows.map((row) => row.total) },
    ],
  }), [dailyTransactionCostRows, user.currency, user.displayCurrency, getCurrencyRateDate()]);
  const dailyOutcomeOption = useMemo(() => ({
    animation: false,
    grid: { top: 24, right: 8, bottom: 24, left: 30 },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (params: unknown) => {
        const points = (Array.isArray(params) ? params : []) as { axisValue?: string; seriesName?: string; value?: number }[];
        const date = points[0]?.axisValue;
        return date ? `<strong>${dailyPnlVolatilityDate(date)}</strong><br/>${points.map((point) => `${point.seriesName}: ${Number(point.value ?? 0)}`).join("<br/>")}` : "";
      },
    },
    legend: { top: 0, right: 0, itemWidth: 8, itemHeight: 8, textStyle: { color: "#8995a8", fontSize: 10 } },
    xAxis: { type: "category", data: dailyOutcomeRows.map((row) => row.date), axisLabel: { color: "#7f8799", fontSize: 10, interval: Math.max(0, Math.ceil(dailyOutcomeRows.length / 6) - 1), formatter: (value: string) => value.slice(5) }, axisLine: { lineStyle: { color: "#2a2d33" } }, axisTick: { show: false } },
    yAxis: { type: "value", minInterval: 1, axisLabel: { color: "#7f8799", fontSize: 10 }, splitLine: { lineStyle: { color: CHART_GRID_LINE_COLOR } } },
    series: [
      { name: "Wins", type: "bar", stack: "outcomes", barMaxWidth: 16, itemStyle: { color: "#22c55e", borderRadius: [3, 3, 0, 0] }, data: dailyOutcomeRows.map((row) => row.wins) },
      { name: "Losses", type: "bar", stack: "outcomes", barMaxWidth: 16, itemStyle: { color: "#ef4444", borderRadius: [3, 3, 0, 0] }, data: dailyOutcomeRows.map((row) => row.losses) },
    ],
  }), [dailyOutcomeRows]);
  const transactionCount = filteredTransactions.length;
  const monthlyTradeActivity = useMemo(() => {
    const byMonth = new Map<string, { month: string; total: number; wins: number; losses: number }>();
    const dates: Date[] = [];
    filteredTransactions.forEach((transaction) => {
      const date = parseLocalDate(transaction.date);
      if (!date) return;
      dates.push(date);
      const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      const row = byMonth.get(month) ?? { month, total: 0, wins: 0, losses: 0 };
      row.total += 1;
      if (transaction.type === "profit") row.wins += 1;
      else row.losses += 1;
      byMonth.set(month, row);
    });
    dates.sort((a, b) => a.getTime() - b.getTime());
    const monthSpan = dates.length ? Math.max(1, (dates.at(-1)!.getFullYear() - dates[0].getFullYear()) * 12 + dates.at(-1)!.getMonth() - dates[0].getMonth() + 1) : 0;
    return { rows: [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month)), months: monthSpan, average: monthSpan ? transactionCount / monthSpan : 0 };
  }, [filteredTransactions, transactionCount]);
  const filteredSummary = useMemo(() => filteredTransactions.reduce((totals, transaction) => {
    if (transaction.type === "profit") {
      totals.totalProfit += transaction.grossAmount ?? transaction.amount;
      totals.netProfitTotal += transaction.amount;
      totals.profitCount += 1;
    } else if (transaction.type === "loss") {
      totals.totalLoss += transaction.grossAmount ?? transaction.amount;
      totals.netLossTotal += transaction.amount;
      totals.lossCount += 1;
    }
    totals.totalCosts += transaction.costAmount ?? 0;
    return totals;
  }, { totalProfit: 0, totalLoss: 0, netProfitTotal: 0, netLossTotal: 0, totalCosts: 0, profitCount: 0, lossCount: 0 }), [filteredTransactions]);
  const { totalProfit, totalLoss, netProfitTotal, netLossTotal, totalCosts, profitCount, lossCount } = filteredSummary;
  const tradeVolumeSummary = useMemo(() => calculateTradeVolume(user.transactions), [user.transactions]);
  const previousPeriodNet = useMemo(() => {
    if ((fromDate || toDate) && period !== "custom") return null;
    const now = new Date();
    let start: Date | null = null;
    let end: Date | null = null;
    if (period === "today") { start = new Date(now.getFullYear(), now.getMonth(), now.getDate()); end = new Date(start); end.setDate(end.getDate() + 1); }
    if (period === "week") { start = new Date(now); start.setDate(now.getDate() - ((now.getDay() + 6) % 7)); start.setHours(0, 0, 0, 0); end = new Date(start); end.setDate(end.getDate() + 7); }
    if (period === "month") { start = new Date(now.getFullYear(), now.getMonth(), 1); end = new Date(now.getFullYear(), now.getMonth() + 1, 1); }
    if (period === "lastMonth") { start = new Date(now.getFullYear(), now.getMonth() - 1, 1); end = new Date(now.getFullYear(), now.getMonth(), 1); }
    if (period === "3m") { start = new Date(now.getFullYear(), now.getMonth() - 2, 1); end = new Date(now.getFullYear(), now.getMonth() + 1, 1); }
    if (period === "6m") { start = new Date(now.getFullYear(), now.getMonth() - 5, 1); end = new Date(now.getFullYear(), now.getMonth() + 1, 1); }
    if (period === "year") { start = new Date(now.getFullYear(), 0, 1); end = new Date(now.getFullYear() + 1, 0, 1); }
    if (period === "custom" && fromDate && toDate) { start = new Date(`${fromDate}T00:00:00`); end = new Date(`${toDate}T00:00:00`); end.setDate(end.getDate() + 1); }
    if (!start || !end) return null;
    const duration = end.getTime() - start.getTime();
    const previousStart = new Date(start.getTime() - duration);
    const previous = user.transactions.filter((tx) => {
      const date = parseLocalDate(tx.date);
      return date && date >= previousStart && date < start!
        && (categoryFilter === "all" || tx.category === categoryFilter)
        && (typeFilter === "all" || tx.type === typeFilter);
    });
    return previous.reduce((sum, tx) => sum + (tx.type === "profit" ? tx.amount : -tx.amount), 0);
  }, [user.transactions, period, fromDate, toDate, categoryFilter, typeFilter]);

  const totalMovement = totalProfit + totalLoss;
  const profitShareRatio = totalMovement > 0 ? (totalProfit / totalMovement) * 100 : 0;
  const handleSaveCost = () => {
    const nextCost = Number(costInput);
    if (!Number.isFinite(nextCost) || nextCost < 0) {
      return;
    }
    if (onSave) {
      onSave({
        ...user,
        defaultCostAmount: nextCost,
        costLocked: isCostLocked,
      });
    }
    setIsEditingCost(false);
  };

  const streakSummary = useMemo(() => {
    const orderedTransactions = [...filteredTransactions]
      .map((transaction) => ({
        ...transaction,
        parsedDate: parseLocalDate(transaction.date),
      }))
      .filter(
        (
          transaction
        ): transaction is (typeof user.transactions)[number] & {
          parsedDate: Date;
        } => Boolean(transaction.parsedDate)
      )
      .sort(
        (left, right) =>
          left.parsedDate.getTime() - right.parsedDate.getTime()
      );

    if (!orderedTransactions.length) {
      return {
        profitBeforeLoss: null as number | null,
        lossBeforeProfit: null as number | null,
      };
    }

    const profitRuns: number[] = [];
    const lossRuns: number[] = [];

    let currentType = orderedTransactions[0].type;
    let currentLength = 1;

    for (let index = 1; index < orderedTransactions.length; index += 1) {
      const nextType = orderedTransactions[index].type;

      if (nextType === currentType) {
        currentLength += 1;
        continue;
      }

      if (currentType === "profit" && nextType === "loss") {
        profitRuns.push(currentLength);
      }

      if (currentType === "loss" && nextType === "profit") {
        lossRuns.push(currentLength);
      }

      currentType = nextType;
      currentLength = 1;
    }

    const average = (values: number[]) =>
      values.length
        ? values.reduce((sum, value) => sum + value, 0) / values.length
        : null;

    return {
      profitBeforeLoss: average(profitRuns),
      lossBeforeProfit: average(lossRuns),
    };
  }, [filteredTransactions]);

  const monthlyData = useMemo(() => {
    const months: Record<
      string,
      {
        profit: number;
        loss: number;
      }
    > = {};

    filteredTransactions.forEach((transaction) => {
      const month = new Date(transaction.date).toLocaleDateString("en-IN", {
        month: "short",
        year: "numeric",
      });

      if (!months[month]) {
        months[month] = {
          profit: 0,
          loss: 0,
        };
      }

      months[month][transaction.type] += transaction.amount;
    });

    return Object.entries(months).slice(-8);
  }, [filteredTransactions]);

  const categoryData = useMemo(() => {
    const categories: Record<string, number> = {};

    filteredTransactions
      .filter((transaction) => transaction.type === "loss")
      .forEach((transaction) => {
        categories[transaction.category] =
          (categories[transaction.category] || 0) + transaction.amount;
      });

    return Object.entries(categories)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [filteredTransactions]);

  const signedNet = filteredTransactions.reduce((sum, tx) => sum + (tx.type === "profit" ? tx.amount : -tx.amount), 0);
  const winRate = transactionCount ? (profitCount / transactionCount) * 100 : 0;
  const averageWin = profitCount ? netProfitTotal / profitCount : 0;
  const averageLoss = lossCount ? netLossTotal / lossCount : 0;
  const profitFactor = netLossTotal ? netProfitTotal / netLossTotal : (netProfitTotal ? null : 0);
  const expectancy = transactionCount ? filteredTransactions.reduce((sum, tx) => sum + (tx.type === "profit" ? tx.amount : -tx.amount), 0) / transactionCount : 0;
  const tradeDistribution = useMemo(() => {
    const rows = filteredTransactions.map((tx) => tx.type === "profit" ? tx.amount : -tx.amount).sort((a, b) => a - b);
    const best = rows.length ? rows[rows.length - 1] : null;
    const worst = rows.length ? rows[0] : null;
    return { best, worst };
  }, [filteredTransactions]);
  const bestFiveTrades = useMemo(() => [...filteredTransactions]
    .sort((a, b) => (b.type === "profit" ? b.amount : -b.amount) - (a.type === "profit" ? a.amount : -a.amount))
    .slice(0, 5), [filteredTransactions]);
  const worstFiveTrades = useMemo(() => [...filteredTransactions]
    .sort((a, b) => (a.type === "profit" ? a.amount : -a.amount) - (b.type === "profit" ? b.amount : -b.amount))
    .slice(0, 5), [filteredTransactions]);
  const transactionCosts = totalCosts;
  const categories = useMemo(() => [...new Set(user.transactions.map((tx) => tx.category).filter(Boolean))].sort(), [user.transactions]);
  const cumulativeRows = useMemo(() => {
    const grouped = new Map<string, number>();
    filteredTransactions.forEach((tx) => {
      const date = parseLocalDate(tx.date);
      if (!date) return;
      let key = getDateKey(date);
      if (granularity === "month") key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      if (granularity === "year") key = String(date.getFullYear());
      if (granularity === "week") {
        const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
        key = getDateKey(monday);
      }
      grouped.set(key, (grouped.get(key) ?? 0) + (tx.type === "profit" ? tx.amount : -tx.amount));
    });
    let running = 0;
    return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, amount]) => { running += amount; return { key, amount, cumulative: running }; });
  }, [filteredTransactions, granularity]);
  const drawdownRows = useMemo(() => {
    const byDay = new Map<string, number>();
    filteredTransactions.forEach((tx) => {
      const date = parseLocalDate(tx.date);
      if (!date) return;
      const key = getDateKey(date);
      byDay.set(key, (byDay.get(key) ?? 0) + (tx.type === "profit" ? tx.amount : -tx.amount));
    });
    let running = 0;
    let peak = 0;
    return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, net]) => {
      running += net;
      peak = Math.max(peak, running);
      const drawdown = running - peak;
      const peakEquity = user.startingBalance + peak;
      return {
        date,
        net,
        cumulative: running,
        peak,
        equity: user.startingBalance + running,
        peakEquity,
        drawdown,
        drawdownPct: peakEquity > 0 ? (drawdown / peakEquity) * 100 : null,
      };
    });
  }, [filteredTransactions, user.startingBalance]);
  const drawdownSummary = useMemo(() => {
    let currentUnderwaterDays = 0;
    let longestUnderwaterDays = 0;
    drawdownRows.forEach((row) => {
      if (row.drawdown < 0) {
        currentUnderwaterDays += 1;
        longestUnderwaterDays = Math.max(longestUnderwaterDays, currentUnderwaterDays);
      } else {
        currentUnderwaterDays = 0;
      }
    });
    const trough = drawdownRows.reduce<(typeof drawdownRows)[number] | null>(
      (worst, row) => !worst || row.drawdown < worst.drawdown ? row : worst,
      null,
    );
    const percentTrough = drawdownRows.reduce<(typeof drawdownRows)[number] | null>(
      (worst, row) => row.drawdownPct != null
        && (!worst || worst.drawdownPct == null || Math.abs(row.drawdownPct) > Math.abs(worst.drawdownPct))
        ? row
        : worst,
      null,
    );
    return {
      amount: trough ? Math.abs(trough.drawdown) : 0,
      percent: percentTrough?.drawdownPct == null ? null : Math.abs(percentTrough.drawdownPct),
      troughDate: trough?.date ?? null,
      percentTroughDate: percentTrough?.date ?? null,
      currentAmount: drawdownRows.at(-1) ? Math.abs(drawdownRows.at(-1)!.drawdown) : 0,
      longestUnderwaterDays,
      currentUnderwaterDays: (drawdownRows.at(-1)?.drawdown ?? 0) < 0 ? currentUnderwaterDays : 0,
    };
  }, [drawdownRows]);
  const weekdayRows = useMemo(() => {
    const rows = Array.from({ length: 5 }, (_, day) => ({
      day,
      name: WORKDAY_NAMES[day],
      profit: 0,
      loss: 0,
      net: 0,
      count: 0,
      winningTrades: 0,
      losingTrades: 0,
      activeSessions: 0,
      averageDailyNet: 0,
      medianDailyNet: 0,
    }));
    const dailyNet = new Map<string, { weekday: number; net: number }>();
    filteredTransactions.forEach((tx) => {
      const rawDate = parseLocalDate(tx.date);
      if (!rawDate) return;
      const date = getEffectiveWorkdayDate(rawDate);
      const weekday = (date.getDay() + 6) % 7;
      const row = rows[weekday];
      row[tx.type] += tx.grossAmount ?? tx.amount;
      row.net += tx.type === "profit" ? tx.amount : -tx.amount;
      row.count += 1;
      if (tx.type === "profit") row.winningTrades += 1;
      else row.losingTrades += 1;
      const key = getDateKey(date);
      const day = dailyNet.get(key) ?? { weekday, net: 0 };
      day.net += tx.type === "profit" ? tx.amount : -tx.amount;
      dailyNet.set(key, day);
    });
    const dailyNetsByWeekday = Array.from({ length: 5 }, () => [] as number[]);
    dailyNet.forEach(({ weekday, net }) => {
      rows[weekday].activeSessions += 1;
      rows[weekday].averageDailyNet += net;
      dailyNetsByWeekday[weekday].push(net);
    });
    return rows.map((row) => {
      const orderedDailyNets = dailyNetsByWeekday[row.day].sort((a, b) => a - b);
      const middle = Math.floor(orderedDailyNets.length / 2);
      const medianDailyNet = orderedDailyNets.length === 0
        ? 0
        : orderedDailyNets.length % 2
          ? orderedDailyNets[middle]
          : (orderedDailyNets[middle - 1] + orderedDailyNets[middle]) / 2;
      return {
        ...row,
        averageDailyNet: row.activeSessions ? row.averageDailyNet / row.activeSessions : 0,
        medianDailyNet,
      };
    });
  }, [filteredTransactions]);
  const selectedWeekdayTransactions = useMemo(() => {
    if (!selectedWeekday) return [];
    return filteredTransactions
      .filter((tx) => {
        const date = parseLocalDate(tx.date);
        return date && WORKDAY_NAMES[(getEffectiveWorkdayDate(date).getDay() + 6) % 7] === selectedWeekday;
      })
      .sort((a, b) => (parseLocalDate(b.date)?.getTime() ?? 0) - (parseLocalDate(a.date)?.getTime() ?? 0));
  }, [filteredTransactions, selectedWeekday]);
  const weekdayTradesPageSize = 7;
  const weekdayTradesPageCount = Math.max(1, Math.ceil(selectedWeekdayTransactions.length / weekdayTradesPageSize));
  const activeWeekdayTradesPage = Math.min(selectedWeekdayPage, weekdayTradesPageCount);
  const visibleWeekdayTransactions = selectedWeekdayTransactions.slice(
    (activeWeekdayTradesPage - 1) * weekdayTradesPageSize,
    activeWeekdayTradesPage * weekdayTradesPageSize,
  );
  const openWeekdayTrades = (weekday: string) => {
    setSelectedWeekdayPage(1);
    setSelectedWeekday(weekday);
  };
  const filteredExpenses = useMemo(() => {
    const now = new Date();
    let start: Date | null = null;
    if (period === "today") start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (period === "week") { start = new Date(now); start.setDate(now.getDate() - ((now.getDay() + 6) % 7)); start.setHours(0, 0, 0, 0); }
    if (period === "month") start = new Date(now.getFullYear(), now.getMonth(), 1);
    if (period === "lastMonth") start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    if (period === "3m") start = new Date(now.getFullYear(), now.getMonth() - 2, 1);
    if (period === "6m") start = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    if (period === "year") start = new Date(now.getFullYear(), 0, 1);
    const end = period === "lastMonth" ? new Date(now.getFullYear(), now.getMonth(), 1) : null;
    return (user.expenses ?? []).filter((expense) => {
      const date = parseLocalDate(expense.date);
      return date && (!start || date >= start) && (!end || date < end)
        && (!fromDate || getDateKey(date) >= fromDate) && (!toDate || getDateKey(date) <= toDate);
    });
  }, [user.expenses, period, fromDate, toDate]);
  const expenseRows = useMemo(() => {
    const grouped = new Map<string, number>();
    filteredExpenses.forEach((expense) => {
      grouped.set(expense.category || "Other", (grouped.get(expense.category || "Other") ?? 0) + expense.amount);
    });
    return [...grouped.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [filteredExpenses]);
  const investmentAnalysis = useMemo(() => {
    const holdings = (user.investments ?? []).map((holding) => {
      const quantity = holding.quantity ?? 1;
      const value = holding.isClosed
        ? (holding.exitPrice != null ? holding.exitPrice * quantity : holding.currentValue)
        : holding.currentValue;
      const appreciation = holding.directPnl ?? (value - holding.amount);
      const returnPct = holding.amount > 0 ? (appreciation / holding.amount) * 100 : 0;
      return { ...holding, value, appreciation, returnPct };
    });
    const open = holdings.filter((holding) => !holding.isClosed);
    const closed = holdings.filter((holding) => holding.isClosed);
    const investedCapital = holdings.reduce((sum, holding) => sum + holding.amount, 0);
    const openCapital = open.reduce((sum, holding) => sum + holding.amount, 0);
    const marketValue = open.reduce((sum, holding) => sum + holding.value, 0);
    const realized = closed.reduce((sum, holding) => sum + holding.appreciation, 0);
    const unrealized = open.reduce((sum, holding) => sum + holding.appreciation, 0);
    const totalAppreciation = realized + unrealized;
    const largestHolding = [...open].sort((a, b) => b.value - a.value)[0] ?? null;
    const byType = new Map<string, { value: number; invested: number; appreciation: number }>();
    open.forEach((holding) => {
      const row = byType.get(holding.type) ?? { value: 0, invested: 0, appreciation: 0 };
      row.value += holding.value;
      row.invested += holding.amount;
      row.appreciation += holding.appreciation;
      byType.set(holding.type, row);
    });
    return {
      holdings,
      open,
      investedCapital,
      openCapital,
      marketValue,
      realized,
      unrealized,
      totalAppreciation,
      returnPct: investedCapital > 0 ? totalAppreciation / investedCapital * 100 : 0,
      openReturnPct: openCapital > 0 ? unrealized / openCapital * 100 : 0,
      profitableOpenCount: open.filter((holding) => holding.appreciation > 0).length,
      largestHolding,
      largestHoldingSharePct: marketValue > 0 && largestHolding ? largestHolding.value / marketValue * 100 : 0,
      openRanked: [...open].sort((a, b) => b.appreciation - a.appreciation).slice(0, 12),
      byType: [...byType.entries()].map(([type, row]) => ({
        type,
        ...row,
        holdingCount: open.filter((holding) => holding.type === type).length,
        allocationPct: marketValue > 0 ? row.value / marketValue * 100 : 0,
        returnPct: row.invested > 0 ? row.appreciation / row.invested * 100 : 0,
      })).sort((a, b) => b.value - a.value),
      best: [...holdings].sort((a, b) => b.returnPct - a.returnPct)[0] ?? null,
      worst: [...holdings].sort((a, b) => a.returnPct - b.returnPct)[0] ?? null,
    };
  }, [user.investments]);
  const holdingsAppreciationOption = {
    backgroundColor: "transparent",
    grid: { left: 96, right: 25, top: 12, bottom: 42, containLabel: true },
    tooltip: { trigger: "axis", confine: true, axisPointer: { type: "shadow" }, backgroundColor: "#0b0c0e", borderColor: "#2a2d33", textStyle: { color: "#fff" }, formatter: (params: unknown) => {
      const point = (Array.isArray(params) ? params[0] : null) as { name?: string; value?: number; dataIndex?: number } | null;
      const holding = investmentAnalysis.openRanked[point?.dataIndex ?? -1];
      return holding ? `${holding.name}<br/>Unrealized P&amp;L: ${formatMoney(holding.appreciation, user.currency)}<br/>Return on cost: ${holding.returnPct.toFixed(2)}%<br/>Current value: ${formatMoney(holding.value, user.currency)}<br/>Cost basis: ${formatMoney(holding.amount, user.currency)}` : "";
    } },
    xAxis: { type: "value", axisLabel: { color: "#7f8799", formatter: (value: number) => formatMoney(value, user.currency) }, splitLine: { lineStyle: { color: "rgba(148,163,184,.08)" } } },
    yAxis: { type: "category", inverse: true, data: investmentAnalysis.openRanked.map((holding) => holding.name), axisLabel: { color: "#aab5c7", width: 90, overflow: "truncate" }, axisLine: { lineStyle: { color: "#2a2d33" } } },
    media: [{ query: { maxWidth: 520 }, option: { grid: { left: 82, right: 6, top: 14, bottom: 32, containLabel: false }, xAxis: { axisLabel: { fontSize: 10, hideOverlap: true, margin: 5, formatter: (value: number) => new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(value) } }, yAxis: { axisLabel: { fontSize: 10, width: 72, margin: 7 } } } }],
    series: [{ type: "bar", name: "Unrealized P&L", markLine: { silent: true, symbol: "none", lineStyle: { color: "#718096", type: "dashed" }, data: [{ xAxis: 0 }] }, data: investmentAnalysis.openRanked.map((holding) => ({ value: holding.appreciation, itemStyle: { color: holding.appreciation >= 0 ? "#22c55e" : "#ef4444", borderRadius: [0, 4, 4, 0] } })), barMaxWidth: 16 }],
  };
  const allocationOption = {
    backgroundColor: "transparent",
    tooltip: { trigger: "item", backgroundColor: "#0b0c0e", borderColor: "#2a2d33", textStyle: { color: "#fff" }, formatter: (params: unknown) => {
      const point = params as { dataIndex?: number };
      const row = investmentAnalysis.byType[point.dataIndex ?? -1];
      return row ? `${row.type.replaceAll("_", " ")}<br/>Market value: ${formatMoney(row.value, user.currency)} (${row.allocationPct.toFixed(1)}%)<br/>Cost basis: ${formatMoney(row.invested, user.currency)}<br/>Unrealized P&amp;L: ${formatMoney(row.appreciation, user.currency)}<br/>Return on cost: ${row.returnPct.toFixed(2)}%<br/>Holdings: ${row.holdingCount}` : "";
    } },
    legend: { bottom: 0, textStyle: { color: "#aab5c7" } },
    graphic: [{ type: "text", left: "center", top: "41%", style: { text: formatMoney(investmentAnalysis.marketValue, user.currency), fill: "#edf2f8", fontSize: 15, fontWeight: 700, textAlign: "center" } }],
    series: [{ type: "pie", radius: ["48%", "72%"], center: ["50%", "45%"], label: { color: "#cbd5e1", formatter: "{d}%" }, data: investmentAnalysis.byType.map((row) => ({ name: row.type.replaceAll("_", " "), value: row.value })) }],
  };

  const activityOptions: Highcharts.Options = {
    accessibility: {
      enabled: false,
    },
    chart: {
      type: "column",
      backgroundColor: "transparent",
      height: 340,
    },
    title: {
      text: undefined,
    },
    credits: {
      enabled: false,
    },
    xAxis: {
      categories: monthlyData.map(([label]) => label),
      labels: {
        style: {
          color: "#7f8799",
        },
      },
      lineColor: "#24272c",
    },
    yAxis: {
      min: 0,
      title: {
        text: undefined,
      },
      gridLineColor: "#1b1d21",
      labels: {
        style: {
          color: "#7f8799",
        },
        formatter() {
          return formatMoney(Number(this.value), user.currency);
        },
      },
    },
    tooltip: {
      shared: true,
      backgroundColor: "#0b0c0e",
      borderColor: "#2a2d33",
      style: {
        color: "#ffffff",
      },
      formatter: function () {
        const context = this as unknown as { x?: string | number; points?: Array<{ series: { name: string }; y?: number }> };
        const values = context.points ?? [];
        return [String(context.x ?? ""), ...values.map((point) => `${point.series.name}: ${formatChartMoney(Number(point.y ?? 0), user.currency)}`)].join("<br/>");
      },
    },
    legend: {
      itemStyle: {
        color: "#cbd0dc",
      },
    },
    plotOptions: {
      column: {
        borderRadius: 6,
        grouping: true,
        pointPadding: 0.12,
        groupPadding: 0.18,
        minPointLength: 8,
      },
      series: {
        marker: {
          enabled: false,
        },
      },
    },
    series: [
      {
        type: "column",
        name: "Profit",
        color: "#22c55e",
        data: monthlyData.map(([, values]) => values.profit),
      },
      {
        type: "column",
        name: "Loss",
        color: "#ef4444",
        data: monthlyData.map(([, values]) => values.loss),
      },
    ],
  };

  const distributionOption = {
    backgroundColor: "transparent",
    tooltip: {
      trigger: "item",
      backgroundColor: "#0b0c0e",
      borderColor: "#2a2d33",
      textStyle: {
        color: "#ffffff",
      },
      formatter: "{b}<br/>{c} ({d}%)",
    },
    legend: {
      top: "bottom",
      textStyle: {
        color: "#cbd0dc",
      },
    },
    series: [
      {
      name: "Expense categories",
        type: "pie",
        radius: ["54%", "80%"],
        center: ["50%", "42%"],
        itemStyle: {
          borderColor: "#0b0c0e",
          borderWidth: 2,
        },
        label: {
          color: "#d7dde8",
        },
        data:
          expenseRows.length > 0
            ? expenseRows.map((item, index) => ({
                name: item.name,
                value: item.value,
                itemStyle: {
                  color: [
                    "#4f8cff",
                    "#22c55e",
                    "#f59e0b",
                    "#ef4444",
                    "#8b5cf6",
                    "#22c55e",
                  ][index % 6],
                },
              }))
            : [
                {
                  name: "No recorded expenses",
                  value: 1,
                  itemStyle: {
                    color: "#2a2d33",
                  },
                },
              ],
      },
    ],
  };

  const healthOption = {
    backgroundColor: "transparent",
    series: [
      {
        type: "gauge",
        startAngle: 180,
        endAngle: 0,
        center: ["50%", "59%"],
        radius: "88%",
        min: 0,
        max: 100,
        progress: {
          show: true,
          roundCap: true,
          width: 18,
          itemStyle: {
            color:
              profitableDayRate >= 60
                ? "#22c55e"
                : profitableDayRate >= 40
                  ? "#f59e0b"
                  : "#ef4444",
          },
        },
        axisLine: {
          roundCap: true,
          lineStyle: {
            width: 18,
            color: [[1, "#1b1d21"]],
          },
        },
        axisTick: {
          show: false,
        },
        splitLine: {
          show: false,
        },
        axisLabel: {
          show: false,
        },
        pointer: {
          show: false,
        },
        detail: {
          valueAnimation: true,
          formatter: "{value}%",
          color: "#eef2f8",
          fontSize: 26,
          fontWeight: "bold",
          offsetCenter: [0, "10%"],
        },
        title: {
          offsetCenter: [0, "42%"],
          color: "#7f8799",
          fontSize: 9,
        },
        data: [
          {
            value: Number(profitableDayRate.toFixed(1)),
            name: "profitable days",
          },
        ],
      },
    ],
  };

  const cumulativeOption = {
    backgroundColor: "transparent",
    grid: { left: 12, right: 12, top: 24, bottom: 50, containLabel: true },
    tooltip: { trigger: "axis", backgroundColor: "#0b0c0e", borderColor: "#2a2d33", textStyle: { color: "#fff" }, formatter: (params: unknown) => {
      const point = (Array.isArray(params) ? params[0] : null) as { axisValue?: string; value?: number } | null;
      return `${point?.axisValue ?? ""}<br/>Cumulative P&L: ${formatMoney(Number(point?.value ?? 0), user.currency)}`;
    } },
    xAxis: { type: "category", boundaryGap: false, data: cumulativeRows.map((row) => row.key), axisLabel: { color: "#7f8799", hideOverlap: true, interval: "auto" }, axisLine: { lineStyle: { color: "#2a2d33" } }, splitLine: { show: true, lineStyle: { color: CHART_GRID_LINE_COLOR, width: 1 } } },
    yAxis: { type: "value", axisLabel: { color: "#7f8799", formatter: (value: number) => formatMoney(value, user.currency) }, axisLine: { lineStyle: { color: "#2a2d33" } }, splitLine: { show: true, lineStyle: { color: CHART_GRID_LINE_COLOR, width: 1 } } },
    media: [{ query: { maxWidth: 520 }, option: { grid: { left: 10, right: 10, top: 18, bottom: 42, containLabel: true }, xAxis: { axisLabel: { fontSize: 10, hideOverlap: true, interval: "auto", margin: 8 } }, yAxis: { axisLabel: { fontSize: 10, margin: 6 } } } }],
    series: [{ name: "Cumulative P&L", type: "line", smooth: true, showSymbol: false, data: cumulativeRows.map((row) => row.cumulative), lineStyle: { color: "#4f8cff", width: 3 }, areaStyle: { color: "rgba(79,140,255,0.14)" }, markLine: { silent: true, symbol: "none", lineStyle: { color: "#687386", type: "dashed" }, data: [{ yAxis: 0 }] } }],
  };
  const drawdownOption = {
    backgroundColor: "transparent",
    grid: { left: 12, right: 12, top: 16, bottom: 42, containLabel: true },
    tooltip: { trigger: "axis", confine: true, backgroundColor: "#0b0c0e", borderColor: "#2a2d33", textStyle: { color: "#fff" }, formatter: (params: unknown) => {
      const point = (Array.isArray(params) ? params[0] : null) as { axisValue?: string; data?: { value?: number; drawdownPct?: number | null; cumulative?: number; peak?: number } } | null;
      if (!point) return "";
      const data = point.data ?? {};
      const percent = data.drawdownPct == null ? "Unavailable" : `${Math.abs(data.drawdownPct).toFixed(2)}%`;
      return `<strong>${point.axisValue ?? ""}</strong><br/>Drawdown: ${formatMoney(Math.abs(Number(data.value ?? 0)), user.currency)}<br/>Peak-equity decline: ${percent}<br/>Cumulative P&amp;L: ${formatMoney(Number(data.cumulative ?? 0), user.currency)}<br/>Previous high-water mark: ${formatMoney(Number(data.peak ?? 0), user.currency)}`;
    } },
    xAxis: { type: "category", data: drawdownRows.map((row) => row.date), axisLabel: { color: "#7f8799", interval: Math.max(0, Math.ceil(drawdownRows.length / 10) - 1), hideOverlap: true }, axisLine: { lineStyle: { color: "#2a2d33" } } },
    yAxis: { type: "value", max: 0, axisLabel: { color: "#7f8799", formatter: (value: number) => formatMoney(value, user.currency) }, splitLine: { show: true, lineStyle: { color: CHART_GRID_LINE_COLOR, width: 1 } } },
    media: [{ query: { maxWidth: 520 }, option: { grid: { left: 42, right: 2, top: 12, bottom: 34, containLabel: false }, xAxis: { axisLabel: { fontSize: 10, margin: 6, hideOverlap: true, formatter: (value: string) => value.slice(5) } }, yAxis: { axisLabel: { fontSize: 10, margin: 4, formatter: (value: number) => new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(Math.abs(value)) } } } }],
    series: [{ name: "Peak-to-trough drawdown", type: "line", step: "end", showSymbol: false, data: drawdownRows.map((row) => ({ value: row.drawdown, drawdownPct: row.drawdownPct, cumulative: row.cumulative, peak: row.peak })), lineStyle: { color: "#ef4444", width: 2 }, areaStyle: { color: "rgba(239,68,68,0.14)" } }],
  };
  const weekdayOption = {
    backgroundColor: "transparent", grid: { left: 12, right: 12, top: 42, bottom: 42, containLabel: true },
    tooltip: { trigger: "axis", confine: true, axisPointer: { type: "shadow", shadowStyle: { color: "rgba(148, 163, 184, .07)" } }, backgroundColor: "#0b0c0e", borderColor: "#2a2d33", borderWidth: 1, textStyle: { color: "#e6edf7", fontSize: 11 }, formatter: (params: unknown) => {
      const points = (Array.isArray(params) ? params : []) as { axisValue?: string; seriesName?: string; value?: number }[];
      if (!points.length) return "";
      const row = weekdayRows.find((weekday) => weekday.name.slice(0, 3) === points[0].axisValue);
      return row ? weekdayChartMode === "volume"
        ? `<strong>${row.name}</strong><br/>Total trades: ${row.count}<br/>Winning trades: ${row.winningTrades}<br/>Losing trades: ${row.losingTrades}<br/>Active dates: ${row.activeSessions}<br/>Average trades per active date: ${row.activeSessions ? (row.count / row.activeSessions).toFixed(1) : "0.0"}`
        : `<strong>${row.name}</strong><br/>Gross profit: ${formatMoney(row.profit, user.currency)}<br/>Gross loss: ${formatMoney(-row.loss, user.currency)}<br/>Net P&amp;L after recorded costs: ${formatMoney(row.net, user.currency)}<br/>Trades: ${row.count} across ${row.activeSessions} active dates<br/>Average net per active date: ${formatMoney(row.averageDailyNet, user.currency)}<br/>Median net per active date: ${formatMoney(row.medianDailyNet, user.currency)}` : "";
    } },
    legend: { top: 4, itemWidth: 11, itemHeight: 11, itemGap: 22, textStyle: { color: "#aab5c7", fontSize: 12, fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif" } },
    xAxis: { type: "category", data: weekdayRows.map((row) => row.name.slice(0, 3)), axisLabel: { color: "#a0aec0", fontSize: 12, fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif", margin: 15 }, axisTick: { show: false }, axisLine: { lineStyle: { color: "#2a2d33" } }, splitLine: { show: true, lineStyle: { color: CHART_GRID_LINE_COLOR, width: 1 } } },
    yAxis: { type: "value", min: weekdayChartMode === "volume" ? 0 : undefined, axisLabel: { color: "#a0aec0", fontSize: 11, fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif", margin: 13, formatter: (value: number) => weekdayChartMode === "volume" ? `${value}` : formatMoney(value, user.currency) }, axisLine: { show: false }, axisTick: { show: false }, splitLine: { show: true, lineStyle: { color: CHART_GRID_LINE_COLOR, width: 1 } } },
    media: [{ query: { maxWidth: 520 }, option: { grid: { left: 38, right: 2, top: 42, bottom: 34, containLabel: false }, legend: { left: "center", itemGap: 10, itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 10 } }, xAxis: { axisLabel: { fontSize: 9, margin: 8 } }, yAxis: { axisLabel: { fontSize: 10, margin: 4, formatter: (value: number) => weekdayChartMode === "volume" ? `${value}` : new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(value) } } } }],
    series: weekdayChartMode === "volume"
      ? [{ name: "Winning trades", type: "bar", stack: "trades", barMaxWidth: 30, data: weekdayRows.map((row) => row.winningTrades), itemStyle: { color: "#22c55e", borderRadius: [4, 4, 0, 0] } }, { name: "Losing trades", type: "bar", stack: "trades", barMaxWidth: 30, data: weekdayRows.map((row) => row.losingTrades), itemStyle: { color: "#ef4444", borderRadius: [4, 4, 0, 0] } }]
      : [{ name: "Gross profit", type: "bar", barMaxWidth: 26, data: weekdayRows.map((row) => row.profit), itemStyle: { color: "#22c55e", borderRadius: [4, 4, 0, 0] } }, { name: "Gross loss", type: "bar", barMaxWidth: 26, data: weekdayRows.map((row) => -row.loss), itemStyle: { color: "#ef4444", borderRadius: [0, 0, 4, 4] } }, { name: "Net P&L", type: "line", data: weekdayRows.map((row) => row.net), symbol: "circle", symbolSize: 7, showSymbol: true, itemStyle: { color: "#4f8cff", borderColor: "#dbeafe", borderWidth: 1.5 }, lineStyle: { color: "#4f8cff", width: 2.5 }, z: 3 }],
  };
  const weekdayChartEvents = {
    click: (event: { dataIndex?: number; axisValue?: string; name?: string }) => {
      const label = event.axisValue ?? event.name;
      const row = typeof event.dataIndex === "number" ? weekdayRows[event.dataIndex] : weekdayRows.find((weekday) => weekday.name.slice(0, 3) === label);
      if (row) openWeekdayTrades(row.name);
    },
  };
  const activeWeekdays = weekdayRows.filter((row) => row.count > 0);
  const bestWeekdayNet = activeWeekdays.length ? Math.max(...activeWeekdays.map((row) => row.net)) : null;
  const worstWeekdayNet = activeWeekdays.length ? Math.min(...activeWeekdays.map((row) => row.net)) : null;
  const busiestWeekday = activeWeekdays.reduce<(typeof weekdayRows)[number] | null>((best, row) => !best || row.count > best.count ? row : best, null);
  const bestWeekday = activeWeekdays.reduce<(typeof weekdayRows)[number] | null>((best, row) => !best || row.net > best.net ? row : best, null);
  const bestAverageWeekday = activeWeekdays.reduce<(typeof weekdayRows)[number] | null>((best, row) => !best || row.averageDailyNet > best.averageDailyNet ? row : best, null);
  const bestMedianWeekday = activeWeekdays.reduce<(typeof weekdayRows)[number] | null>((best, row) => !best || row.medianDailyNet > best.medianDailyNet ? row : best, null);
  const weekdayOutlook = useMemo(() => {
    const now = new Date();
    const isTradingWeekday = now.getDay() >= 1 && now.getDay() <= 5;
    if (isTradingWeekday && currentHour < 19) now.setDate(now.getDate() - 1);
    return getWeekdayOutlook(user.transactions, now);
  }, [user.transactions, todayKey, currentHour]);
  const weekdayOutlookIsToday = getDateKey(weekdayOutlook.date) === todayKey;
  const activeFilterCount = Number(period !== "all") + Number(Boolean(fromDate)) + Number(Boolean(toDate)) + Number(categoryFilter !== "all") + Number(typeFilter !== "all");

  return (
    <div className="page-content">
      <div className="dashboard-header">
        <div>
          <span className="eyebrow">ANALYTICS</span>

          <h1>Performance analytics</h1>

          <p>Measure realized trading performance, attribution, consistency, and recorded risk.</p>
        </div>

        <div className="dashboard-actions">
          <div className="analytics-pill">
            <Activity size={16} />
            {transactionCount} transactions
          </div>

          <div className="analytics-pill">
            <ArrowUpRight size={16} />
            {formatMoney(totalProfit)} profit
          </div>

          <div className="analytics-pill negative">
            <ArrowDownRight size={16} />
            {formatMoney(totalLoss)} loss
          </div>
        </div>
      </div>

      <section className="analytics-filter-bar" aria-label="Analytics filters">
        <label><span>Date range</span><select value={period} onChange={(event) => { setPeriod(event.target.value); }}>
          <option value="all">All time</option><option value="today">Today</option><option value="week">This week</option><option value="month">This month</option><option value="lastMonth">Last month</option><option value="3m">Last 3 months</option><option value="6m">Last 6 months</option><option value="year">This year</option><option value="custom">Custom dates</option>
        </select></label>
        <label><span>From</span><input aria-label="From date" type="date" value={fromDate} onChange={(event) => { setFromDate(event.target.value); }} /></label>
        <label><span>To</span><input aria-label="To date" type="date" value={toDate} onChange={(event) => { setToDate(event.target.value); }} /></label>
        <label><span>Category</span><select value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); }}><option value="all">All categories</option>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
        <label><span>Transaction type</span><select value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value); }}><option value="all">All types</option><option value="profit">Profit</option><option value="loss">Loss</option></select></label>
        <label className="analytics-compare-toggle"><input type="checkbox" checked={comparePrevious} onChange={(event) => setComparePrevious(event.target.checked)} />Compare previous period</label>
        <div className="analytics-filter-result"><CalendarDays size={16} />{transactionCount} matching records</div>
        <div className="analytics-filter-actions"><span>{activeFilterCount ? `${activeFilterCount} active filter${activeFilterCount === 1 ? "" : "s"}` : "No additional filters"}</span><button type="button" onClick={() => { setPeriod("all"); setFromDate(""); setToDate(""); setCategoryFilter("all"); setTypeFilter("all"); setComparePrevious(false); }}> <RotateCcw size={14} /> Reset filters</button></div>
      </section>

      <section className="analytics-kpi-grid" aria-label="Performance metrics">
        {[
          ["Realized net P&L", formatMoney(signedNet, user.currency), `Saved net transaction result after recorded costs; costs are not deducted twice.${comparePrevious && previousPeriodNet != null ? ` Previous period: ${formatMoney(previousPeriodNet, user.currency)} (${formatMoney(signedNet - previousPeriodNet, user.currency)} change).` : comparePrevious ? " Previous-period comparison is unavailable for this custom range." : ""}`, signedNet >= 0],
          ["Gross profit", formatMoney(totalProfit, user.currency), `${profitCount} winning transactions`, true],
          ["Gross loss", formatMoney(totalLoss, user.currency), `${lossCount} losing transactions`, false],
          ["Win rate", `${winRate.toFixed(1)}%`, "Winning transactions / all trades", winRate >= 50],
          ["Profit factor", profitFactor == null ? "No losses" : profitFactor.toFixed(2), "Net wins / net losses after recorded costs", (profitFactor ?? 1) >= 1],
          ["Average winning transaction", formatMoney(averageWin, user.currency), "Average net result per winning record", true],
          ["Average losing transaction", formatMoney(averageLoss, user.currency), "Average net loss per losing record", false],
          ["Expectancy", formatMoney(expectancy, user.currency), "Average recorded net P&L per transaction", expectancy >= 0],
          ["Maximum drawdown", formatMoney(drawdownSummary.amount, user.currency), "Largest daily peak-to-trough decline", false],
          ["Largest gain", tradeDistribution.best == null ? "—" : formatMoney(tradeDistribution.best, user.currency), "Best single transaction record", true],
          ["Largest loss", tradeDistribution.worst == null ? "—" : formatMoney(tradeDistribution.worst, user.currency), "Worst single transaction record", false],
          ["Average trades per month", monthlyTradeActivity.months ? Math.round(monthlyTradeActivity.average).toLocaleString() : "—", monthlyTradeActivity.months ? `${transactionCount} saved trades across ${monthlyTradeActivity.months} calendar months` : "No matching trade history", true],
        ].map(([label, value, help, positive]) => <article className="analytics-kpi-card" key={String(label)} title={String(help)}>
          <span>{label}</span><strong className={String(label) === "Average trades per month" ? "neutral" : positive ? "positive" : "negative"}>{value}</strong><small>{help}</small>
        </article>)}
        <article
          className="analytics-kpi-card analytics-investment-kpi-card"
          role="button"
          tabIndex={0}
          aria-label="Open investment trend graph"
          title="Click to view investment trend and asset breakdown"
          onClick={() => setShowInvestmentTrend(true)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              setShowInvestmentTrend(true);
            }
          }}
        >
          <span>Investments <ArrowUpRight size={13} aria-hidden="true" /></span>
          <strong className={investmentSummary.count === 0 ? "neutral" : investmentSummary.totalPnl >= 0 ? "positive" : "negative"}>
            {investmentSummary.count === 0 ? "—" : formatMoney(investmentSummary.portfolioValue || investmentSummary.totalValue, user.currency)}
          </strong>
          <small>
            {investmentSummary.count === 0
              ? "No investments recorded yet · Click to view chart"
              : `${investmentSummary.count} holdings (${investmentSummary.openCount} open) · ${investmentSummary.totalPnl >= 0 ? "+" : ""}${formatMoney(investmentSummary.totalPnl, user.currency)} P&L · Click for trend`}
          </small>
        </article>
      </section>

      <ChartPanel className="analytics-trade-volume-chart" title="Monthly trade volume" subtitle={`Recorded trades by calendar month · ${transactionCount} matching trades in the current analytics range`}>
        <EChartsChart option={{
          backgroundColor: "transparent",
          grid: { left: 12, right: 12, top: 24, bottom: 42, containLabel: true },
          tooltip: { trigger: "axis", confine: true, axisPointer: { type: "shadow" }, backgroundColor: "#0b0c0e", borderColor: "#2a2d33", textStyle: { color: "#e6edf7" }, formatter: (params: unknown) => {
            const points = (Array.isArray(params) ? params : []) as { axisValue?: string; seriesName?: string; value?: number }[];
            const row = monthlyTradeActivity.rows.find((item) => item.month === points[0]?.axisValue);
            return row ? `<strong>${row.month}</strong><br/>Total trades: ${row.total}<br/>Winning trades: ${row.wins}<br/>Losing trades: ${row.losses}` : "";
          } },
          legend: { top: 0, textStyle: { color: "#aab5c7" } },
          xAxis: { type: "category", data: monthlyTradeActivity.rows.map((row) => row.month), axisLabel: { color: "#8795a9", hideOverlap: true }, axisTick: { show: false }, axisLine: { lineStyle: { color: "rgba(148, 163, 184, .2)" } } },
          yAxis: { type: "value", min: 0, minInterval: 1, axisLabel: { color: "#8795a9", formatter: (value: number) => `${value}` }, splitLine: { lineStyle: { color: CHART_GRID_LINE_COLOR } } },
          media: [{ query: { maxWidth: 520 }, option: { grid: { left: 38, right: 2, top: 38, bottom: 32, containLabel: false }, legend: { top: 0, left: "center", itemWidth: 10, itemHeight: 10, itemGap: 7, textStyle: { fontSize: 10 } }, xAxis: { axisLabel: { fontSize: 10, rotate: 0, hideOverlap: true, margin: 7 } }, yAxis: { axisLabel: { fontSize: 10, margin: 4 } } } }],
          series: [
            { name: "Winning trades", type: "bar", stack: "volume", barMaxWidth: 28, data: monthlyTradeActivity.rows.map((row) => row.wins), itemStyle: { color: "#22c55e", borderRadius: [4, 4, 0, 0] } },
            { name: "Losing trades", type: "bar", stack: "volume", barMaxWidth: 28, data: monthlyTradeActivity.rows.map((row) => row.losses), itemStyle: { color: "#ef4444", borderRadius: [4, 4, 0, 0] } },
          ],
        }} style={{ height: 280, width: "100%" }} notMerge lazyUpdate />
      </ChartPanel>

      <ChartPanel className="analytics-cumulative-chart" title="Cumulative profit & loss" subtitle="Cumulative recorded net P&L over the selected range">
        <div className="analytics-chart-controls"><span>Group by</span>{[["day", "Daily"], ["week", "Weekly"], ["month", "Monthly"], ["year", "Yearly"]].map(([value, label]) => <button className={granularity === value ? "active" : ""} type="button" key={value} onClick={() => setGranularity(value)}>{label}</button>)}</div>
        <EChartsChart option={cumulativeOption} style={{ height: "clamp(380px, 52vh, 640px)", width: "100%" }} notMerge lazyUpdate />
      </ChartPanel>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-card-top">
            <div className="stat-icon">
              <BarChart3 size={19} />
            </div>
            <span>Analytics scope</span>
          </div>
          <div className="stat-value">{formatMoney(totalMovement)}</div>
          <div className="stat-trend positive">Total tracked movement</div>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <div className="stat-icon">
              <TrendingUp size={19} />
            </div>
            <span>Profit ratio</span>
          </div>
          <div className="stat-value">{profitShareRatio.toFixed(0)}%</div>
          <div className="stat-trend positive">Share of positive activity</div>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <div className="stat-icon">
              <TrendingDown size={19} />
            </div>
            <span>Expense groups</span>
          </div>
          <div className="stat-value">{categoryData.length}</div>
          <div className="stat-trend negative">Categories with losses</div>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <div className="stat-icon">
              <Wallet size={19} />
            </div>
            <span>Current balance</span>
          </div>
          <div className="stat-value">
            {formatMoney(user.currentBalance ?? (user.startingBalance + totalProfit - totalLoss))}
          </div>
          <div className="stat-trend positive">Live account balance</div>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <div className="stat-icon">
              <DollarSign size={19} />
            </div>
            <span>Cost</span>
          </div>
          {isEditingCost ? (
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
              <input
                type="number"
                min="0"
                step="0.01"
                value={costInput}
                onChange={(event) => setCostInput(event.target.value)}
                autoFocus
                placeholder="0.00"
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  border: "1px solid rgba(59, 130, 246, 0.3)",
                  borderRadius: 6,
                  backgroundColor: "var(--bg-tertiary)",
                  color: "var(--text-primary)",
                  fontSize: 14,
                  fontWeight: 600,
                }}
              />
              <button
                type="button"
                onClick={handleSaveCost}
                style={{
                  padding: "6px 8px",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  color: "#22c55e",
                }}
                title="Save cost"
              >
                <Check size={18} />
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
              <div className="stat-value">{formatMoney(totalCosts)}</div>
              <button
                type="button"
                onClick={() => setIsEditingCost(true)}
                disabled={isCostLocked}
                style={{
                  padding: "6px 8px",
                  background: "none",
                  border: "none",
                  cursor: isCostLocked ? "not-allowed" : "pointer",
                  color: isCostLocked ? "var(--text-quaternary)" : "var(--text-secondary)",
                  opacity: isCostLocked ? 0.5 : 1,
                }}
                title={isCostLocked ? "Cost is locked" : "Edit cost"}
              >
                <Pencil size={16} />
              </button>
            </div>
          )}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div className="stat-trend">All transaction cost</div>
            <button
              type="button"
              onClick={() => setIsCostLocked(!isCostLocked)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "4px",
                padding: "4px 8px",
                background: isCostLocked ? "rgba(239, 68, 68, 0.1)" : "rgba(59, 130, 246, 0.1)",
                border: `1px solid ${isCostLocked ? "#ef4444" : "#3b82f6"}`,
                borderRadius: "4px",
                color: isCostLocked ? "#ef4444" : "#3b82f6",
                cursor: "pointer",
                fontSize: "9px",
                fontWeight: 600,
              }}
              title={isCostLocked ? "Click to unlock cost" : "Click to lock cost"}
            >
              {isCostLocked ? <Lock size={12} /> : <LockOpen size={12} />}
              {isCostLocked ? "Locked" : "Unlocked"}
            </button>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <div className="stat-icon">
              <Activity size={19} />
            </div>
            <span>Total transactions</span>
          </div>
          <div className="stat-value">{transactionCount}</div>
          <div className="stat-trend positive">All transaction entries</div>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <div className="stat-icon">
              <ArrowUpRight size={19} />
            </div>
            <span>Profit entries</span>
          </div>
          <div className="stat-value">{profitCount}</div>
          <div className="stat-trend positive">Count of profit transactions</div>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <div className="stat-icon">
              <ArrowDownRight size={19} />
            </div>
            <span>Loss entries</span>
          </div>
          <div className="stat-value">{lossCount}</div>
          <div className="stat-trend negative">Count of loss transactions</div>
        </div>

      </div>

      <div className="stats-grid analytics-insight-grid">
        <div
          className="stat-card stat-card-tall analytics-clickable-chart-card"
          role="button"
          tabIndex={0}
          aria-label="Open Win-loss rhythm graph"
          onClick={() => setExpandedDetailCard("rhythm")}
          onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setExpandedDetailCard("rhythm"); } }}
        >
          <div className="stat-card-top">
            <div className="stat-icon">
              <Activity size={19} />
            </div>
            <span>Win-loss rhythm <Maximize2 size={12} className="analytics-card-expand-icon" aria-hidden="true" /></span>
          </div>
          <div className="analytics-summary stat-card-tall-content">
            <div className="snapshot-item" style={{ padding: "10px 12px" }}>
              <span>Avg profits before loss</span>
              <strong>
                {streakSummary.profitBeforeLoss == null
                  ? "—"
                  : streakSummary.profitBeforeLoss.toFixed(1)}
              </strong>
            </div>

            <div className="snapshot-item" style={{ padding: "10px 12px" }}>
              <span>Avg losses before profit</span>
              <strong>
                {streakSummary.lossBeforeProfit == null
                  ? "—"
                  : streakSummary.lossBeforeProfit.toFixed(1)}
              </strong>
            </div>
          </div>
          <div className="stat-trend">Daily win and loss counts · latest 30 active days</div>
          {dailyOutcomeRows.length
            ? <EChartsChart option={dailyOutcomeOption} style={{ height: 190, marginTop: 10, width: "100%" }} notMerge lazyUpdate />
            : <div className="analytics-volatility-unavailable">Record trades to see the daily win-loss chart.</div>}
        </div>

        <div
          className="stat-card stat-card-tall analytics-clickable-chart-card"
          role="button"
          tabIndex={0}
          aria-label="Open Daily P&L Volatility graph"
          title="Daily P&L volatility = absolute daily net P&L movement divided by the absolute previous recorded P&L close, multiplied by 100. Zero previous closes are skipped."
          onClick={() => setExpandedDetailCard("volatility")}
          onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setExpandedDetailCard("volatility"); } }}
        >
          <div className="stat-card-top">
            <div className="stat-icon"><Activity size={19} /></div>
            <span>Daily P&amp;L Volatility <Maximize2 size={12} className="analytics-card-expand-icon" aria-hidden="true" /></span>
          </div>
          <div className={`stat-value ${currentDailyPnlVolatility?.direction === "up" ? "positive" : currentDailyPnlVolatility?.direction === "down" ? "negative" : ""}`}>
            {currentDailyPnlVolatility ? `${currentDailyPnlVolatility.percent.toFixed(2)}%` : "—"}
          </div>
          <div className="stat-trend">Based on saved daily P&amp;L closes, not market prices or implied volatility</div>
          {currentDailyPnlVolatility ? <>
            <div className="analytics-pnl-volatility-details">
              <span><small>Previous P&amp;L close</small><strong>{formatPreciseMoney(currentDailyPnlVolatility.previousClose, user.currency ?? "INR")}</strong></span>
              <span><small>Current P&amp;L close</small><strong>{formatPreciseMoney(currentDailyPnlVolatility.currentClose, user.currency ?? "INR")}</strong></span>
              <span><small>Absolute movement</small><strong>{formatPreciseMoney(currentDailyPnlVolatility.absoluteMovement, user.currency ?? "INR")}</strong></span>
              <span><small>Observations</small><strong>{dailyPnlVolatilityPoints.length} daily readings</strong></span>
            </div>
            <div className={`stat-trend ${currentDailyPnlVolatility.direction === "up" ? "positive" : currentDailyPnlVolatility.direction === "down" ? "negative" : ""}`}>
              {currentDailyPnlVolatility.direction === "up" ? <ArrowUpRight size={14} /> : currentDailyPnlVolatility.direction === "down" ? <ArrowDownRight size={14} /> : null}
              {dailyPnlVolatilityDate(currentDailyPnlVolatility.date)} · P&amp;L {currentDailyPnlVolatility.direction === "up" ? "increased" : currentDailyPnlVolatility.direction === "down" ? "decreased" : "was unchanged"}
            </div>
          </> : <div className="stat-trend analytics-volatility-unavailable">No percentage is available until a valid non-zero previous P&amp;L close exists.</div>}
          {dailyPnlVolatilityPoints.length > 0
            ? <EChartsChart option={dailyVolatilityChartOption} style={{ height: 150, marginTop: 10, width: "100%" }} notMerge lazyUpdate />
            : <div className="analytics-volatility-unavailable">Daily P&amp;L movement history will appear here as valid closing observations are recorded.</div>}
        </div>
        <div
          className="stat-card stat-card-tall analytics-clickable-chart-card"
          role="button"
          tabIndex={0}
          aria-label="Open Volume of trades graph"
          title="Sized trades use entry plus exit price times quantity. Unsized trades use twice the day's combined gross profit and loss."
          onClick={() => setExpandedDetailCard("volume")}
          onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setExpandedDetailCard("volume"); } }}
        >
          <div className="stat-card-top">
            <div className="stat-icon"><BarChart3 size={19} /></div>
            <span>Volume of trades <Maximize2 size={12} className="analytics-card-expand-icon" aria-hidden="true" /></span>
          </div>
          <div className="stat-value">{formatMoney(tradeVolumeSummary.total, user.currency ?? "INR")}</div>
          <div className="stat-trend">Lifetime transaction volume by active day</div>
          {dailyTradeVolumeRows.length
            ? <EChartsChart option={dailyTradeVolumeOption} style={{ height: 220, minHeight: 220, flex: "1 1 220px", marginTop: 8, width: "100%" }} notMerge lazyUpdate />
            : <div className="analytics-volatility-unavailable">No dated transactions to calculate volume yet.</div>}
        </div>
        <div
          className="stat-card stat-card-tall analytics-clickable-chart-card"
          role="button"
          tabIndex={0}
          aria-label="Open Transaction costs graph"
          onClick={() => setExpandedDetailCard("costs")}
          onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setExpandedDetailCard("costs"); } }}
        >
          <div className="stat-card-top">
            <div className="stat-icon"><DollarSign size={19} /></div>
            <span>Transaction costs <Maximize2 size={12} className="analytics-card-expand-icon" aria-hidden="true" /></span>
          </div>
          <div className="stat-value">{formatMoney(transactionCosts, user.currency ?? "INR")}</div>
          <div className="stat-trend">Recorded costs by active day · selected filters</div>
          {dailyTransactionCostRows.length
            ? <EChartsChart option={dailyTransactionCostOption} style={{ height: 220, minHeight: 220, flex: "1 1 220px", marginTop: 8, width: "100%" }} notMerge lazyUpdate />
            : <div className="analytics-volatility-unavailable">No recorded costs in this filter range.</div>}
        </div>
      </div>

      <div className="charts-two-column">
        <div
          className="analytics-clickable-chart-card analytics-clickable-panel"
          role="button"
          tabIndex={0}
          aria-label="Open Monthly movement trend and bar charts"
          onClick={() => setExpandedDetailCard("monthly")}
          onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setExpandedDetailCard("monthly"); } }}
        >
          <ChartPanel
            title="Monthly movement"
            subtitle="Profit and loss by month · Click for trend & bar charts"
            action={<span className="analytics-panel-expand-pill"><Maximize2 size={12} /> Expand</span>}
          >
            {monthlyData.length > 0 ? (
              <HighchartsChart
                highcharts={Highcharts}
                options={activityOptions}
              />
            ) : (
              <div className="empty-mini-state">
                Add a few transactions to see monthly movement here.
              </div>
            )}
          </ChartPanel>
        </div>

        <div
          className="analytics-clickable-chart-card analytics-clickable-panel"
          role="button"
          tabIndex={0}
          aria-label="Open Financial health trend and bar charts"
          onClick={() => setExpandedDetailCard("health")}
          onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setExpandedDetailCard("health"); } }}
        >
          <ChartPanel
            className="analytics-financial-health"
            title="Financial health"
            subtitle="How consistently your net result finishes positive across active days · Click for charts"
            action={<span className="analytics-panel-expand-pill"><Maximize2 size={12} /> Expand</span>}
          >
          <div className="financial-health-main">
            <div className="financial-health-gauge">
              <EChartsChart option={healthOption} style={{ height: 250, width: "100%" }} notMerge lazyUpdate />
              <span className="financial-health-status">
                {dailyFinancialRows.length ? `${profitableDays.length} positive days out of ${dailyFinancialRows.length} active days` : "No dated trades in this selection"}
              </span>
            </div>
            <div className="financial-health-metrics">
              <article>
                <span>Average positive day</span>
                <strong className="positive">{averageGreenDay == null ? "—" : formatMoney(averageGreenDay, user.currency)}</strong>
                <small>{profitableDays.length} days with net profit</small>
              </article>
              <article>
                <span>Average negative day</span>
                <strong className="negative">{averageRedDay == null ? "—" : formatMoney(averageRedDay, user.currency)}</strong>
                <small>{losingDays.length} days with net loss</small>
              </article>
              <article title={bestPnlDay ? `Best net day: ${dailyPnlVolatilityDate(bestPnlDay.date)}` : "No dated trades"}>
                <span>Best day</span>
                <strong className={bestPnlDay && bestPnlDay.net >= 0 ? "positive" : "negative"}>{bestPnlDay ? formatMoney(bestPnlDay.net, user.currency) : "—"}</strong>
                <small>{bestPnlDay ? dailyPnlVolatilityDate(bestPnlDay.date) : "No dated results"}</small>
              </article>
              <article title={worstPnlDay ? `Worst net day: ${dailyPnlVolatilityDate(worstPnlDay.date)}` : "No dated trades"}>
                <span>Worst day</span>
                <strong className="negative">{worstPnlDay ? formatMoney(worstPnlDay.net, user.currency) : "—"}</strong>
                <small>{worstPnlDay ? dailyPnlVolatilityDate(worstPnlDay.date) : "No dated results"}</small>
              </article>
            </div>
          </div>
          <div className="financial-health-footer">
            <span><i className="profit-dot" />Positive days <b>{profitableDays.length}</b></span>
            <span><i className="loss-dot" />Negative days <b>{losingDays.length}</b></span>
            <span>Flat days <b>{flatDays.length}</b></span>
            <span>Daily total uses net results after recorded costs</span>
          </div>
          </ChartPanel>
        </div>
        <section className={`analytics-weekday-outlook ${weekdayOutlook.status}`} aria-label={weekdayOutlookIsToday ? "Today's weekday outlook" : "Next trading day reminder"}>
          <div className="analytics-weekday-outlook-icon"><BellRing size={19} /></div>
          <div className="analytics-weekday-outlook-copy"><span className="eyebrow">{weekdayOutlookIsToday ? "TODAY'S OUTLOOK" : "NEXT TRADING DAY"} · {weekdayOutlook.dayName.toUpperCase()}</span><h2>{weekdayOutlook.status === "strong" ? `${weekdayOutlook.dayName} has been a stronger day in your history` : weekdayOutlook.status === "caution" ? `A discipline reminder for ${weekdayOutlook.dayName}` : `Your ${weekdayOutlook.dayName} outlook`}</h2><p>{weekdayOutlook.message}</p></div>
          <button type="button" onClick={onOpenNotifications}><span>Notification center</span><ArrowRight size={16} /></button>
        </section>
      </div>

      <div className="charts-two-column">
        <ChartPanel
          title="Expense distribution"
          subtitle="Recorded expenses grouped by category"
        >
          <EChartsChart
            option={distributionOption}
            style={{ height: 340, width: "100%" }}
            notMerge
            lazyUpdate
          />
        </ChartPanel>

      </div>

      <div className="analytics-section-grid analytics-weekday-grid">
        <ChartPanel title="Drawdown history" subtitle="Daily decline from the previous high-water mark; hover for peak, cumulative P&amp;L, and equity-based drawdown percentage.">
          {drawdownRows.length ? <>
            <div className="drawdown-summary-grid">
              <article><span>Worst peak-to-trough</span><strong>{formatMoney(drawdownSummary.amount, user.currency)}</strong><small>{drawdownSummary.troughDate ? `Trough · ${dailyPnlVolatilityDate(drawdownSummary.troughDate)}` : "No decline recorded"}</small></article>
              <article><span>Worst decline vs peak equity</span><strong>{drawdownSummary.percent == null ? "—" : `${drawdownSummary.percent.toFixed(2)}%`}</strong><small>{drawdownSummary.percentTroughDate ? `Trough · ${dailyPnlVolatilityDate(drawdownSummary.percentTroughDate)}` : "Uses starting balance plus cumulative net P&amp;L"}</small></article>
              <article><span>Current drawdown</span><strong>{formatMoney(drawdownSummary.currentAmount, user.currency)}</strong><small>{drawdownSummary.currentUnderwaterDays ? `${drawdownSummary.currentUnderwaterDays} active days below the high-water mark` : "At the latest high-water mark"}</small></article>
              <article><span>Longest underwater stretch</span><strong>{drawdownSummary.longestUnderwaterDays} active days</strong><small>Consecutive dated sessions before a new high</small></article>
            </div>
            <EChartsChart option={drawdownOption} style={{ height: 300, marginTop: 12, width: "100%" }} notMerge lazyUpdate />
          </> : <div className="empty-mini-state">Record dated trades to see drawdown from peak equity.</div>}
        </ChartPanel>
      </div>

      <section className="analytics-extremes-panel">
        <div className="analytics-section-heading"><div><span className="eyebrow">TRADE EXTREMES</span><h2>Best and worst trades</h2><p>Ranked by recorded net result for the selected date range and filters.</p></div><span>{transactionCount} trades analyzed</span></div>
        <div className="analytics-best-worst-grid">
          {[{ title: "Top 5 performers", rows: bestFiveTrades, tone: "best", icon: <TrendingUp size={16} /> }, { title: "Bottom 5 performers", rows: worstFiveTrades, tone: "worst", icon: <TrendingDown size={16} /> }].map(({ title, rows, tone, icon }) => <section className={`analytics-extreme-list ${tone}`} key={title} aria-label={title}>
            <header><span className="analytics-extreme-icon">{icon}</span><div><h3>{title}</h3><p>{tone === "best" ? "Highest net results" : "Lowest net results"}</p></div></header>
            {rows.length ? <ol>{rows.map((tx, index) => <li key={tx.id}>
              <span className="analytics-extreme-rank">{String(index + 1).padStart(2, "0")}</span>
              <span className="analytics-extreme-copy"><strong title={tx.note || tx.category || "Trade record"}>{tx.note || tx.category || "Trade record"}</strong><small><span>{parseLocalDate(tx.date)?.toLocaleDateString("en-IN") ?? "Date unavailable"}</span><i /><span>{tx.category || "Uncategorized"}</span></small></span>
              <b className={tx.type}>{formatMoney(tx.type === "profit" ? tx.amount : -tx.amount, user.currency)}</b>
            </li>)}</ol> : <p className="analytics-extreme-empty">No matching trades in this period.</p>}
          </section>)}
        </div>
      </section>

      <section className="appreciation-section">
        <div className="appreciation-heading"><div><span className="eyebrow">PORTFOLIO PERFORMANCE</span><h2>Investment appreciation</h2><p>Realized and unrealized returns from your recorded holdings.</p></div><span className="appreciation-asof">Current values from portfolio records</span></div>
        <div className="appreciation-kpis">
          <article><span>Total appreciation</span><strong className={investmentAnalysis.totalAppreciation >= 0 ? "positive" : "negative"}>{formatMoney(investmentAnalysis.totalAppreciation, user.currency)}</strong><small>{investmentAnalysis.returnPct.toFixed(2)}% return on recorded capital</small></article>
          <article><span>Open market value</span><strong>{formatMoney(investmentAnalysis.marketValue, user.currency)}</strong><small>Invested: {formatMoney(investmentAnalysis.openCapital, user.currency)}</small></article>
          <article><span>Open return on cost</span><strong className={investmentAnalysis.openReturnPct >= 0 ? "positive" : "negative"}>{investmentAnalysis.openReturnPct.toFixed(2)}%</strong><small>Unrealized result ÷ cost of open holdings</small></article>
          <article><span>Unrealized appreciation</span><strong className={investmentAnalysis.unrealized >= 0 ? "positive" : "negative"}>{formatMoney(investmentAnalysis.unrealized, user.currency)}</strong><small>{investmentAnalysis.open.length} open holdings</small></article>
          <article><span>Realized appreciation</span><strong className={investmentAnalysis.realized >= 0 ? "positive" : "negative"}>{formatMoney(investmentAnalysis.realized, user.currency)}</strong><small>{investmentAnalysis.holdings.length - investmentAnalysis.open.length} closed holdings</small></article>
          <article title="Largest open holding's share of the combined current market value of open holdings."><span>Largest position share</span><strong>{investmentAnalysis.largestHolding ? `${investmentAnalysis.largestHoldingSharePct.toFixed(1)}%` : "—"}</strong><small>{investmentAnalysis.largestHolding?.name ?? "No open holdings"} of open market value</small></article>
        </div>
        <div className="appreciation-chart-grid">
          <ChartPanel title="Open holding performance" subtitle="Unrealized P&amp;L ranked from strongest to weakest; zero marks break-even">
            {investmentAnalysis.open.length ? <EChartsChart option={holdingsAppreciationOption} style={{ height: 330, width: "100%" }} notMerge lazyUpdate /> : <div className="empty-mini-state">Add open investments with current values to see holding appreciation.</div>}
          </ChartPanel>
          <ChartPanel title="Portfolio allocation" subtitle="Current value, cost basis, and return by asset type; hover for details">
            {investmentAnalysis.byType.length ? <EChartsChart option={allocationOption} style={{ height: 330, width: "100%" }} notMerge lazyUpdate /> : <div className="empty-mini-state">No open portfolio values to allocate.</div>}
          </ChartPanel>
        </div>
        <div className="appreciation-performers">
          <span>Top return <b>{investmentAnalysis.best ? `${investmentAnalysis.best.name} · ${investmentAnalysis.best.returnPct.toFixed(2)}%` : "—"}</b></span>
          <span>Lowest return <b>{investmentAnalysis.worst ? `${investmentAnalysis.worst.name} · ${investmentAnalysis.worst.returnPct.toFixed(2)}%` : "—"}</b></span>
          <span>Open positions in profit <b>{investmentAnalysis.profitableOpenCount} of {investmentAnalysis.open.length}</b></span>
          <span>Total capital recorded <b>{formatMoney(investmentAnalysis.investedCapital, user.currency)}</b></span>
        </div>
        <p className="appreciation-footnote">Returns use entry amount and the latest current value for open holdings or exit value for closed holdings. Historical price snapshots are not stored, so this section reports current appreciation rather than a fabricated historical time series.</p>
      </section>

      <div className="analytics-section-grid analytics-weekday-grid">
        <ChartPanel title="Weekday performance" subtitle={`Monday–Friday totals · Saturday trades count toward Friday, Sunday trades count toward Monday · ${activeWeekdays.length} of 5 workdays active`}>
          <div className="analytics-weekday-highlights">
            <div><span>Best net weekday</span><strong>{bestWeekday ? bestWeekday.name : "—"}</strong><small>{bestWeekday ? `${formatMoney(bestWeekday.net, user.currency)} total net P&L` : "No trades in this range"}</small></div>
            <div><span>Most traded weekday</span><strong>{busiestWeekday ? busiestWeekday.name : "—"}</strong><small>{busiestWeekday ? `${busiestWeekday.count} trades across ${busiestWeekday.activeSessions} active dates` : "No trades in this range"}</small></div>
            <div><span>Best average session</span><strong>{bestAverageWeekday ? bestAverageWeekday.name : "—"}</strong><small>{bestAverageWeekday ? `${formatMoney(bestAverageWeekday.averageDailyNet, user.currency)} average net per active date` : "No trades in this range"}</small></div>
            <div><span>Best typical session</span><strong>{bestMedianWeekday ? bestMedianWeekday.name : "—"}</strong><small>{bestMedianWeekday ? `${formatMoney(bestMedianWeekday.medianDailyNet, user.currency)} median net per active date` : "No trades in this range"}</small></div>
          </div>
          <div className="analytics-weekday-chart-controls" role="group" aria-label="Weekday chart metric"><span>View</span><button type="button" className={weekdayChartMode === "pnl" ? "active" : ""} onClick={() => setWeekdayChartMode("pnl")}>Profit &amp; loss</button><button type="button" className={weekdayChartMode === "volume" ? "active" : ""} onClick={() => setWeekdayChartMode("volume")}>Trade volume</button><small>Based on {filteredTransactions.length} matching saved trades</small></div>
          <EChartsChart option={weekdayOption} onEvents={weekdayChartEvents} style={{ height: 420, width: "100%", cursor: "pointer" }} notMerge lazyUpdate />
          <div className="analytics-weekday-summary">{weekdayRows.map((row) => {
            const isBest = row.count > 0 && row.net === bestWeekdayNet;
            const isWorst = row.count > 0 && row.net === worstWeekdayNet;
            return <article className={`${row.count === 0 ? "empty" : row.net >= 0 ? "positive" : "negative"} clickable`} key={row.name} role="button" tabIndex={0} aria-label={`Show ${row.count} ${row.name} trades`} onClick={() => openWeekdayTrades(row.name)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openWeekdayTrades(row.name); } }}>
              <header><b>{row.name}</b>{isBest && <span className="best">Top net</span>}{isWorst && !isBest && <span className="worst">Lowest</span>}{row.count === 0 && <span className="quiet">No trades</span>}</header>
              <small className="analytics-weekday-metric-label">Total net P&amp;L</small>
              <strong>{formatMoney(row.net, user.currency)}</strong>
              <div className="analytics-weekday-win-summary"><span>Win rate</span><b>{row.count ? `${Math.round(row.winningTrades / row.count * 100)}%` : "—"}</b></div>
              <div className="analytics-weekday-win-summary"><span>Avg trades / active date</span><b>{row.activeSessions ? (row.count / row.activeSessions).toFixed(1) : "—"}</b></div>
              <div className="analytics-weekday-win-summary"><span>Avg net / active date</span><b>{row.activeSessions ? formatMoney(row.averageDailyNet, user.currency) : "—"}</b></div>
              <div className="analytics-weekday-win-summary"><span>Median net / active date</span><b>{row.activeSessions ? formatMoney(row.medianDailyNet, user.currency) : "—"}</b></div>
              <div className="analytics-weekday-winbar" role="img" aria-label={row.count ? `${row.winningTrades} wins and ${row.losingTrades} losses` : "No trades"}><i style={{ width: `${row.count ? row.winningTrades / row.count * 100 : 0}%` }} /></div>
              <small>{row.count ? `${row.activeSessions} active dates · ${row.count} trades · ${row.winningTrades} wins · ${row.losingTrades} losses` : "No activity in this range"}</small>
            </article>;
          })}</div>
        </ChartPanel>
      </div>
      {expandedDetailCard && <div className="analytics-weekday-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setExpandedDetailCard(null); }}>
        <section className="analytics-weekday-dialog analytics-investment-dialog" role="dialog" aria-modal="true" aria-labelledby="analytics-detail-dialog-title">
          <header>
            <div>
              <span className="eyebrow">
                {expandedDetailCard === "rhythm"
                  ? "WIN-LOSS RHYTHM"
                  : expandedDetailCard === "volatility"
                    ? "DAILY P&L VOLATILITY"
                    : expandedDetailCard === "volume"
                      ? "VOLUME OF TRADES"
                      : expandedDetailCard === "costs"
                        ? "TRANSACTION COSTS"
                        : expandedDetailCard === "monthly"
                          ? "MONTHLY MOVEMENT"
                          : "FINANCIAL HEALTH"}
              </span>
              <h2 id="analytics-detail-dialog-title">
                {expandedDetailCard === "rhythm"
                  ? "Daily win and loss counts"
                  : expandedDetailCard === "volatility"
                    ? "Daily P&L volatility history"
                    : expandedDetailCard === "volume"
                      ? "Daily trade volume"
                      : expandedDetailCard === "costs"
                        ? "Daily transaction costs"
                        : expandedDetailCard === "monthly"
                          ? "Monthly profit & loss movement"
                          : "Financial health & daily consistency"}
              </h2>
              <p>
                {expandedDetailCard === "rhythm"
                  ? `Latest ${dailyOutcomeRows.length} active days · streak averages and daily outcome distribution`
                  : expandedDetailCard === "volatility"
                    ? `${dailyPnlVolatilityPoints.length} daily readings · based on saved daily P&L closes`
                    : expandedDetailCard === "volume"
                      ? `${dailyTradeVolumeRows.length} active days · lifetime transaction volume`
                      : expandedDetailCard === "costs"
                        ? `${dailyTransactionCostRows.length} active days · recorded costs in selected filters`
                        : expandedDetailCard === "monthly"
                          ? `${monthlyData.length} calendar months · monthly net trend and profit/loss comparison`
                          : `${dailyFinancialRows.length} active days · ${profitableDays.length} positive vs ${losingDays.length} negative days`}
              </p>
            </div>
            <button type="button" aria-label="Close expanded chart dialog" onClick={() => setExpandedDetailCard(null)}>×</button>
          </header>
          <div className="analytics-investment-dialog-body">
            <div className="analytics-detail-view-toggle" role="group" aria-label="Chart display mode">
              <button type="button" className={detailChartView === "both" ? "active" : ""} onClick={() => setDetailChartView("both")}>Both (Trend &amp; Bar)</button>
              <button type="button" className={detailChartView === "trend" ? "active" : ""} onClick={() => setDetailChartView("trend")}>Trend chart</button>
              <button type="button" className={detailChartView === "bar" ? "active" : ""} onClick={() => setDetailChartView("bar")}>Bar chart</button>
            </div>
            {expandedDetailCard === "rhythm" && <>
              <div className="analytics-investment-mini-grid">
                <div><span>Avg profits before loss</span><strong>{streakSummary.profitBeforeLoss == null ? "—" : streakSummary.profitBeforeLoss.toFixed(1)}</strong></div>
                <div><span>Avg losses before profit</span><strong>{streakSummary.lossBeforeProfit == null ? "—" : streakSummary.lossBeforeProfit.toFixed(1)}</strong></div>
                <div><span>Active days shown</span><strong>{dailyOutcomeRows.length}</strong></div>
                <div><span>Total wins / losses</span><strong>{dailyOutcomeRows.reduce((s, r) => s + r.wins, 0)} / {dailyOutcomeRows.reduce((s, r) => s + r.losses, 0)}</strong></div>
              </div>
              {detailChartView !== "bar" && (
                <div className="analytics-investment-chart-card">
                  <h3>Rolling win-rate trend (%)</h3>
                  <p>Cumulative win percentage across latest active days</p>
                  {dailyOutcomeRows.length ? (() => {
                    let cumWins = 0;
                    let cumTotal = 0;
                    const labels = dailyOutcomeRows.map((r) => r.date.slice(5));
                    const winRates = dailyOutcomeRows.map((r) => {
                      cumWins += r.wins;
                      cumTotal += r.wins + r.losses;
                      return cumTotal ? Number(((cumWins / cumTotal) * 100).toFixed(1)) : 0;
                    });
                    return <EChartsChart option={{
                      backgroundColor: "transparent",
                      grid: { left: 12, right: 16, top: 20, bottom: 24, containLabel: true },
                      tooltip: { trigger: "axis", confine: true, backgroundColor: "#0b0c0e", borderColor: "rgba(34, 211, 238, 0.28)", textStyle: { color: "#e6edf7", fontSize: 11 }, valueFormatter: (v: unknown) => `${v}%` },
                      dataZoom: [{ type: "inside" }],
                      xAxis: { type: "category", boundaryGap: false, data: labels, axisLabel: { color: "#8795a9", fontSize: 10 }, axisLine: { lineStyle: { color: "rgba(148,163,184,0.2)" } }, axisTick: { show: false } },
                      yAxis: { type: "value", min: 0, max: 100, axisLabel: { color: "#8795a9", fontSize: 10, formatter: "{value}%" }, splitLine: { lineStyle: { color: CHART_GRID_LINE_COLOR } } },
                      series: [{ name: "Win rate", type: "line", smooth: true, symbolSize: 5, data: winRates, lineStyle: { color: "#00e5a0", width: 2.5 }, itemStyle: { color: "#00e5a0" }, areaStyle: { color: "rgba(0, 229, 160, 0.14)" } }],
                    }} style={{ height: detailChartView === "both" ? 240 : 340, width: "100%" }} notMerge lazyUpdate />;
                  })() : <p className="analytics-weekday-dialog-empty">Record trades to see the win-rate trend.</p>}
                </div>
              )}
              {detailChartView !== "trend" && (
                <div className="analytics-investment-chart-card">
                  <h3>Daily wins &amp; losses (bar chart)</h3>
                  <p>Stacked count of winning and losing trades per active day</p>
                  {dailyOutcomeRows.length
                    ? <EChartsChart option={{ ...dailyOutcomeOption, dataZoom: [{ type: "inside" }] }} style={{ height: detailChartView === "both" ? 250 : 350, width: "100%" }} notMerge lazyUpdate />
                    : <p className="analytics-weekday-dialog-empty">Record trades to see the daily win-loss chart.</p>}
                </div>
              )}
            </>}
            {expandedDetailCard === "volatility" && <>
              <div className="analytics-investment-mini-grid">
                <div><span>Latest volatility</span><strong className={currentDailyPnlVolatility?.direction === "up" ? "positive" : currentDailyPnlVolatility?.direction === "down" ? "negative" : ""}>{currentDailyPnlVolatility ? `${currentDailyPnlVolatility.percent.toFixed(2)}%` : "—"}</strong></div>
                <div><span>Previous P&amp;L close</span><strong>{currentDailyPnlVolatility ? formatPreciseMoney(currentDailyPnlVolatility.previousClose, user.currency ?? "INR") : "—"}</strong></div>
                <div><span>Current P&amp;L close</span><strong>{currentDailyPnlVolatility ? formatPreciseMoney(currentDailyPnlVolatility.currentClose, user.currency ?? "INR") : "—"}</strong></div>
                <div><span>Absolute movement</span><strong>{currentDailyPnlVolatility ? formatPreciseMoney(currentDailyPnlVolatility.absoluteMovement, user.currency ?? "INR") : "—"}</strong></div>
              </div>
              {detailChartView !== "bar" && (
                <div className="analytics-investment-chart-card">
                  <h3>Daily P&amp;L close trend</h3>
                  <p>Recorded daily net P&amp;L close curve across observations</p>
                  {dailyPnlVolatilityPoints.length > 0 ? (
                    <EChartsChart option={{
                      backgroundColor: "transparent",
                      grid: { left: 12, right: 16, top: 20, bottom: 24, containLabel: true },
                      tooltip: { trigger: "axis", confine: true, backgroundColor: "#0b0c0e", borderColor: "rgba(34, 211, 238, 0.28)", textStyle: { color: "#e6edf7", fontSize: 11 }, valueFormatter: (v: unknown) => formatMoney(Number(v) || 0, user.currency ?? "INR") },
                      dataZoom: [{ type: "inside" }],
                      xAxis: { type: "category", boundaryGap: false, data: dailyPnlVolatilityPoints.map((p) => p.date.slice(5)), axisLabel: { color: "#8795a9", fontSize: 10 }, axisLine: { lineStyle: { color: "rgba(148,163,184,0.2)" } }, axisTick: { show: false } },
                      yAxis: { type: "value", axisLabel: { color: "#8795a9", fontSize: 10, formatter: (v: number) => formatChartMoney(v, user.currency ?? "INR") }, splitLine: { lineStyle: { color: CHART_GRID_LINE_COLOR } } },
                      series: [{ name: "Daily P&L close", type: "line", smooth: true, symbolSize: 5, data: dailyPnlVolatilityPoints.map((p) => Number(p.currentClose.toFixed(2))), lineStyle: { color: "#22d3ee", width: 2.5 }, itemStyle: { color: "#22d3ee" }, areaStyle: { color: "rgba(34, 211, 238, 0.14)" } }],
                    }} style={{ height: detailChartView === "both" ? 240 : 340, width: "100%" }} notMerge lazyUpdate />
                  ) : <p className="analytics-weekday-dialog-empty">Daily P&amp;L close trend will appear as observations are recorded.</p>}
                </div>
              )}
              {detailChartView !== "trend" && (
                <div className="analytics-investment-chart-card">
                  <h3>Daily P&amp;L volatility % (bar chart)</h3>
                  <p>Percentage movement relative to previous recorded close</p>
                  {dailyPnlVolatilityPoints.length > 0
                    ? <EChartsChart option={{ ...dailyVolatilityChartOption, dataZoom: [{ type: "inside" }] }} style={{ height: detailChartView === "both" ? 250 : 350, width: "100%" }} notMerge lazyUpdate />
                    : <p className="analytics-weekday-dialog-empty">Daily P&amp;L movement history will appear here as valid closing observations are recorded.</p>}
                </div>
              )}
            </>}
            {expandedDetailCard === "volume" && <>
              <div className="analytics-investment-mini-grid">
                <div><span>Lifetime volume</span><strong>{formatMoney(tradeVolumeSummary.total, user.currency ?? "INR")}</strong></div>
                <div><span>Active days</span><strong>{dailyTradeVolumeRows.length}</strong></div>
                <div><span>Average daily volume</span><strong>{dailyTradeVolumeRows.length ? formatMoney(tradeVolumeSummary.total / dailyTradeVolumeRows.length, user.currency ?? "INR") : "—"}</strong></div>
                <div><span>Peak daily volume</span><strong>{dailyTradeVolumeRows.length ? formatMoney(Math.max(...dailyTradeVolumeRows.map((r) => r.total)), user.currency ?? "INR") : "—"}</strong></div>
              </div>
              {detailChartView !== "bar" && (
                <div className="analytics-investment-chart-card">
                  <h3>Cumulative trade volume trend</h3>
                  <p>Running total transaction volume across active trading days</p>
                  {dailyTradeVolumeRows.length ? (() => {
                    let running = 0;
                    const cumulative = dailyTradeVolumeRows.map((r) => {
                      running += r.total;
                      return Number(running.toFixed(2));
                    });
                    return <EChartsChart option={{
                      backgroundColor: "transparent",
                      grid: { left: 12, right: 16, top: 20, bottom: 24, containLabel: true },
                      tooltip: { trigger: "axis", confine: true, backgroundColor: "#0b0c0e", borderColor: "rgba(34, 211, 238, 0.28)", textStyle: { color: "#e6edf7", fontSize: 11 }, valueFormatter: (v: unknown) => formatMoney(Number(v) || 0, user.currency ?? "INR") },
                      dataZoom: [{ type: "inside" }],
                      xAxis: { type: "category", boundaryGap: false, data: dailyTradeVolumeRows.map((r) => r.date.slice(5)), axisLabel: { color: "#8795a9", fontSize: 10 }, axisLine: { lineStyle: { color: "rgba(148,163,184,0.2)" } }, axisTick: { show: false } },
                      yAxis: { type: "value", axisLabel: { color: "#8795a9", fontSize: 10, formatter: (v: number) => formatChartMoney(v, user.currency ?? "INR") }, splitLine: { lineStyle: { color: CHART_GRID_LINE_COLOR } } },
                      series: [{ name: "Cumulative volume", type: "line", smooth: true, symbolSize: 5, data: cumulative, lineStyle: { color: "#4f8cff", width: 2.5 }, itemStyle: { color: "#4f8cff" }, areaStyle: { color: "rgba(96, 165, 250, 0.14)" } }],
                    }} style={{ height: detailChartView === "both" ? 240 : 340, width: "100%" }} notMerge lazyUpdate />;
                  })() : <p className="analytics-weekday-dialog-empty">No dated transactions to calculate volume trend yet.</p>}
                </div>
              )}
              {detailChartView !== "trend" && (
                <div className="analytics-investment-chart-card">
                  <h3>Daily trade volume (bar chart)</h3>
                  <p>Transaction volume per active day</p>
                  {dailyTradeVolumeRows.length
                    ? <EChartsChart option={{ ...dailyTradeVolumeOption, dataZoom: [{ type: "inside" }] }} style={{ height: detailChartView === "both" ? 250 : 350, width: "100%" }} notMerge lazyUpdate />
                    : <p className="analytics-weekday-dialog-empty">No dated transactions to calculate volume yet.</p>}
                </div>
              )}
            </>}
            {expandedDetailCard === "costs" && <>
              <div className="analytics-investment-mini-grid">
                <div><span>Total recorded costs</span><strong>{formatMoney(transactionCosts, user.currency ?? "INR")}</strong></div>
                <div><span>Active cost days</span><strong>{dailyTransactionCostRows.length}</strong></div>
                <div><span>Average daily cost</span><strong>{dailyTransactionCostRows.length ? formatMoney(transactionCosts / dailyTransactionCostRows.length, user.currency ?? "INR") : "—"}</strong></div>
                <div><span>Highest single day</span><strong>{dailyTransactionCostRows.length ? formatMoney(Math.max(...dailyTransactionCostRows.map((r) => r.total)), user.currency ?? "INR") : "—"}</strong></div>
              </div>
              {detailChartView !== "bar" && (
                <div className="analytics-investment-chart-card">
                  <h3>Cumulative transaction costs trend</h3>
                  <p>Running total of brokerage and charges over active days</p>
                  {dailyTransactionCostRows.length ? (() => {
                    let running = 0;
                    const cumulative = dailyTransactionCostRows.map((r) => {
                      running += r.total;
                      return Number(running.toFixed(2));
                    });
                    return <EChartsChart option={{
                      backgroundColor: "transparent",
                      grid: { left: 12, right: 16, top: 20, bottom: 24, containLabel: true },
                      tooltip: { trigger: "axis", confine: true, backgroundColor: "#0b0c0e", borderColor: "rgba(34, 211, 238, 0.28)", textStyle: { color: "#e6edf7", fontSize: 11 }, valueFormatter: (v: unknown) => formatMoney(Number(v) || 0, user.currency ?? "INR") },
                      dataZoom: [{ type: "inside" }],
                      xAxis: { type: "category", boundaryGap: false, data: dailyTransactionCostRows.map((r) => r.date.slice(5)), axisLabel: { color: "#8795a9", fontSize: 10 }, axisLine: { lineStyle: { color: "rgba(148,163,184,0.2)" } }, axisTick: { show: false } },
                      yAxis: { type: "value", axisLabel: { color: "#8795a9", fontSize: 10, formatter: (v: number) => formatChartMoney(v, user.currency ?? "INR") }, splitLine: { lineStyle: { color: CHART_GRID_LINE_COLOR } } },
                      series: [{ name: "Cumulative costs", type: "line", smooth: true, symbolSize: 5, data: cumulative, lineStyle: { color: "#f5a524", width: 2.5 }, itemStyle: { color: "#f5a524" }, areaStyle: { color: "rgba(245, 165, 36, 0.14)" } }],
                    }} style={{ height: detailChartView === "both" ? 240 : 340, width: "100%" }} notMerge lazyUpdate />;
                  })() : <p className="analytics-weekday-dialog-empty">No recorded costs to plot a trend.</p>}
                </div>
              )}
              {detailChartView !== "trend" && (
                <div className="analytics-investment-chart-card">
                  <h3>Daily transaction costs (bar chart)</h3>
                  <p>Recorded costs per active day</p>
                  {dailyTransactionCostRows.length
                    ? <EChartsChart option={{ ...dailyTransactionCostOption, dataZoom: [{ type: "inside" }] }} style={{ height: detailChartView === "both" ? 250 : 350, width: "100%" }} notMerge lazyUpdate />
                    : <p className="analytics-weekday-dialog-empty">No recorded costs in this filter range.</p>}
                </div>
              )}
            </>}
            {expandedDetailCard === "monthly" && (() => {
              const orderedMonths = [...monthlyData].reverse();
              const totalMonthProfit = orderedMonths.reduce((s, [, v]) => s + v.profit, 0);
              const totalMonthLoss = orderedMonths.reduce((s, [, v]) => s + v.loss, 0);
              const netMonthMovement = totalMonthProfit - totalMonthLoss;
              let cumNet = 0;
              const monthLabels = orderedMonths.map(([m]) => m);
              const monthlyNetSeries = orderedMonths.map(([, v]) => Number((v.profit - v.loss).toFixed(2)));
              const cumulativeNetSeries = monthlyNetSeries.map((n) => {
                cumNet += n;
                return Number(cumNet.toFixed(2));
              });
              return <>
                <div className="analytics-investment-mini-grid">
                  <div><span>Monthly profit</span><strong className="positive">{formatMoney(totalMonthProfit, user.currency ?? "INR")}</strong></div>
                  <div><span>Monthly loss</span><strong className="negative">{formatMoney(totalMonthLoss, user.currency ?? "INR")}</strong></div>
                  <div><span>Net movement</span><strong className={netMonthMovement >= 0 ? "positive" : "negative"}>{formatMoney(netMonthMovement, user.currency ?? "INR")}</strong></div>
                  <div><span>Months tracked</span><strong>{orderedMonths.length}</strong></div>
                </div>
                {detailChartView !== "bar" && (
                  <div className="analytics-investment-chart-card">
                    <h3>Monthly net &amp; cumulative trend</h3>
                    <p>Monthly net result alongside running cumulative P&amp;L curve</p>
                    {orderedMonths.length ? (
                      <EChartsChart option={{
                        backgroundColor: "transparent",
                        grid: { left: 12, right: 16, top: 32, bottom: 24, containLabel: true },
                        legend: { top: 0, textStyle: { color: "#aab5c7", fontSize: 11 } },
                        tooltip: { trigger: "axis", confine: true, backgroundColor: "#0b0c0e", borderColor: "rgba(34, 211, 238, 0.28)", textStyle: { color: "#e6edf7", fontSize: 11 }, valueFormatter: (v: unknown) => formatMoney(Number(v) || 0, user.currency ?? "INR") },
                        dataZoom: [{ type: "inside" }],
                        xAxis: { type: "category", boundaryGap: false, data: monthLabels, axisLabel: { color: "#8795a9", fontSize: 10 }, axisLine: { lineStyle: { color: "rgba(148,163,184,0.2)" } }, axisTick: { show: false } },
                        yAxis: { type: "value", axisLabel: { color: "#8795a9", fontSize: 10, formatter: (v: number) => formatChartMoney(v, user.currency ?? "INR") }, splitLine: { lineStyle: { color: CHART_GRID_LINE_COLOR } } },
                        series: [
                          { name: "Monthly net", type: "line", smooth: true, symbolSize: 5, data: monthlyNetSeries, lineStyle: { color: "#22d3ee", width: 2 }, itemStyle: { color: "#22d3ee" } },
                          { name: "Cumulative net", type: "line", smooth: true, symbolSize: 5, data: cumulativeNetSeries, lineStyle: { color: "#00e5a0", width: 2.5 }, itemStyle: { color: "#00e5a0" }, areaStyle: { color: "rgba(0, 229, 160, 0.12)" } },
                        ],
                      }} style={{ height: detailChartView === "both" ? 240 : 340, width: "100%" }} notMerge lazyUpdate />
                    ) : <p className="analytics-weekday-dialog-empty">Add transactions to see monthly movement trends.</p>}
                  </div>
                )}
                {detailChartView !== "trend" && (
                  <div className="analytics-investment-chart-card">
                    <h3>Monthly profit vs loss (bar chart)</h3>
                    <p>Side-by-side profit and loss comparison per month</p>
                    {orderedMonths.length ? (
                      <EChartsChart option={{
                        backgroundColor: "transparent",
                        grid: { left: 12, right: 16, top: 32, bottom: 24, containLabel: true },
                        legend: { top: 0, textStyle: { color: "#aab5c7", fontSize: 11 } },
                        tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, confine: true, backgroundColor: "#0b0c0e", borderColor: "rgba(34, 211, 238, 0.28)", textStyle: { color: "#e6edf7", fontSize: 11 }, valueFormatter: (v: unknown) => formatMoney(Number(v) || 0, user.currency ?? "INR") },
                        dataZoom: [{ type: "inside" }],
                        xAxis: { type: "category", data: monthLabels, axisLabel: { color: "#8795a9", fontSize: 10 }, axisLine: { lineStyle: { color: "rgba(148,163,184,0.2)" } }, axisTick: { show: false } },
                        yAxis: { type: "value", axisLabel: { color: "#8795a9", fontSize: 10, formatter: (v: number) => formatChartMoney(v, user.currency ?? "INR") }, splitLine: { lineStyle: { color: CHART_GRID_LINE_COLOR } } },
                        series: [
                          { name: "Profit", type: "bar", barMaxWidth: 22, data: orderedMonths.map(([, v]) => Number(v.profit.toFixed(2))), itemStyle: { color: "#00e5a0", borderRadius: [5, 5, 0, 0] } },
                          { name: "Loss", type: "bar", barMaxWidth: 22, data: orderedMonths.map(([, v]) => Number(v.loss.toFixed(2))), itemStyle: { color: "#ff4d6a", borderRadius: [5, 5, 0, 0] } },
                        ],
                      }} style={{ height: detailChartView === "both" ? 250 : 350, width: "100%" }} notMerge lazyUpdate />
                    ) : <p className="analytics-weekday-dialog-empty">Add transactions to see monthly bars.</p>}
                  </div>
                )}
              </>;
            })()}
            {expandedDetailCard === "health" && (() => {
              let posCount = 0;
              const sortedDays = [...dailyFinancialRows].sort((a, b) => a.date.localeCompare(b.date));
              const dayLabels = sortedDays.map((d) => d.date.slice(5));
              const consistencySeries = sortedDays.map((d, idx) => {
                if (d.net > 0) posCount += 1;
                return Number(((posCount / (idx + 1)) * 100).toFixed(1));
              });
              const winDayPct = sortedDays.length ? (profitableDays.length / sortedDays.length) * 100 : 0;
              return <>
                <div className="analytics-investment-mini-grid">
                  <div><span>Profitable days</span><strong className={winDayPct >= 50 ? "positive" : "negative"}>{sortedDays.length ? `${winDayPct.toFixed(1)}%` : "—"}</strong></div>
                  <div><span>Average positive day</span><strong className="positive">{averageGreenDay == null ? "—" : formatMoney(averageGreenDay, user.currency)}</strong></div>
                  <div><span>Average negative day</span><strong className="negative">{averageRedDay == null ? "—" : formatMoney(averageRedDay, user.currency)}</strong></div>
                  <div><span>Best / Worst day</span><strong>{bestPnlDay ? formatMoney(bestPnlDay.net, user.currency) : "—"} / {worstPnlDay ? formatMoney(worstPnlDay.net, user.currency) : "—"}</strong></div>
                </div>
                {detailChartView !== "bar" && (
                  <div className="analytics-investment-chart-card">
                    <h3>Positive-day consistency trend (%)</h3>
                    <p>Cumulative share of active days finishing net positive</p>
                    {sortedDays.length ? (
                      <EChartsChart option={{
                        backgroundColor: "transparent",
                        grid: { left: 12, right: 16, top: 20, bottom: 24, containLabel: true },
                        tooltip: { trigger: "axis", confine: true, backgroundColor: "#0b0c0e", borderColor: "rgba(34, 211, 238, 0.28)", textStyle: { color: "#e6edf7", fontSize: 11 }, valueFormatter: (v: unknown) => `${v}%` },
                        dataZoom: [{ type: "inside" }],
                        xAxis: { type: "category", boundaryGap: false, data: dayLabels, axisLabel: { color: "#8795a9", fontSize: 10 }, axisLine: { lineStyle: { color: "rgba(148,163,184,0.2)" } }, axisTick: { show: false } },
                        yAxis: { type: "value", min: 0, max: 100, axisLabel: { color: "#8795a9", fontSize: 10, formatter: "{value}%" }, splitLine: { lineStyle: { color: CHART_GRID_LINE_COLOR } } },
                        series: [{ name: "Consistency", type: "line", smooth: true, symbolSize: 5, data: consistencySeries, lineStyle: { color: "#00e5a0", width: 2.5 }, itemStyle: { color: "#00e5a0" }, areaStyle: { color: "rgba(0, 229, 160, 0.14)" } }],
                      }} style={{ height: detailChartView === "both" ? 240 : 340, width: "100%" }} notMerge lazyUpdate />
                    ) : <p className="analytics-weekday-dialog-empty">Record dated trades to see consistency trend.</p>}
                  </div>
                )}
                {detailChartView !== "trend" && (
                  <div className="analytics-investment-chart-card">
                    <h3>Daily net P&amp;L distribution (bar chart)</h3>
                    <p>Net profit or loss per active trading day</p>
                    {sortedDays.length ? (
                      <EChartsChart option={{
                        backgroundColor: "transparent",
                        grid: { left: 12, right: 16, top: 20, bottom: 24, containLabel: true },
                        tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, confine: true, backgroundColor: "#0b0c0e", borderColor: "rgba(34, 211, 238, 0.28)", textStyle: { color: "#e6edf7", fontSize: 11 }, valueFormatter: (v: unknown) => formatMoney(Number(v) || 0, user.currency ?? "INR") },
                        dataZoom: [{ type: "inside" }],
                        xAxis: { type: "category", data: dayLabels, axisLabel: { color: "#8795a9", fontSize: 10 }, axisLine: { lineStyle: { color: "rgba(148,163,184,0.2)" } }, axisTick: { show: false } },
                        yAxis: { type: "value", axisLabel: { color: "#8795a9", fontSize: 10, formatter: (v: number) => formatChartMoney(v, user.currency ?? "INR") }, splitLine: { lineStyle: { color: CHART_GRID_LINE_COLOR } } },
                        series: [{
                          name: "Daily net",
                          type: "bar",
                          barMaxWidth: 18,
                          data: sortedDays.map((d) => ({
                            value: Number(d.net.toFixed(2)),
                            itemStyle: { color: d.net >= 0 ? "#00e5a0" : "#ff4d6a", borderRadius: d.net >= 0 ? [4, 4, 0, 0] : [0, 0, 4, 4] },
                          })),
                        }],
                      }} style={{ height: detailChartView === "both" ? 250 : 350, width: "100%" }} notMerge lazyUpdate />
                    ) : <p className="analytics-weekday-dialog-empty">Record dated trades to see daily net bars.</p>}
                  </div>
                )}
              </>;
            })()}
          </div>
        </section>
      </div>}
      {showInvestmentTrend && <div className="analytics-weekday-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowInvestmentTrend(false); }}>
        <section className="analytics-weekday-dialog analytics-investment-dialog" role="dialog" aria-modal="true" aria-labelledby="analytics-investment-dialog-title">
          <header>
            <div>
              <span className="eyebrow">INVESTMENT ANALYTICS</span>
              <h2 id="analytics-investment-dialog-title">Investment trend &amp; breakdown</h2>
              <p>{investmentSummary.count} holdings · {investmentSummary.openCount} open · {investmentSummary.closedCount} closed</p>
            </div>
            <button type="button" aria-label="Close investment trend dialog" onClick={() => setShowInvestmentTrend(false)}>×</button>
          </header>
          {investmentSummary.count === 0 ? (
            <p className="analytics-weekday-dialog-empty">No investments added yet. Add holdings from the Investment page to see your trend graph.</p>
          ) : (
            <div className="analytics-investment-dialog-body">
              <div className="analytics-investment-mini-grid">
                <div><span>Total invested</span><strong>{formatMoney(investmentSummary.totalInvested, user.currency)}</strong></div>
                <div><span>Total value</span><strong>{formatMoney(investmentSummary.totalValue, user.currency)}</strong></div>
                <div><span>Total P&amp;L</span><strong className={investmentSummary.totalPnl >= 0 ? "positive" : "negative"}>{investmentSummary.totalPnl >= 0 ? "+" : ""}{formatMoney(investmentSummary.totalPnl, user.currency)}</strong></div>
                <div><span>Overall ROI</span><strong className={investmentSummary.roiPct >= 0 ? "positive" : "negative"}>{investmentSummary.roiPct >= 0 ? "+" : ""}{investmentSummary.roiPct.toFixed(1)}%</strong></div>
              </div>
              <div className="analytics-investment-chart-card">
                <h3>Cumulative investment trend</h3>
                <p>Invested capital vs portfolio value across recorded dates</p>
                <EChartsChart option={investmentTrendOption} style={{ height: 280, width: "100%" }} notMerge lazyUpdate />
              </div>
              <div className="analytics-investment-chart-card">
                <h3>Asset class breakdown</h3>
                <p>Total value and P&amp;L by investment type</p>
                <EChartsChart option={investmentBreakdownOption} style={{ height: Math.max(180, investmentSummary.byType.length * 42 + 40), width: "100%" }} notMerge lazyUpdate />
              </div>
            </div>
          )}
        </section>
      </div>}
      {selectedWeekday && <div className="analytics-weekday-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedWeekday(null); }}>
        <section className="analytics-weekday-dialog" role="dialog" aria-modal="true" aria-labelledby="analytics-weekday-dialog-title">
          <header>
            <div><span className="eyebrow">WEEKDAY TRADES</span><h2 id="analytics-weekday-dialog-title">{selectedWeekday} trades</h2><p>{selectedWeekdayTransactions.length} matching records · filtered by your current analytics selection</p></div>
            <button type="button" aria-label="Close trades dialog" onClick={() => setSelectedWeekday(null)}>×</button>
          </header>
          {(selectedWeekday === "Monday" || selectedWeekday === "Friday") && <p className="analytics-weekday-dialog-note">{selectedWeekday === "Monday" ? "Sunday trades are included here." : "Saturday trades are included here."}</p>}
          <div className="analytics-weekday-dialog-list">
            {visibleWeekdayTransactions.length ? visibleWeekdayTransactions.map((tx) => {
              const date = parseLocalDate(tx.date);
              const result = tx.type === "profit" ? tx.amount : -tx.amount;
              return <article key={tx.id}>
                <div><strong>{tx.note?.trim() || tx.category || "Trade record"}</strong><span>{date ? date.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "Date unavailable"} · {tx.category || "Uncategorized"}</span>{(tx.costAmount ?? 0) > 0 && <small>Recorded cost: {formatMoney(tx.costAmount ?? 0, user.currency)}</small>}</div>
                <b className={result >= 0 ? "profit" : "loss"}>{formatMoney(result, user.currency)}</b>
              </article>;
            }) : <p className="analytics-weekday-dialog-empty">No matching trades for this workday.</p>}
          </div>
          <nav className="analytics-weekday-pagination" aria-label="Weekday trades pagination">
            <span>Showing {selectedWeekdayTransactions.length ? (activeWeekdayTradesPage - 1) * weekdayTradesPageSize + 1 : 0}–{Math.min(activeWeekdayTradesPage * weekdayTradesPageSize, selectedWeekdayTransactions.length)} of {selectedWeekdayTransactions.length} trades</span>
            <div>
              <button type="button" onClick={() => setSelectedWeekdayPage(Math.max(1, activeWeekdayTradesPage - 1))} disabled={activeWeekdayTradesPage <= 1}>Previous</button>
              <span>Page {activeWeekdayTradesPage} of {weekdayTradesPageCount}</span>
              <button type="button" onClick={() => setSelectedWeekdayPage(Math.min(weekdayTradesPageCount, activeWeekdayTradesPage + 1))} disabled={activeWeekdayTradesPage >= weekdayTradesPageCount}>Next</button>
            </div>
          </nav>
        </section>
      </div>}
    </div>
  );
};

export default Analytics;

