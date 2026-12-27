import { useEffect, useMemo, useState } from "react";
import Highcharts from "highcharts";
import HighchartsReact from "highcharts-react-official";
import { ArrowDownLeft, BarChart3, CalendarClock, CircleDollarSign, ReceiptText, TrendingUp, Wallet, X } from "lucide-react";
import type { Expense, IncomeEntry, LendRecord, Transaction } from "../types/finance";
import { formatCurrency, roundMoney, sumMoney } from "../utils/money";
import { highchartsThemeOptions } from "../utils/chartTheme";
import { calculatePersonalFinanceBalance } from "../utils/balance";
import StatCard from "./StatCard";

Highcharts.setOptions(highchartsThemeOptions);
const Chart = (HighchartsReact as unknown as { default?: typeof HighchartsReact }).default ?? HighchartsReact;

type Metric = "personal-balance" | "income" | "expenses" | "month-income" | "month-expenses" | "net" | "forecast" | "six-expenses" | "six-income" | "balance";
type Range = "7d" | "month" | "last-month" | "3m" | "6m" | "1y" | "all";
type CashRecord = IncomeEntry | Expense | LendRecord;
type BalanceData = { current: number; starting: number; transactions: Transaction[]; lends: LendRecord[]; createdAt: string } | null;
type Props = { incomes: IncomeEntry[]; expenses: Expense[]; lends: LendRecord[]; currency: string; balance: BalanceData };
type MonthTotals = { key: string; label: string; income: number; expenses: number };

