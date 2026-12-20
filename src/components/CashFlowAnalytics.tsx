import { useCallback, useMemo, useState } from "react";
import ReactECharts from "echarts-for-react";
import { ArrowDownRight, ArrowUpRight, CalendarRange, Layers, Plus, Sparkles, Trophy } from "lucide-react";
import type { Expense, IncomeEntry } from "../types/finance";
import { formatCurrency } from "../utils/money";

type Mode = "income" | "expense";
type Range = "6m" | "12m" | "all";

type AnalyticsRecord = {
  id: string;
  name: string;
  category: string;
  date: string;
  amount: number;
};

type Props = {
  mode: Mode;
  incomes?: IncomeEntry[];
  expenses?: Expense[];
  currency: string;
  onAdd?: () => void;
};

const RANGE_OPTIONS: Array<{ value: Range; label: string }> = [
  { value: "6m", label: "6 months" },
  { value: "12m", label: "12 months" },
  { value: "all", label: "All time" },
];

const PALETTE = ["#4f8cff", "#22c55e", "#f59e0b", "#a78bfa", "#ef4444", "#14b8a6", "#f472b6", "#84cc16"];

// Keep a stable object so the chart library does not dispose and rebuild the
// chart on every parent render (which looks like the page loading twice).
const CHART_OPTS = { renderer: "svg" as const };

const monthKeyOf = (date: string) => /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 7) : "";
const monthLabelOf = (key: string) => new Date(`${key}-01T12:00:00`).toLocaleDateString("en-IN", { month: "short", year: "numeric" });
const monthShortOf = (key: string) => new Date(`${key}-01T12:00:00`).toLocaleDateString("en-IN", { month: "short" });
const monthKeyBack = (months: number) => {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth() - months, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
};

const compactMoney = (value: number, currency: string) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 }).format(value);

const percentChange = (current: number, previous: number) => {
  if (previous <= 0) return current > 0 ? null : 0;
  return (current - previous) / previous * 100;
};

