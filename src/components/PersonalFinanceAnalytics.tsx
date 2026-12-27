import { useEffect, useMemo } from "react";
import Highcharts from "highcharts";
import HighchartsReact from "highcharts-react-official";
import { X } from "lucide-react";
import { formatCurrency } from "../utils/money";
import { CHART_COLORS, highchartsThemeOptions } from "../utils/chartTheme";

Highcharts.setOptions(highchartsThemeOptions);

const Chart =
  (HighchartsReact as unknown as { default?: typeof HighchartsReact }).default ??
  HighchartsReact;

export type CashFlowAnalyticsRecord = {
  label: string;
  categories: string[];
  amount: number;
  date: string;
};

interface Props {
  mode: "income" | "expenses";
  records: CashFlowAnalyticsRecord[];
  currency: string;
  onClose: () => void;
}

const monthKeyOf = (date: string) => date.slice(0, 7);
const monthShort = (key: string) =>
  new Date(`${key}-01T12:00:00`).toLocaleDateString("en-IN", { month: "short" });
const compactNumber = (value: number) => {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(0)}k`;
  return String(Math.round(value));
};

const lastMonthKeys = (count: number) => {
  const now = new Date();
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (count - 1 - index), 1, 12);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  });
};

const PersonalFinanceAnalytics = ({ mode, records, currency, onClose }: Props) => {
  const isExpense = mode === "expenses";
  const accent = isExpense ? CHART_COLORS.red : CHART_COLORS.green;
  const money = (value: number) => formatCurrency(value, currency);
  const chartHeight = Math.min(300, Math.max(210, Math.round(window.innerHeight * (window.innerWidth <= 600 ? 0.24 : 0.28))));

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const data = useMemo(() => {
    const thisMonth = monthKeyOf(new Date().toISOString().slice(0, 10));
    const total = records.reduce((sum, record) => sum + record.amount, 0);
    const monthTotal = records
      .filter((record) => monthKeyOf(record.date) === thisMonth)
      .reduce((sum, record) => sum + record.amount, 0);
    const largest = records.reduce<(typeof records)[number] | null>(
      (best, record) => (!best || record.amount > best.amount ? record : best),
      null,
    );

    const months = lastMonthKeys(12);
    const monthTotals = months.map((key) =>
      records
        .filter((record) => monthKeyOf(record.date) === key)
        .reduce((sum, record) => sum + record.amount, 0),
    );

    const categoryTotals = new Map<string, number>();
    records.forEach((record) => {
      const name = record.categories[0]?.trim() || "Other";
      categoryTotals.set(name, (categoryTotals.get(name) ?? 0) + record.amount);
    });
    const categories = [...categoryTotals.entries()]
      .map(([name, amount]) => ({ name, y: Number(amount.toFixed(2)) }))
      .sort((left, right) => right.y - left.y);

    const itemTotals = new Map<string, number>();
    records.forEach((record) => {
      const name = record.label.trim() || "Untitled";
      itemTotals.set(name, (itemTotals.get(name) ?? 0) + record.amount);
    });
    const topItems = [...itemTotals.entries()]
      .map(([name, amount]) => ({ name, amount }))
      .sort((left, right) => right.amount - left.amount)
      .slice(0, 6);

    return {
      total,
      monthTotal,
      average: records.length ? total / records.length : 0,
      largest,
      months,
      monthTotals,
      categories,
      topItems,
    };
  }, [records]);

  const currencyNote = `<span style="color:#8a9099">Amounts in ${currency}</span>`;

  const monthlyOptions: Highcharts.Options = useMemo(() => ({
    chart: { type: "column", height: chartHeight, animation: false },
    title: { text: undefined },
    xAxis: { categories: data.months.map(monthShort), crosshair: false },
    yAxis: { title: { text: undefined }, labels: { formatter() { return compactNumber(Number(this.value)); } } },
    tooltip: {
      headerFormat: '<span style="color:#8a9099;font-size:10px;font-weight:600">{point.key}</span><br/>',
      pointFormat: `${currencyNote}<br/><span style="color:{point.color}">●</span> {series.name}: <b>{point.y:,.0f}</b>`,
    },
    plotOptions: {
      column: {
        borderRadius: 4,
        color: accent,
        groupPadding: 0.14,
        dataLabels: { enabled: false },
      },
    },
    legend: { enabled: true, itemStyle: { color: "#b8c2d1", fontSize: "10px" } },
    series: [
      { type: "column", name: isExpense ? "Spent" : "Received", data: data.monthTotals, color: accent },
      { type: "spline", name: isExpense ? "Spending trend" : "Income trend", data: data.monthTotals, color: "#7da8ff", lineWidth: 2, marker: { enabled: true, radius: 2 } },
    ],
  }), [chartHeight, data.monthTotals, isExpense, accent, currencyNote]);

  const categoryOptions: Highcharts.Options = useMemo(() => ({
    chart: { type: "pie", height: chartHeight, animation: false },
    title: { text: undefined },
    tooltip: {
      headerFormat: '<span style="color:#8a9099;font-size:10px;font-weight:600">{point.key}</span><br/>',
      pointFormat: `${currencyNote}<br/><span style="color:{point.color}">●</span> <b>{point.y:,.0f}</b> ({point.percentage:.0f}%)`,
    },
    legend: {
      align: "center",
      verticalAlign: "bottom",
      layout: "horizontal",
      itemStyle: { fontSize: "10px" },
    },
    plotOptions: {
      pie: {
        innerSize: "58%",
        borderColor: "#0e1013",
        dataLabels: { enabled: false },
        showInLegend: true,
      },
    },
    series: [{ type: "pie", name: isExpense ? "Spent" : "Received", data: data.categories }],
  }), [chartHeight, data.categories, isExpense, currencyNote]);

  const topItemsOptions: Highcharts.Options = useMemo(() => ({
    chart: { type: "bar", height: chartHeight, animation: false },
    title: { text: undefined },
    xAxis: { categories: data.topItems.map((item) => item.name) },
    yAxis: { title: { text: undefined }, labels: { enabled: false }, gridLineWidth: 0 },
    legend: { enabled: false },
    tooltip: {
      headerFormat: '<span style="color:#8a9099;font-size:10px;font-weight:600">{point.key}</span><br/>',
      pointFormat: `${currencyNote}<br/><span style="color:{point.color}">●</span> <b>{point.y:,.0f}</b>`,
    },
    plotOptions: {
      bar: {
        color: accent,
        borderRadius: 4,
        dataLabels: {
          enabled: true,
          align: "right",
          inside: false,
          crop: false,
          formatter() { return money(Number(this.y)); },
          style: { fontSize: "10px", fontWeight: "600", color: "#c8cdd4", textOutline: "none" },
        },
      },
    },
    series: [{
      type: "bar",
      name: isExpense ? "Spent" : "Received",
      data: data.topItems.map((item) => Number(item.amount.toFixed(2))),
    }],
  }), [chartHeight, data.topItems, isExpense, accent, currency, currencyNote]);

  const hasRecords = records.length > 0;

  return (
    <div
      className="cashflow-analytics-overlay"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        className={`cashflow-analytics-dialog ${isExpense ? "is-expense" : "is-income"}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cashflow-analytics-title"
      >
        <header className="cashflow-analytics-header">
          <div>
            <span className="eyebrow">{isExpense ? "SPENDING ANALYTICS" : "INCOME ANALYTICS"}</span>
            <h2 id="cashflow-analytics-title">{isExpense ? "Expense analytics" : "Income analytics"}</h2>
            <p>
              {isExpense
                ? "Monthly spending, category split, and your biggest expense items."
                : "Monthly income, category split, and your biggest income sources."}
            </p>
          </div>
          <button type="button" className="close-button" onClick={onClose} aria-label="Close analytics">
            <X size={18} />
          </button>
        </header>

        <div className="cashflow-kpi-grid">
          <div className="cashflow-kpi">
            <span>Total {isExpense ? "spent" : "received"}</span>
            <strong className={isExpense ? "value-loss" : "value-gain"}>{money(data.total)}</strong>
          </div>
          <div className="cashflow-kpi">
            <span>This month</span>
            <strong>{money(data.monthTotal)}</strong>
          </div>
          <div className="cashflow-kpi">
            <span>Average per record</span>
            <strong>{money(Math.round(data.average))}</strong>
          </div>
          <div className="cashflow-kpi">
            <span>Largest {isExpense ? "expense" : "income"}</span>
            <strong>{data.largest ? money(data.largest.amount) : money(0)}</strong>
            {data.largest && <small title={data.largest.label}>{data.largest.label}</small>}
          </div>
        </div>

        {hasRecords ? (
          <div className="cashflow-chart-grid">
            <article className="cashflow-chart-card wide">
              <div className="cashflow-chart-head">
                <h3>Last 12 months</h3>
                <span>{isExpense ? "Spending per month" : "Income per month"}</span>
              </div>
              <Chart highcharts={Highcharts} options={monthlyOptions} />
            </article>

            <article className="cashflow-chart-card">
              <div className="cashflow-chart-head">
                <h3>Category split</h3>
                <span>Share of total</span>
              </div>
              <Chart highcharts={Highcharts} options={categoryOptions} />
            </article>

            <article className="cashflow-chart-card">
              <div className="cashflow-chart-head">
                <h3>Top {isExpense ? "expenses" : "sources"}</h3>
                <span>Highest {isExpense ? "spending" : "income"} items</span>
              </div>
              <Chart highcharts={Highcharts} options={topItemsOptions} />
            </article>
          </div>
        ) : (
          <div className="cashflow-analytics-empty">
            <strong>No {isExpense ? "expenses" : "income"} recorded yet</strong>
            <p>Add your first record to see charts here.</p>
          </div>
        )}
      </section>
    </div>
  );
};

export default PersonalFinanceAnalytics;