const RANGE_OPTIONS: Array<{ value: Range; label: string }> = [
  { value: "7d", label: "7 Days" }, { value: "month", label: "This Month" }, { value: "last-month", label: "Last Month" },
  { value: "3m", label: "3 Months" }, { value: "6m", label: "6 Months" }, { value: "1y", label: "1 Year" }, { value: "all", label: "All Time" },
];
const pad = (value: number) => String(value).padStart(2, "0");
const keyForDate = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const monthKey = (date: Date) => keyForDate(date).slice(0, 7);
const labelForMonth = (key: string, year = false) => new Date(`${key}-01T12:00:00`).toLocaleDateString("en-IN", year ? { month: "short", year: "2-digit" } : { month: "short" });
const amountOf = (record: CashRecord) => Number.isFinite(record.amount) && record.amount > 0 ? record.amount : 0;
const getMonthKeys = (count: number, end = new Date()) => Array.from({ length: count }, (_, index) => {
  const date = new Date(end.getFullYear(), end.getMonth() - count + index + 1, 1, 12);
  return monthKey(date);
});
const getPreviousMonth = (date: Date) => monthKey(new Date(date.getFullYear(), date.getMonth() - 1, 1, 12));
const getMonthDays = (key: string) => {
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month, 0).getDate();
};
const changePercent = (current: number, previous: number) => previous > 0 ? (current - previous) / previous * 100 : null;
const formatPercent = (value: number | null) => value == null ? "No prior data" : `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;
const isMonthOf = (value: string, key: string) => value.slice(0, 7) === key;

const cardTitles: Record<Metric, string> = {
  income: "Total income", expenses: "Total expenses", "month-income": "Income this month", "month-expenses": "Expenses this month", net: "Net this month", forecast: "Expected expenses",
  "six-expenses": "Six-month expenses", "six-income": "Six-month income", balance: "Trading balance", "personal-balance": "Total balance",
};

function getForecast(expenses: Expense[], now: Date) {
  const currentKey = monthKey(now);
  const elapsedDays = now.getDate();
  const totalDays = getMonthDays(currentKey);
  const remainingDays = Math.max(0, totalDays - elapsedDays);
  const current = expenses.filter((entry) => isMonthOf(entry.date, currentKey));
  const actual = sumMoney(current.map(amountOf));
  const historicalKeys = getMonthKeys(6, new Date(now.getFullYear(), now.getMonth() - 1, 1, 12));
  const dailyRates = historicalKeys.map((key) => ({
    key,
    rate: sumMoney(expenses.filter((entry) => isMonthOf(entry.date, key)).map(amountOf)) / getMonthDays(key),
  })).filter((entry) => entry.rate > 0);
  const sortedRates = dailyRates.map((entry) => entry.rate).sort((a, b) => a - b);
  const median = sortedRates.length ? sortedRates[Math.floor(sortedRates.length / 2)] : 0;
  const capped = dailyRates.map((entry) => Math.min(entry.rate, median > 0 ? median * 2.5 : entry.rate));
  const weightTotal = capped.reduce((sum, _, index) => sum + index + 1, 0);
  const historicalRate = weightTotal ? capped.reduce((sum, value, index) => sum + value * (index + 1), 0) / weightTotal : 0;
  const currentRate = elapsedDays ? actual / elapsedDays : 0;
  const progressWeight = dailyRates.length ? Math.min(0.65, elapsedDays / totalDays) : 1;
  const dailyEstimate = historicalRate > 0
    ? historicalRate * (1 - progressWeight) + currentRate * progressWeight
    : currentRate;
  const remaining = remainingDays ? roundMoney(dailyEstimate * remainingDays) : 0;
  const expected = roundMoney(actual + remaining);
  const previousKey = getPreviousMonth(now);
  const previousTotal = sumMoney(expenses.filter((entry) => isMonthOf(entry.date, previousKey)).map(amountOf));
  const confidence = dailyRates.length >= 4 ? "Good history" : dailyRates.length >= 2 ? "Some history" : dailyRates.length ? "Limited history" : actual > 0 ? "Run-rate estimate" : "Not enough data";
  return { actual, expected, remaining, previousTotal, dailyEstimate: roundMoney(dailyEstimate), elapsedDays, remainingDays, historyMonths: dailyRates.length, confidence };
}

const getMonthlyTotals = (incomes: IncomeEntry[], expenses: Expense[], count: number, now: Date): MonthTotals[] => getMonthKeys(count, now).map((key) => ({
  key,
  label: labelForMonth(key, count > 6),
  income: sumMoney(incomes.filter((entry) => isMonthOf(entry.date, key)).map(amountOf)),
  expenses: sumMoney(expenses.filter((entry) => isMonthOf(entry.date, key)).map(amountOf)),
}));

function FinanceAnalyticsDialog({ metric, incomes, expenses, lends, currency, balance, forecast, monthly, personalBalance, onClose }: {
  metric: Metric; incomes: IncomeEntry[]; expenses: Expense[]; lends: LendRecord[]; currency: string; balance: BalanceData; personalBalance: number;
  forecast: ReturnType<typeof getForecast>; monthly: MonthTotals[]; onClose: () => void;
}) {
  const [range, setRange] = useState<Range>(metric.startsWith("six-") ? "6m" : "6m");
  const now = new Date();
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);
  const money = (value: number) => formatCurrency(value, currency);
  const currentMonth = monthKey(now);
  const previousKey = getPreviousMonth(now);
  const currentIncome = sumMoney(incomes.filter((entry) => isMonthOf(entry.date, currentMonth)).map(amountOf));
  const currentExpense = sumMoney(expenses.filter((entry) => isMonthOf(entry.date, currentMonth)).map(amountOf));
  const previousIncomeComparable = sumMoney(incomes.filter((entry) => isMonthOf(entry.date, previousKey) && Number(entry.date.slice(8, 10)) <= Math.min(now.getDate(), getMonthDays(previousKey))).map(amountOf));
  const previousExpenseComparable = sumMoney(expenses.filter((entry) => isMonthOf(entry.date, previousKey) && Number(entry.date.slice(8, 10)) <= Math.min(now.getDate(), getMonthDays(previousKey))).map(amountOf));
  const net = roundMoney(currentIncome - currentExpense);
  const savingsRate = currentIncome > 0 ? net / currentIncome * 100 : 0;

  const isIncomeMetric = metric === "income" || metric === "month-income" || metric === "six-income";
  const selectedRecords = isIncomeMetric ? incomes : expenses;
  const selectedMode = isIncomeMetric ? "income" : "expense";
  const chartData = useMemo(() => {
    if (metric === "personal-balance") {
      const datedKeys = [...incomes, ...expenses, ...lends].map((entry) => entry.date.slice(0, 7)).filter((key) => /^\d{4}-\d{2}$/.test(key)).sort();
      const firstKey = datedKeys[0] ?? currentMonth;
      const firstYear = Number(firstKey.slice(0, 4));
      const firstMonth = Number(firstKey.slice(5, 7));
      const available = Math.max(1, (now.getFullYear() - firstYear) * 12 + now.getMonth() - firstMonth + 1);
      const count = range === "3m" ? 3 : range === "6m" ? 6 : range === "1y" ? 12 : range === "all" ? Math.min(available, 240) : 6;
      const buckets = getMonthKeys(count, now);
      const dateAt = (value?: string) => value?.slice(0, 7) ?? currentMonth;
      const lendOut = (key: string) => sumMoney(lends.filter((lend) => (lend.direction ?? "lent") === "lent" && dateAt(lend.date) === key).map(amountOf));
      const lendReturns = (key: string) => sumMoney(lends.filter((lend) => (lend.direction ?? "lent") === "lent" && lend.status === "returned" && dateAt(lend.returnedDate ?? keyForDate(now)) === key).map(amountOf));
      const receivableReturns = (key: string) => sumMoney(lends.filter((lend) => lend.direction === "receivable" && lend.status === "returned" && dateAt(lend.returnedDate ?? keyForDate(now)) === key).map(amountOf));
      const flow = (key: string) => roundMoney(
        sumMoney(incomes.filter((entry) => isMonthOf(entry.date, key)).map(amountOf))
        - sumMoney(expenses.filter((entry) => isMonthOf(entry.date, key)).map(amountOf))
        - lendOut(key) + lendReturns(key) + receivableReturns(key),
      );
      const firstBucket = buckets[0];
      const beforeWindow = firstBucket ? roundMoney(
        sumMoney(incomes.filter((entry) => entry.date.slice(0, 7) < firstBucket).map(amountOf))
        - sumMoney(expenses.filter((entry) => entry.date.slice(0, 7) < firstBucket).map(amountOf))
        - sumMoney(lends.filter((lend) => (lend.direction ?? "lent") === "lent" && lend.date.slice(0, 7) < firstBucket).map(amountOf))
        + sumMoney(lends.filter((lend) => (lend.direction ?? "lent") === "lent" && lend.status === "returned" && (lend.returnedDate ?? keyForDate(now)).slice(0, 7) < firstBucket).map(amountOf))
        + sumMoney(lends.filter((lend) => lend.direction === "receivable" && lend.status === "returned" && (lend.returnedDate ?? keyForDate(now)).slice(0, 7) < firstBucket).map(amountOf)),
      ) : 0;
      let running = beforeWindow;
      const points = buckets.map((key) => (running = roundMoney(running + flow(key))));
      if (points.length) points[points.length - 1] = personalBalance;
      return { categories: buckets.map((key) => labelForMonth(key, count > 6)), series: [{ type: "areaspline", name: "Total balance", data: points, color: "#58c99b", fillOpacity: 0.13 }] as Highcharts.SeriesOptionsType[], hasData: buckets.length > 0 };
    }
    if (metric === "balance") {
      if (!balance) return { categories: [], series: [] as Highcharts.SeriesOptionsType[], hasData: false };
      const transactions = balance.transactions.filter((entry) => entry.type === "profit" || entry.type === "loss");
      const datedKeys = [...transactions.map((entry) => entry.date.slice(0, 7)), ...expenses.map((entry) => entry.date.slice(0, 7)), ...balance.lends.map((entry) => entry.date.slice(0, 7))].filter((key) => /^\d{4}-\d{2}$/.test(key)).sort();
      const createdMonth = balance.createdAt.slice(0, 7);
      const firstKey = datedKeys[0] ?? (/^\d{4}-\d{2}$/.test(createdMonth) ? createdMonth : currentMonth);
      const [firstYear, firstMonth] = firstKey.split("-").map(Number);
      const monthsFromStart = Math.max(1, (now.getFullYear() - firstYear) * 12 + now.getMonth() - firstMonth + 2);
      const bucketCount = range === "3m" ? 3 : range === "6m" ? 6 : range === "1y" ? 12 : range === "all" ? Math.min(monthsFromStart, 240) : 6;
      const buckets = getMonthlyTotals([], [], bucketCount, now);
      const firstBucketKey = buckets[0]?.key;
      const lendOut = (key: string) => sumMoney(balance.lends.filter((lend) => (lend.direction ?? "lent") === "lent" && lend.date.slice(0, 7) === key).map(amountOf));
      const lendReturns = (key: string) => sumMoney(balance.lends.filter((lend) => (lend.direction ?? "lent") === "lent" && lend.status === "returned" && (lend.returnedDate ?? keyForDate(now)).slice(0, 7) === key).map(amountOf));
      const received = (key: string) => sumMoney(balance.lends.filter((lend) => lend.direction === "receivable" && lend.status === "returned" && (lend.returnedDate ?? keyForDate(now)).slice(0, 7) === key).map(amountOf));
      const beforeWindow = firstBucketKey ? roundMoney(
        sumMoney(transactions.filter((entry) => entry.date.slice(0, 7) < firstBucketKey).map((entry) => entry.type === "profit" ? entry.amount : -entry.amount))
        - sumMoney(expenses.filter((entry) => entry.date.slice(0, 7) < firstBucketKey).map(amountOf))
        - sumMoney(balance.lends.filter((lend) => (lend.direction ?? "lent") === "lent" && lend.date.slice(0, 7) < firstBucketKey).map(amountOf))
        + sumMoney(balance.lends.filter((lend) => (lend.direction ?? "lent") === "lent" && lend.status === "returned" && (lend.returnedDate ?? keyForDate(now)).slice(0, 7) < firstBucketKey).map(amountOf))
        + sumMoney(balance.lends.filter((lend) => lend.direction === "receivable" && lend.status === "returned" && (lend.returnedDate ?? keyForDate(now)).slice(0, 7) < firstBucketKey).map(amountOf)),
      ) : 0;
      let running = roundMoney(balance.starting + beforeWindow);
      const points = buckets.map((month) => {
        const monthResult = roundMoney(
          sumMoney(transactions.filter((entry) => entry.date.slice(0, 7) === month.key).map((entry) => entry.type === "profit" ? entry.amount : -entry.amount))
          - sumMoney(expenses.filter((entry) => entry.date.slice(0, 7) === month.key).map(amountOf))
          - lendOut(month.key) + lendReturns(month.key) + received(month.key),
        );
        running = roundMoney(running + monthResult);
        return running;
      });
      if (points.length) points[points.length - 1] = balance.current;
      return { categories: buckets.map((item) => item.label), series: [{ type: "areaspline", name: "Balance trend", data: points, color: "#6da5ff", fillOpacity: 0.12 }] as Highcharts.SeriesOptionsType[], hasData: buckets.length > 0 };
    }
    if (metric === "forecast") {
      const days = now.getDate();
      const dayValues = Array.from({ length: getMonthDays(currentMonth) }, (_, index) => {
        const key = `${currentMonth}-${pad(index + 1)}`;
        return sumMoney(expenses.filter((entry) => entry.date.slice(0, 10) === key).map(amountOf));
      });
      let cumulative = 0;
      const actual = dayValues.slice(0, days).map((value) => (cumulative = roundMoney(cumulative + value)));
      const projected = Array.from({ length: getMonthDays(currentMonth) - days + 1 }, (_, index) => roundMoney(forecast.actual + forecast.dailyEstimate * index));
      return { categories: Array.from({ length: getMonthDays(currentMonth) }, (_, index) => String(index + 1)), series: [
        { type: "areaspline", name: "Actual expenses", data: [...actual, ...Array(getMonthDays(currentMonth) - days).fill(null)], color: "#ef6d75", fillOpacity: 0.12 },
        { type: "spline", name: "Projected total", data: [...Array(Math.max(0, days - 1)).fill(null), ...projected], color: "#e8ae57", dashStyle: "Dash" },
      ] as Highcharts.SeriesOptionsType[], hasData: expenses.length > 0 || forecast.expected > 0 };
    }
    if (range === "7d" || range === "month" || range === "last-month") {
      const targetMonth = range === "last-month" ? previousKey : currentMonth;
      const [year, month] = targetMonth.split("-").map(Number);
      const days = range === "7d" ? 7 : range === "month" ? Math.min(now.getDate(), getMonthDays(targetMonth)) : getMonthDays(targetMonth);
      const firstDay = range === "7d" ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 12) : new Date(year, month - 1, 1, 12);
      const categories = Array.from({ length: days }, (_, index) => {
        const date = range === "7d" ? new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate() + index, 12) : new Date(year, month - 1, index + 1, 12);
        return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
      });
      const incomeDaily = categories.map((_, index) => {
        const date = range === "7d" ? new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate() + index, 12) : new Date(year, month - 1, index + 1, 12);
        const key = keyForDate(date);
        return sumMoney(incomes.filter((entry) => entry.date.slice(0, 10) === key).map(amountOf));
      });
      const expenseDaily = categories.map((_, index) => {
        const date = range === "7d" ? new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate() + index, 12) : new Date(year, month - 1, index + 1, 12);
        const key = keyForDate(date);
        return sumMoney(expenses.filter((entry) => entry.date.slice(0, 10) === key).map(amountOf));
      });
      const series: Highcharts.SeriesOptionsType[] = metric === "net" ? [
        { type: "column", name: "Income", data: incomeDaily, color: "#38c995" },
        { type: "column", name: "Expenses", data: expenseDaily, color: "#ed7179" },
        { type: "spline", name: "Net trend", data: incomeDaily.map((value, index) => roundMoney(value - expenseDaily[index])), color: "#7da8ff", marker: { enabled: false }, lineWidth: 2 },
      ] : [{ type: "areaspline", name: selectedMode === "income" ? "Income" : "Expenses", data: selectedMode === "income" ? incomeDaily : expenseDaily, color: selectedMode === "income" ? "#38c995" : "#ed7179", fillOpacity: 0.12 }];
      return { categories, series, hasData: incomeDaily.some(Boolean) || expenseDaily.some(Boolean) };
    }
    const firstRecordMonth = [...incomes, ...expenses].map((entry) => entry.date.slice(0, 7)).filter((key) => /^\d{4}-\d{2}$/.test(key)).sort()[0];
    const allMonthCount = firstRecordMonth ? Math.max(1, (now.getFullYear() - Number(firstRecordMonth.slice(0, 4))) * 12 + now.getMonth() - Number(firstRecordMonth.slice(5, 7)) + 1) : 12;
    const months = range === "all" ? getMonthlyTotals(incomes, expenses, Math.min(240, allMonthCount), now) : monthly.slice(-(range === "3m" ? 3 : range === "6m" ? 6 : 12));
    const series: Highcharts.SeriesOptionsType[] = metric === "net" ? [
      { type: "column", name: "Income", data: months.map((item) => item.income), color: "#38c995" },
      { type: "column", name: "Expenses", data: months.map((item) => item.expenses), color: "#ed7179" },
      { type: "spline", name: "Net trend", data: months.map((item) => roundMoney(item.income - item.expenses)), color: "#7da8ff", marker: { enabled: false }, lineWidth: 2 },
    ] : [
      { type: "column", name: selectedMode === "income" ? "Income" : "Expenses", data: months.map((item) => selectedMode === "income" ? item.income : item.expenses), color: selectedMode === "income" ? "#38c995" : "#ed7179" },
      { type: "spline", name: "Trend", data: months.map((item) => selectedMode === "income" ? item.income : item.expenses), color: "#7da8ff", marker: { enabled: true, radius: 2 }, lineWidth: 2 },
    ];
    return { categories: months.map((item) => item.label), series, hasData: months.some((item) => item.income > 0 || item.expenses > 0) };
  }, [metric, range, selectedMode, incomes, expenses, lends, balance, monthly, currentMonth, previousKey, forecast.actual, forecast.dailyEstimate, forecast.expected, personalBalance, now]);

  const categories = useMemo(() => {
    const totals = new Map<string, number>();
    expenses.forEach((entry) => {
      const category = entry.categories?.[0]?.trim() || entry.category || "Other";
      totals.set(category, roundMoney((totals.get(category) ?? 0) + amountOf(entry)));
    });
    return [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [expenses]);
  const largestRecords = [...selectedRecords].sort((left, right) => amountOf(right) - amountOf(left)).slice(0, 5);
  const chartOptions: Highcharts.Options = {
    chart: { backgroundColor: "transparent", height: 320, spacing: [12, 8, 8, 8], animation: { duration: 180 } },
    title: { text: undefined },
    xAxis: { categories: chartData.categories, crosshair: true, tickInterval: chartData.categories.length > 20 ? 3 : undefined, labels: { rotation: chartData.categories.length > 20 ? -35 : chartData.categories.length > 12 ? -25 : 0, autoRotation: [-35, -45], style: { fontSize: "10px" } } },
    yAxis: { title: { text: undefined }, labels: { formatter() { return Highcharts.numberFormat(Number(this.value), 0); } }, min: metric === "net" ? undefined : 0 },
    legend: { enabled: chartData.series.length > 1, itemStyle: { color: "#b8c2d1", fontSize: "11px" } },
    tooltip: { shared: chartData.series.length > 1, valueDecimals: 2, formatter() { return `<b>${this.x}</b><br/>${this.points?.map((point) => `<span style="color:${point.color}">●</span> ${point.series.name}: <b>${money(Number(point.y))}</b>`).join("<br/>") ?? `${money(Number(this.y))}`}`; } },
    plotOptions: { series: { animation: { duration: 180 }, marker: { enabled: chartData.categories.length < 16, radius: 3 } }, column: { borderRadius: 4, groupPadding: 0.12 } },
    credits: { enabled: false },
    series: chartData.series,
    responsive: { rules: [{ condition: { maxWidth: 600 }, chartOptions: { chart: { height: 250, spacing: [6, 4, 4, 4] }, legend: { align: "center", verticalAlign: "top", itemStyle: { fontSize: "10px" } }, xAxis: { labels: { rotation: -40, style: { fontSize: "9px" } } }, yAxis: { labels: { style: { fontSize: "9px" } } } } }] },
  };
  const sixTotals = metric === "six-income" ? monthly.map((item) => item.income) : monthly.map((item) => item.expenses);
  const sixSum = sumMoney(sixTotals);
  const best = Math.max(0, ...sixTotals);
  const low = sixTotals.length ? Math.min(...sixTotals) : 0;
  const bestMonth = monthly[sixTotals.indexOf(best)];
  const lowMonth = monthly[sixTotals.indexOf(low)];
  const change = isIncomeMetric ? changePercent(currentIncome, previousIncomeComparable) : changePercent(currentExpense, previousExpenseComparable);
  const currentRecords = isIncomeMetric ? incomes.filter((entry) => isMonthOf(entry.date, currentMonth)) : expenses.filter((entry) => isMonthOf(entry.date, currentMonth));

  useEffect(() => {
    const keyHandler = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    const priorOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", keyHandler);
    return () => { document.body.style.overflow = priorOverflow; window.removeEventListener("keydown", keyHandler); };
  }, [onClose]);

  return <div className="finance-analytics-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section className="finance-analytics-dialog" role="dialog" aria-modal="true" aria-labelledby="finance-analytics-title">
      <header className="finance-analytics-header">
        <div><span className="eyebrow">FINANCIAL ANALYTICS</span><h2 id="finance-analytics-title">{cardTitles[metric]}</h2><p>Calculated from your saved FinTrack records.</p></div>
        <button type="button" className="close-button" onClick={onClose} aria-label="Close analytics"><X size={18} /></button>
      </header>
      <div className="finance-analytics-kpis">
        {metric === "forecast" ? <>
          <article><span>Recorded so far</span><strong>{money(forecast.actual)}</strong></article><article><span>Expected total</span><strong>{money(forecast.expected)}</strong></article><article><span>Expected remaining</span><strong>{money(forecast.remaining)}</strong></article><article><span>Forecast confidence</span><strong>{forecast.confidence}</strong></article>
        </> : metric === "net" ? <>
          <article><span>Income this month</span><strong className="positive">{money(currentIncome)}</strong></article><article><span>Expenses this month</span><strong className="negative">{money(currentExpense)}</strong></article><article><span>Net savings</span><strong className={net >= 0 ? "positive" : "negative"}>{money(net)}</strong></article><article><span>Savings rate</span><strong>{currentIncome > 0 ? `${savingsRate.toFixed(1)}%` : "—"}</strong></article>
        </> : metric === "balance" && balance ? <>
          <article><span>Saved current balance</span><strong>{money(balance.current)}</strong></article><article><span>Starting balance</span><strong>{money(balance.starting)}</strong></article><article><span>Recorded trade entries</span><strong>{balance.transactions.length}</strong></article><article><span>Change from start</span><strong className={balance.current >= balance.starting ? "positive" : "negative"}>{money(roundMoney(balance.current - balance.starting))}</strong></article>
        </> : metric === "personal-balance" ? <>
          <article><span>Personal total balance</span><strong>{money(personalBalance)}</strong></article><article><span>All income</span><strong className="positive">{money(sumMoney(incomes.map(amountOf)))}</strong></article><article><span>All expenses</span><strong className="negative">{money(sumMoney(expenses.map(amountOf)))}</strong></article><article><span>Still lent out</span><strong>{money(sumMoney(lends.filter((lend) => (lend.direction ?? "lent") === "lent" && lend.status === "pending").map(amountOf)))}</strong></article>
        </> : metric.startsWith("six-") ? <>
          <article><span>Six-month total</span><strong>{money(sixSum)}</strong></article><article><span>Monthly average</span><strong>{money(sixSum / Math.max(1, sixTotals.length))}</strong></article><article><span>Highest month</span><strong>{money(best)}</strong><small>{bestMonth?.label ?? "—"}</small></article><article><span>Lowest month</span><strong>{money(low)}</strong><small>{lowMonth?.label ?? "—"}</small></article>
        </> : <>
          <article><span>{metric.startsWith("month-") ? "This month total" : "Lifetime total"}</span><strong>{money(metric.startsWith("month-") ? (isIncomeMetric ? currentIncome : currentExpense) : sumMoney(selectedRecords.map(amountOf)))}</strong></article><article><span>Same days last month</span><strong>{money(isIncomeMetric ? previousIncomeComparable : previousExpenseComparable)}</strong></article><article><span>Month-to-date change</span><strong className={change != null && change > 0 ? (!isIncomeMetric ? "negative" : "positive") : ""}>{formatPercent(change)}</strong><small>Compared with the same days last month</small></article><article><span>Records this month</span><strong>{currentRecords.length}</strong></article>
        </>}
      </div>
      <div className="finance-analytics-tools">
        <div><strong>Trend</strong><span>{metric === "forecast" ? "Actual spending and projected month-end total" : metric === "balance" ? "Trading balance from saved activity" : metric === "personal-balance" ? "Income minus expenses and cash still lent out" : "Monthly totals with a trend line"}</span></div>
        {metric !== "forecast" && <label>Range<select value={range} onChange={(event) => setRange(event.target.value as Range)}>{RANGE_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>}
      </div>
      {chartData.hasData ? <div className="finance-analytics-chart"><Chart highcharts={Highcharts} options={chartOptions} /></div> : <div className="finance-analytics-empty"><strong>No matching financial activity yet</strong><span>Saved records will appear here automatically.</span></div>}
      {metric === "forecast" && <p className="finance-forecast-note">Estimate blends a recency-weighted daily average from the last six completed months with this month’s daily run rate. Historical daily rates are capped to limit the effect of one unusually large month. {forecast.historyMonths ? `${forecast.historyMonths} completed months used.` : "No completed month history is available; the forecast uses this month’s run rate only."} This is an estimate, not a guaranteed amount.</p>}
      {(metric === "expenses" || metric === "month-expenses") && categories.length > 0 && <div className="finance-analytics-lower"><section><h3>Top expense categories</h3>{categories.map(([name, amount]) => <div className="finance-analytics-category" key={name}><span>{name}</span><strong>{money(amount)}</strong></div>)}</section><section><h3>Largest recorded expenses</h3>{largestRecords.map((record) => <div className="finance-analytics-category" key={record.id}><span>{"name" in record ? record.name : "Expense"}</span><strong>{money(record.amount)}</strong></div>)}</section></div>}
      {isIncomeMetric && largestRecords.length > 0 && <div className="finance-analytics-lower single"><section><h3>Largest recorded income</h3>{largestRecords.map((record) => <div className="finance-analytics-category" key={record.id}><span>{"source" in record ? record.source : "Income"}</span><strong>{money(record.amount)}</strong></div>)}</section></div>}
      {metric === "forecast" && <div className="finance-analytics-lower single"><section><h3>Forecast context</h3><div className="finance-analytics-category"><span>Actual spend per elapsed day</span><strong>{money(forecast.elapsedDays ? forecast.actual / forecast.elapsedDays : 0)}</strong></div><div className="finance-analytics-category"><span>Estimated daily spend</span><strong>{money(forecast.dailyEstimate)}</strong></div><div className="finance-analytics-category"><span>Previous month actual total</span><strong>{money(forecast.previousTotal)}</strong></div></section></div>}
      {metric === "net" && <div className="finance-analytics-lower single"><section><h3>Month comparison</h3><div className="finance-analytics-category"><span>Previous month income (same elapsed days)</span><strong>{money(previousIncomeComparable)}</strong></div><div className="finance-analytics-category"><span>Previous month expenses (same elapsed days)</span><strong>{money(previousExpenseComparable)}</strong></div><div className="finance-analytics-category"><span>Previous month net</span><strong>{money(roundMoney(previousIncomeComparable - previousExpenseComparable))}</strong></div></section></div>}
    </section>
  </div>;
}

export default function PersonalFinanceDashboard({ incomes, expenses, lends, currency, balance }: Props) {
  const [selected, setSelected] = useState<Metric | null>(null);
  const now = new Date();
  const currentKey = monthKey(now);
  const previousKey = getPreviousMonth(now);
  const currentCutoff = Math.min(now.getDate(), getMonthDays(previousKey));
  const currentIncomeRecords = incomes.filter((entry) => isMonthOf(entry.date, currentKey));
  const currentExpenseRecords = expenses.filter((entry) => isMonthOf(entry.date, currentKey));
  const currentIncome = sumMoney(currentIncomeRecords.map(amountOf));
  const currentExpense = sumMoney(currentExpenseRecords.map(amountOf));
  const previousIncome = sumMoney(incomes.filter((entry) => isMonthOf(entry.date, previousKey) && Number(entry.date.slice(8, 10)) <= currentCutoff).map(amountOf));
  const previousExpense = sumMoney(expenses.filter((entry) => isMonthOf(entry.date, previousKey) && Number(entry.date.slice(8, 10)) <= currentCutoff).map(amountOf));
  const previousNet = roundMoney(previousIncome - previousExpense);
  const net = roundMoney(currentIncome - currentExpense);
  const savingsRate = currentIncome > 0 ? net / currentIncome * 100 : 0;
  const expenseChange = changePercent(currentExpense, previousExpense);
  const incomeChange = changePercent(currentIncome, previousIncome);
  const netChange = previousNet !== 0 ? (net - previousNet) / Math.abs(previousNet) * 100 : null;
  const todayKey = keyForDate(now);
  const forecast = useMemo(() => getForecast(expenses, now), [expenses, todayKey]);
  const monthly = useMemo(() => getMonthlyTotals(incomes, expenses, 12, now), [incomes, expenses, currentKey]);
  const sixMonths = monthly.slice(-6);
  const sixIncome = sumMoney(sixMonths.map((item) => item.income));
  const sixExpenses = sumMoney(sixMonths.map((item) => item.expenses));
  const average = (values: number[]) => values.length ? sumMoney(values) / values.length : 0;
  const sixIncomeChange = incomeChange;
  const sixExpenseChange = expenseChange;
  const money = (value: number) => formatCurrency(value, currency);
  const totalPersonalBalance = calculatePersonalFinanceBalance(incomes, expenses, lends);

  const cards: Array<{ id: Metric; eyebrow: string; value: number; display: string; detail: string; meta: string; trend?: number | null; icon: typeof Wallet; tone: string }> = [
    { id: "personal-balance", eyebrow: "PERSONAL FINANCE", value: totalPersonalBalance, display: money(totalPersonalBalance), detail: `${money(sumMoney(incomes.map(amountOf)))} income · ${money(sumMoney(expenses.map(amountOf)))} expenses`, meta: "Income, expenses, and lend records", icon: CircleDollarSign, tone: "balance" },
    { id: "income", eyebrow: "LIFETIME INCOME", value: sumMoney(incomes.map(amountOf)), display: money(sumMoney(incomes.map(amountOf))), detail: `${money(currentIncome)} received this month`, meta: `${incomes.length} income ${incomes.length === 1 ? "record" : "records"}`, trend: incomeChange, icon: ArrowDownLeft, tone: "income" },
    { id: "expenses", eyebrow: "LIFETIME EXPENSES", value: sumMoney(expenses.map(amountOf)), display: money(sumMoney(expenses.map(amountOf))), detail: `${money(currentExpense)} spent this month`, meta: `${expenses.length} expense ${expenses.length === 1 ? "record" : "records"}`, trend: expenseChange, icon: ReceiptText, tone: "expense" },
    { id: "month-income", eyebrow: "THIS MONTH", value: currentIncome, display: money(currentIncome), detail: `${currentIncomeRecords.length} income entries`, meta: `Vs last month ${formatPercent(incomeChange)}`, trend: incomeChange, icon: ArrowDownLeft, tone: "income" },
    { id: "month-expenses", eyebrow: "THIS MONTH", value: currentExpense, display: money(currentExpense), detail: `${currentExpenseRecords.length} expense entries`, meta: `Vs last month ${formatPercent(expenseChange)}`, trend: expenseChange, icon: ReceiptText, tone: "expense" },
    { id: "net", eyebrow: "MONTH TO DATE", value: net, display: money(net), detail: `Income ${money(currentIncome)} · Expenses ${money(currentExpense)}`, meta: `Savings rate ${currentIncome > 0 ? `${savingsRate.toFixed(1)}%` : "—"} · vs last month ${formatPercent(netChange)}`, trend: netChange, icon: Wallet, tone: net >= 0 ? "income" : "expense" },
    { id: "forecast", eyebrow: "MONTH-END FORECAST", value: forecast.expected, display: money(forecast.expected), detail: `${money(forecast.actual)} actual · ${money(forecast.remaining)} estimated remaining`, meta: `${forecast.confidence} · ${forecast.historyMonths} historical months`, icon: CalendarClock, tone: "forecast" },
    { id: "six-expenses", eyebrow: "LAST SIX MONTHS", value: sixExpenses, display: money(sixExpenses), detail: `${money(average(sixMonths.map((item) => item.expenses)))} monthly average`, meta: `Month to date ${formatPercent(sixExpenseChange)} vs prior month`, trend: sixExpenseChange, icon: BarChart3, tone: "expense" },
    { id: "six-income", eyebrow: "LAST SIX MONTHS", value: sixIncome, display: money(sixIncome), detail: `${money(average(sixMonths.map((item) => item.income)))} monthly average`, meta: `Month to date ${formatPercent(sixIncomeChange)} vs prior month`, trend: sixIncomeChange, icon: TrendingUp, tone: "income" },
  ];
  if (balance) cards.push({ id: "balance", eyebrow: "TRADING ACCOUNT", value: balance.current, display: money(balance.current), detail: `${money(balance.starting)} starting balance`, meta: `${balance.transactions.length} recorded trade ${balance.transactions.length === 1 ? "entry" : "entries"} · View balance trend`, icon: CircleDollarSign, tone: "balance" });

  return <>
    <div className="stats-grid personal-finance-dashboard" aria-label="Personal finance overview">
      {cards.map((card) => {
        const Icon = card.icon;
        const trendIsPositive = card.id === "expenses" || card.id === "month-expenses" ? (card.trend ?? 0) <= 0 : (card.trend ?? 0) >= 0;
        return <StatCard key={card.id} title={cardTitles[card.id]} value={card.value} formatValue={(value) => money(value)} subtitle={`${card.detail} · ${card.meta}`} icon={<Icon size={19} />} colorVariant={card.tone === "income" ? "green" : card.tone === "expense" ? "red" : card.tone === "forecast" ? "amber" : card.tone === "balance" ? "blue" : trendIsPositive ? "green" : "red"} positive={card.tone !== "expense" || trendIsPositive} onClick={() => setSelected(card.id)} />;
      })}
    </div>
    {selected && <FinanceAnalyticsDialog metric={selected} incomes={incomes} expenses={expenses} lends={lends} currency={currency} balance={balance} forecast={forecast} monthly={monthly} personalBalance={totalPersonalBalance} onClose={() => setSelected(null)} />}
  </>;
}