export default function CashFlowAnalytics({ mode, incomes = [], expenses = [], currency, onAdd }: Props) {
  const [range, setRange] = useState<Range>("12m");
  const isIncome = mode === "income";
  const money = useCallback((value: number) => formatCurrency(value, currency), [currency]);

  const records = useMemo<AnalyticsRecord[]>(() => isIncome
    ? incomes.map((entry) => ({
        id: entry.id,
        name: entry.source,
        category: entry.category || "Uncategorized",
        date: entry.date.slice(0, 10),
        amount: entry.amount,
      }))
    : expenses.map((entry) => ({
        id: entry.id,
        name: entry.name,
        category: entry.categories?.[0] ?? entry.category ?? "Uncategorized",
        date: entry.date.slice(0, 10),
        amount: entry.amount,
      })), [expenses, incomes, isIncome]);

  const analytics = useMemo(() => {
    const dated = records.filter((record) => monthKeyOf(record.date) !== "" && Number.isFinite(record.amount));
    const monthTotals = new Map<string, number>();
    const categoryTotals = new Map<string, number>();
    dated.forEach((record) => {
      const key = monthKeyOf(record.date);
      monthTotals.set(key, (monthTotals.get(key) ?? 0) + record.amount);
      categoryTotals.set(record.category, (categoryTotals.get(record.category) ?? 0) + record.amount);
    });

    const currentKey = monthKeyBack(0);
    const lastKey = monthKeyBack(1);
    const earliestKey = [...monthTotals.keys()].sort()[0] ?? currentKey;

    // Always keep a continuous month axis so gaps stay visible.
    const startKey = range === "6m" ? monthKeyBack(5) : range === "12m" ? monthKeyBack(11) : earliestKey;
    const axisKeys: string[] = [];
    const cursor = new Date(`${startKey}-01T12:00:00`);
    const end = new Date(`${currentKey}-01T12:00:00`);
    while (cursor <= end) {
      axisKeys.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`);
      cursor.setMonth(cursor.getMonth() + 1);
    }

    const monthly = axisKeys.map((key) => ({ key, label: monthShortOf(key), full: monthLabelOf(key), amount: monthTotals.get(key) ?? 0 }));
    const activeMonths = [...monthTotals.values()].filter((amount) => amount > 0).length;
    const total = dated.reduce((sum, record) => sum + record.amount, 0);
    const thisMonth = monthTotals.get(currentKey) ?? 0;
    const lastMonth = monthTotals.get(lastKey) ?? 0;
    const change = percentChange(thisMonth, lastMonth);
    const bestMonth = [...monthTotals.entries()].sort((left, right) => right[1] - left[1])[0] ?? null;
    const categories = [...categoryTotals.entries()]
      .map(([name, amount]) => ({ name, amount, share: total > 0 ? amount / total * 100 : 0 }))
      .sort((left, right) => right.amount - left.amount);
    const topRecords = [...dated].sort((left, right) => right.amount - left.amount).slice(0, 5);
    const averageMonth = axisKeys.length ? monthly.reduce((sum, month) => sum + month.amount, 0) / axisKeys.length : 0;
    const averageRecord = dated.length ? total / dated.length : 0;

    return {
      monthly,
      total,
      thisMonth,
      lastMonth,
      change,
      bestMonth,
      categories,
      topRecords,
      averageMonth,
      averageRecord,
      activeMonths,
      recordCount: dated.length,
      topCategory: categories[0] ?? null,
    };
  }, [range, records]);

  const accent = isIncome ? "#22c55e" : "#ef4444";
  const title = isIncome ? "Income analytics" : "Spending analytics";
  const subtitle = isIncome
    ? "Monthly income, category mix and your strongest sources at a glance."
    : "Monthly spending, category mix and your largest expenses at a glance.";
  const totalLabel = isIncome ? "Total income" : "Total expenses";

  const trendOption = useMemo(() => ({
    animationDuration: 450,
    grid: { left: 10, right: 14, top: 28, bottom: 6, containLabel: true },
    tooltip: {
      trigger: "axis",
      backgroundColor: "#12151c",
      borderColor: "#2a2f3a",
      textStyle: { color: "#e8ecf4", fontSize: 12 },
      valueFormatter: (value: number) => money(Number(value ?? 0)),
    },
    xAxis: {
      type: "category",
      data: analytics.monthly.map((month) => month.label),
      axisLine: { lineStyle: { color: "#252b36" } },
      axisTick: { show: false },
      axisLabel: { color: "#7f8799", fontSize: 10, fontWeight: 600 },
    },
    yAxis: {
      type: "value",
      axisLabel: { color: "#7f8799", fontSize: 10, fontWeight: 600, formatter: (value: number) => compactMoney(value, currency) },
      splitLine: { lineStyle: { color: "#1d212a", type: "dashed" } },
    },
    series: [
      {
        name: isIncome ? "Income" : "Spending",
        type: "bar",
        barMaxWidth: 26,
        data: analytics.monthly.map((month) => month.amount),
        itemStyle: { color: accent, borderRadius: [6, 6, 0, 0] },
        emphasis: { itemStyle: { color: isIncome ? "#34d399" : "#f87171" } },
      },
      {
        name: "Monthly average",
        type: "line",
        smooth: true,
        symbol: "none",
        data: analytics.monthly.map(() => Number(analytics.averageMonth.toFixed(2))),
        lineStyle: { color: "#8b93a1", width: 1.6, type: "dashed" },
      },
    ],
  }), [accent, analytics.averageMonth, analytics.monthly, currency, isIncome, money]);

  const splitOption = useMemo(() => ({
    animationDuration: 450,
    color: PALETTE,
    tooltip: {
      trigger: "item",
      backgroundColor: "#12151c",
      borderColor: "#2a2f3a",
      textStyle: { color: "#e8ecf4", fontSize: 12 },
      valueFormatter: (value: number) => money(Number(value ?? 0)),
    },
    legend: { type: "scroll", bottom: 0, icon: "circle", itemWidth: 8, itemHeight: 8, textStyle: { color: "#8b93a1", fontSize: 10 } },
    series: [{
      type: "pie",
      radius: ["52%", "78%"],
      center: ["50%", "44%"],
      avoidLabelOverlap: true,
      itemStyle: { borderColor: "#0b0d12", borderWidth: 2 },
      label: { show: false },
      data: analytics.categories.slice(0, 8).map((category) => ({ name: category.name, value: Number(category.amount.toFixed(2)) })),
    }],
  }), [analytics.categories, money]);

  const changeLabel = analytics.change === null
    ? "First month with a value"
    : `${analytics.change >= 0 ? "+" : "−"}${Math.abs(analytics.change).toFixed(1)}% vs last month`;
  const changePositive = isIncome ? (analytics.change ?? 0) >= 0 : (analytics.change ?? 0) <= 0;

  if (!records.length) {
    return (
      <section className="cashflow-analytics" aria-label={title}>
        <header className="cashflow-analytics-header">
          <div><span className="eyebrow">ANALYTICS</span><h2>{title}</h2><p>{subtitle}</p></div>
        </header>
        <div className="cashflow-analytics-empty">
          <Sparkles size={18} />
          <div>
            <strong>No {isIncome ? "income" : "expense"} data yet</strong>
            <span>Add your first {isIncome ? "income" : "expense"} record to build charts and insights.</span>
          </div>
          {onAdd && <button type="button" className="cashflow-empty-add" onClick={onAdd}><Plus size={15} /> Add {isIncome ? "income" : "expense"}</button>}
        </div>
      </section>
    );
  }

  return (
    <section className="cashflow-analytics" aria-label={title}>
      <header className="cashflow-analytics-header">
        <div>
          <span className="eyebrow">ANALYTICS</span>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <div className="cashflow-analytics-range" role="group" aria-label="Analytics period">
          {RANGE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              className={range === option.value ? "active" : ""}
              aria-pressed={range === option.value}
              onClick={() => setRange(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </header>

      <div className="cashflow-insight-grid">
        <article>
          <div className="cashflow-insight-top"><CalendarRange size={15} /><span>This month</span></div>
          <strong>{money(analytics.thisMonth)}</strong>
          <small className={analytics.change === null ? "neutral" : changePositive ? "positive" : "negative"}>
            {analytics.change === null ? <Sparkles size={12} /> : ((analytics.change ?? 0) >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />)}
            {changeLabel}
          </small>
        </article>
        <article>
          <div className="cashflow-insight-top"><Layers size={15} /><span>Monthly average</span></div>
          <strong>{money(analytics.averageMonth)}</strong>
          <small className="neutral">{analytics.monthly.length} months shown · {analytics.activeMonths} with activity</small>
        </article>
        <article>
          <div className="cashflow-insight-top"><Trophy size={15} /><span>Best month</span></div>
          <strong>{analytics.bestMonth ? money(analytics.bestMonth[1]) : money(0)}</strong>
          <small className="neutral">{analytics.bestMonth ? monthLabelOf(analytics.bestMonth[0]) : "No records yet"}</small>
        </article>
        <article>
          <div className="cashflow-insight-top"><Sparkles size={15} /><span>Top category</span></div>
          <strong>{analytics.topCategory ? analytics.topCategory.name : "—"}</strong>
          <small className="neutral">{analytics.topCategory ? `${money(analytics.topCategory.amount)} · ${analytics.topCategory.share.toFixed(1)}% of total` : "No categories yet"}</small>
        </article>
      </div>

      <div className="cashflow-analytics-grid">
        <div className="cashflow-analytics-panel">
          <div className="cashflow-analytics-panel-head">
            <strong>Monthly {isIncome ? "income" : "spending"}</strong>
            <span>Bars show each month · dashed line is the average</span>
          </div>
          <ReactECharts key={`trend-${range}`} option={trendOption} style={{ height: 260, width: "100%" }} notMerge lazyUpdate opts={CHART_OPTS} />
        </div>
        <div className="cashflow-analytics-panel">
          <div className="cashflow-analytics-panel-head">
            <strong>By category</strong>
            <span>{analytics.categories.length} {analytics.categories.length === 1 ? "category" : "categories"}</span>
          </div>
          <ReactECharts option={splitOption} style={{ height: 260, width: "100%" }} notMerge lazyUpdate opts={CHART_OPTS} />
        </div>
      </div>

      <div className="cashflow-analytics-grid">
        <div className="cashflow-analytics-panel">
          <div className="cashflow-analytics-panel-head">
            <strong>Category breakdown</strong>
            <span>{totalLabel}: {money(analytics.total)}</span>
          </div>
          <div className="cashflow-category-bars">
            {analytics.categories.slice(0, 6).map((category, index) => (
              <div className="cashflow-category-row" key={category.name}>
                <div className="cashflow-category-copy">
                  <span><i style={{ background: PALETTE[index % PALETTE.length] }} />{category.name}</span>
                  <b>{money(category.amount)}<small>{category.share.toFixed(1)}%</small></b>
                </div>
                <div className="cashflow-category-track"><span style={{ width: `${Math.min(100, category.share)}%`, background: PALETTE[index % PALETTE.length] }} /></div>
              </div>
            ))}
          </div>
        </div>
        <div className="cashflow-analytics-panel">
          <div className="cashflow-analytics-panel-head">
            <strong>Largest {isIncome ? "sources" : "expenses"}</strong>
            <span>Average record: {money(analytics.averageRecord)}</span>
          </div>
          <ol className="cashflow-top-records">
            {analytics.topRecords.map((record) => (
              <li key={record.id}>
                <div>
                  <strong>{record.name}</strong>
                  <span>{record.category} · {new Date(`${record.date}T12:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</span>
                </div>
                <b className={isIncome ? "positive" : "negative"}>{money(record.amount)}</b>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
