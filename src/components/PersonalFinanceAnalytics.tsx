import { useEffect, useMemo } from "react";
import Highcharts from "highcharts";
import HighchartsReact from "highcharts-react-official";
import { ArrowDownRight, ArrowUpRight, CheckCircle2, Lightbulb, X } from "lucide-react";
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

const monthKeyOf = (date: string) => /^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : "";
const monthShort = (key: string) =>
  new Date(`${key}-01T12:00:00`).toLocaleDateString("en-IN", { month: "short" });
const GROUP_PALETTE = [CHART_COLORS.blue, CHART_COLORS.green, CHART_COLORS.amber, CHART_COLORS.violet, CHART_COLORS.red, CHART_COLORS.cyan];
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

const categoryGroupOf = (category: string, mode: Props["mode"]) => {
  const value = category.trim().toLowerCase();
  if (mode === "expenses") {
    if (/rent|housing|mortgage|bill|utility|electric|water|internet/.test(value)) return "Home & bills";
    if (/food|grocery|groceries|restaurant|dining|meal/.test(value)) return "Food";
    if (/transport|travel|fuel|vehicle|commute|taxi|parking/.test(value)) return "Transport";
    if (/health|medical|pharmacy|doctor|fitness/.test(value)) return "Health";
    if (/shopping|entertainment|subscription|personal|leisure/.test(value)) return "Lifestyle";
    return "Other";
  }
  if (/salary|freelance|business|wage|job|work|commission/.test(value)) return "Work";
  if (/investment|interest|dividend|capital|trade/.test(value)) return "Investments";
  if (/rental|rent|property/.test(value)) return "Property";
  return "Other";
};

const daysInMonth = (key: string) => {
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month, 0).getDate();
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
    const now = new Date();
    const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const previousMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1, 12);
    const previousMonth = `${previousMonthDate.getFullYear()}-${String(previousMonthDate.getMonth() + 1).padStart(2, "0")}`;
    const elapsedDays = now.getDate();
    const comparableDays = Math.min(elapsedDays, daysInMonth(previousMonth));
    const monthEndDay = daysInMonth(thisMonth);
    const total = records.reduce((sum, record) => sum + record.amount, 0);
    const thisMonthRecords = records.filter((record) => monthKeyOf(record.date) === thisMonth && Number.isFinite(record.amount) && record.amount > 0);
    const previousMonthRecords = records.filter((record) => monthKeyOf(record.date) === previousMonth && Number.isFinite(record.amount) && record.amount > 0);
    const monthTotal = thisMonthRecords.reduce((sum, record) => sum + record.amount, 0);
    const previousComparableTotal = previousMonthRecords
      .filter((record) => Number(record.date.slice(8, 10)) <= comparableDays)
      .reduce((sum, record) => sum + record.amount, 0);
    const previousMonthTotal = previousMonthRecords.reduce((sum, record) => sum + record.amount, 0);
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

    const grouped = new Map<string, Map<string, number>>();
    records.forEach((record) => {
      const categories = [...new Set(record.categories.map((name) => name.trim()).filter(Boolean))];
      const names = categories.length ? categories : ["Other"];
      const allocation = record.amount / names.length;
      names.forEach((name) => {
        const group = categoryGroupOf(name, mode);
        const categoryMap = grouped.get(group) ?? new Map<string, number>();
        categoryMap.set(name, (categoryMap.get(name) ?? 0) + allocation);
        grouped.set(group, categoryMap);
      });
    });
    const categoryGroups = [...grouped.entries()].map(([name, categories]) => {
      const items = [...categories.entries()].map(([category, amount]) => ({ name: category, amount }))
        .sort((left, right) => right.amount - left.amount);
      return { name, amount: items.reduce((sum, item) => sum + item.amount, 0), categories: items };
    }).sort((left, right) => right.amount - left.amount);
    const groupCompare = (sourceRecords: typeof records, cutoffDay: number) => {
      const totals = new Map<string, number>();
      sourceRecords.filter((record) => Number(record.date.slice(8, 10)) <= cutoffDay).forEach((record) => {
        const categories = [...new Set(record.categories.map((name) => name.trim()).filter(Boolean))];
        const names = categories.length ? categories : ["Other"];
        names.forEach((name) => {
          const group = categoryGroupOf(name, mode);
          totals.set(group, (totals.get(group) ?? 0) + record.amount / names.length);
        });
      });
      return totals;
    };
    const thisMonthGroups = groupCompare(thisMonthRecords, elapsedDays);
    const previousMonthGroups = groupCompare(previousMonthRecords, comparableDays);
    const groupComparisons = [...new Set([...thisMonthGroups.keys(), ...previousMonthGroups.keys()])]
      .map((name) => ({ name, current: thisMonthGroups.get(name) ?? 0, previous: previousMonthGroups.get(name) ?? 0 }))
      .sort((left, right) => right.current - left.current);
    const categoryCompare = (sourceRecords: typeof records, cutoffDay: number) => {
      const totals = new Map<string, { name: string; amount: number }>();
      sourceRecords.filter((record) => Number(record.date.slice(8, 10)) <= cutoffDay).forEach((record) => {
        const categories = [...new Set(record.categories.map((name) => name.trim()).filter(Boolean))];
        const names = categories.length ? categories : ["Other"];
        names.forEach((name) => {
          const key = name.toLocaleLowerCase();
          const current = totals.get(key);
          totals.set(key, { name: current?.name ?? name, amount: (current?.amount ?? 0) + record.amount / names.length });
        });
      });
      return totals;
    };
    const thisMonthCategories = categoryCompare(thisMonthRecords, elapsedDays);
    const previousComparableCategories = categoryCompare(previousMonthRecords, comparableDays);
    const previousMonthCategories = categoryCompare(previousMonthRecords, daysInMonth(previousMonth));
    const categoryComparisons = [...new Set([...thisMonthCategories.keys(), ...previousComparableCategories.keys(), ...previousMonthCategories.keys()])]
      .map((key) => ({
        name: thisMonthCategories.get(key)?.name ?? previousComparableCategories.get(key)?.name ?? previousMonthCategories.get(key)?.name ?? "Other",
        current: thisMonthCategories.get(key)?.amount ?? 0,
        previous: previousComparableCategories.get(key)?.amount ?? 0,
        previousFull: previousMonthCategories.get(key)?.amount ?? 0,
      }))
      .sort((left, right) => right.current - left.current);
    const itemTotals = new Map<string, number>();
    const comparisonRecords = thisMonthRecords.length ? thisMonthRecords : previousMonthRecords;
    comparisonRecords.forEach((record) => {
      const name = record.label.trim() || "Untitled";
      itemTotals.set(name, (itemTotals.get(name) ?? 0) + record.amount);
    });
    const topItems = [...itemTotals.entries()]
      .map(([name, amount]) => ({ name, amount }))
      .sort((left, right) => right.amount - left.amount)
      .slice(0, 6);
    const previousItemTotals = new Map<string, number>();
    previousMonthRecords.forEach((record) => {
      const name = record.label.trim() || "Untitled";
      previousItemTotals.set(name, (previousItemTotals.get(name) ?? 0) + record.amount);
    });
    const previousTopItem = [...previousItemTotals.entries()].sort((left, right) => right[1] - left[1])[0] ?? null;

    return {
      total,
      monthTotal,
      average: records.length ? total / records.length : 0,
      largest,
      months,
      monthTotals,
      topItems,
      topItemsPeriod: thisMonthRecords.length ? thisMonth : previousMonth,
      thisMonth,
      previousMonth,
      elapsedDays,
      comparableDays,
      monthEndDay,
      previousComparableTotal,
      previousMonthTotal,
      previousTopItem,
      monthChange: previousComparableTotal > 0 ? (monthTotal - previousComparableTotal) / previousComparableTotal * 100 : null,
      categoryGroups,
      groupComparisons,
      categoryComparisons,
    };
  }, [mode, records]);

  const currencyNote = `<span style="color:#8a9099">Amounts in ${currency}</span>`;
  const comparisonLabel = `${monthShort(data.previousMonth)} 1–${data.comparableDays}`;
  const monthProgress = Math.min(100, Math.round((data.elapsedDays / data.monthEndDay) * 100));
  const favorableMonthTrend = isExpense ? data.monthTotal <= data.previousComparableTotal : data.monthTotal >= data.previousComparableTotal;
  const suggestions = (() => {
    if (!data.previousComparableTotal) {
      return [{ title: "Build a useful baseline", text: `Keep recording ${isExpense ? "spending" : "income"} this month. Once a previous month has comparable records, this view will show a clearer month-to-month plan.` }];
    }
    if (isExpense) {
      const projected = data.elapsedDays ? data.monthTotal / data.elapsedDays * data.monthEndDay : 0;
      const paceText = projected > data.previousMonthTotal * 1.05
        ? `At this pace, spending may reach about ${money(projected)} versus ${money(data.previousMonthTotal)} last month.`
        : `Your current pace is close to or below last month’s total of ${money(data.previousMonthTotal)}.`;
      const discretionaryPattern = /shop|entertain|subscription|leisure|dining|restaurant|takeaway|delivery/i;
      const flexiblePattern = /transport|travel|fuel|food/i;
      const risingCategory = data.categoryComparisons
        .filter((category) => (discretionaryPattern.test(category.name) || flexiblePattern.test(category.name)) && category.previous > 0 && category.current > category.previous * 1.1)
        .sort((left, right) => (right.current - right.previous) - (left.current - left.previous))[0];
      const flexibleCategory = risingCategory
        ?? data.categoryComparisons.find((category) => discretionaryPattern.test(category.name) && category.previousFull > 0)
        ?? data.categoryComparisons.find((category) => flexiblePattern.test(category.name) && category.previousFull > 0);
      const categoryText = flexibleCategory
        ? (() => {
            const target = flexibleCategory.previousFull * 0.9;
            const remainingLimit = Math.max(0, target - flexibleCategory.current);
            const categoryChange = flexibleCategory.previous > 0
              ? (flexibleCategory.current - flexibleCategory.previous) / flexibleCategory.previous * 100
              : null;
            const name = flexibleCategory.name.toLowerCase();
            const practicalTip = /transport|travel|fuel/i.test(name)
              ? "Combine errands and check planned trips before adding optional ones."
              : /food|dining|restaurant|takeaway|delivery/i.test(name)
                ? "Plan a few meals ahead and set a limit for takeout or dining."
                : /entertain|subscription|leisure/i.test(name)
                  ? "Review optional outings or subscriptions before renewing or booking."
                  : "Try a short wait before buying nonessential items.";
            if (risingCategory) {
              return remainingLimit > 0
                ? `${flexibleCategory.name} is up ${Math.round(categoryChange ?? 0)}% from the same days last month. Keep additional ${name} spending under ${money(remainingLimit)} for the rest of this month to finish about 10% below last month’s total. ${practicalTip}`
                : `${flexibleCategory.name} is up ${Math.round(categoryChange ?? 0)}% from the same days last month, and this month has already passed a 10% reduction target. Defer optional ${name} spending where practical. ${practicalTip}`;
            }
            if (categoryChange !== null && categoryChange <= 0) {
              return remainingLimit > 0
                ? `${flexibleCategory.name} is ${Math.abs(Math.round(categoryChange))}% lower than the same days last month. Keep that progress, or set an optional cap of ${money(remainingLimit)} for the rest of this month to finish about 10% below last month. ${practicalTip}`
                : `${flexibleCategory.name} is lower than the same days last month. Keep the current pace and review optional ${name} purchases before adding more. ${practicalTip}`;
            }
            return remainingLimit > 0
              ? `If you want to reduce ${flexibleCategory.name}, set a remaining-month cap of ${money(remainingLimit)}. That would put this category about 10% below last month. ${practicalTip}`
              : `Set a lower ${flexibleCategory.name} target for next month, then review optional ${name} purchases before adding more this month. ${practicalTip}`;
          })()
        : data.groupComparisons.find((group) => group.current > 0)
          ? `Review the ${data.groupComparisons.find((group) => group.current > 0)!.name} entries below. Pick one optional purchase or activity to defer, then check the category again before month end.`
          : "Keep recording purchases, then choose one flexible category to set a limit for the rest of the month.";
      return [
        { title: "Check your month-end pace", text: paceText },
        { title: risingCategory ? `Review ${risingCategory.name}` : "Optional category goal", text: categoryText },
      ];
    }
    const topPriorSource = data.previousTopItem;
    if (data.monthTotal < data.previousComparableTotal * 0.9) {
      return [
        { title: "Check expected income timing", text: `Income recorded so far is ${money(data.previousComparableTotal - data.monthTotal)} below ${comparisonLabel}. If a regular payment is expected, check its timing and record it when received.` },
        { title: "Plan with confirmed income", text: topPriorSource ? `Your largest recorded source is ${topPriorSource[0]}. Keep essential commitments based on income that has arrived, then decide how to use any additional income.` : "Use income that has arrived to plan essential commitments, then decide how to use any additional income." },
      ];
    }
    return [
      { title: "Income is keeping pace", text: `Recorded income is ${money(data.monthTotal)} so far, compared with ${money(data.previousComparableTotal)} by the same point last month.` },
      { title: "Give extra income a purpose", text: "After essentials and planned bills, consider directing any surplus toward a savings goal or upcoming expense." },
    ];
  })();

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
    series: [{ type: "pie", name: isExpense ? "Spent" : "Received", data: data.categoryGroups.map((group) => ({ name: group.name, y: Number(group.amount.toFixed(2)) })) }],
  }), [chartHeight, data.categoryGroups, isExpense, currencyNote]);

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

      <section className={`cashflow-month-guidance ${isExpense ? "is-expense" : "is-income"}`} aria-label="Month comparison and suggestions">
        <div className="cashflow-month-check">
          <div className="cashflow-month-check-copy">
            <span>{isExpense ? "Spending so far" : "Income so far"}</span>
            <strong>{money(data.monthTotal)}</strong>
            <small>
              {data.previousComparableTotal > 0
                ? <>Compared with {money(data.previousComparableTotal)} by the same point last month</>
                : <>No matching records in the same period last month</>}
            </small>
          </div>
          <div className={`cashflow-month-delta ${favorableMonthTrend ? "is-down" : "is-up"}`}>
            {data.monthTotal <= data.previousComparableTotal ? <ArrowDownRight size={16} /> : <ArrowUpRight size={16} />}
            <b>{data.previousComparableTotal > 0 ? `${Math.abs(((data.monthTotal - data.previousComparableTotal) / data.previousComparableTotal) * 100).toFixed(0)}%` : "New"}</b>
            <span>{data.previousComparableTotal > 0 ? (data.monthTotal <= data.previousComparableTotal ? "lower" : "higher") : "baseline"}</span>
          </div>
          <div className="cashflow-month-progress" aria-label={`${monthProgress}% of the month elapsed`}>
            <div><span>{monthShort(data.thisMonth)} progress</span><b>Day {data.elapsedDays} of {data.monthEndDay}</b></div>
            <span className="cashflow-month-progress-track"><i style={{ width: `${monthProgress}%` }} /></span>
          </div>
        </div>
        <div className="cashflow-suggestions">
          <div className="cashflow-suggestions-title"><Lightbulb size={15} /><strong>Suggestions for this month</strong><span>Based on last month’s records</span></div>
          <div className="cashflow-suggestion-list">
            {suggestions.map((suggestion) => (
              <article key={suggestion.title}>
                <CheckCircle2 size={15} />
                <div><strong>{suggestion.title}</strong><p>{suggestion.text}</p></div>
              </article>
            ))}
          </div>
        </div>
      </section>

        {hasRecords ? (
          <>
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
                <h3>Category groups</h3>
                <span>Related categories combined</span>
              </div>
              <Chart highcharts={Highcharts} options={categoryOptions} />
            </article>

            <article className="cashflow-chart-card">
              <div className="cashflow-chart-head">
                <h3>Top {isExpense ? "expenses" : "sources"}</h3>
                <span>{data.topItemsPeriod === data.thisMonth ? "This month" : "Last month"}</span>
              </div>
              <Chart highcharts={Highcharts} options={topItemsOptions} />
            </article>
          </div>
          <section className="cashflow-group-breakdown" aria-label="Grouped category breakdown">
            <div className="cashflow-group-breakdown-head">
              <div><h3>Category groups</h3><p>{isExpense ? "Multi-category expenses are split evenly so totals are counted once." : "Income sources are grouped by the type of work or asset."}</p></div>
              <span>{comparisonLabel} comparison</span>
            </div>
            <div className="cashflow-group-grid">
              {data.categoryGroups.map((group, index) => {
                const comparison = data.groupComparisons.find((item) => item.name === group.name);
                const current = comparison?.current ?? 0;
                const previous = comparison?.previous ?? 0;
                const change = previous > 0 ? (current - previous) / previous * 100 : null;
                return (
                  <article className="cashflow-group-card" key={group.name}>
                    <div className="cashflow-group-card-head">
                      <span><i style={{ background: GROUP_PALETTE[index % GROUP_PALETTE.length] }} />{group.name}</span>
                      <b>{money(group.amount)}</b>
                    </div>
                    <div className="cashflow-group-compare">
                      <span>This month {money(current)}</span>
                      <span>Last month {money(previous)}</span>
                      <b className={change === null ? "neutral" : isExpense ? (change <= 0 ? "positive" : "negative") : (change >= 0 ? "positive" : "negative")}>
                        {change === null ? "—" : `${change >= 0 ? "+" : "−"}${Math.abs(change).toFixed(0)}%`}
                      </b>
                    </div>
                    <ul>{group.categories.map((category) => <li key={category.name}><span>{category.name}</span><b>{money(category.amount)}</b></li>)}</ul>
                  </article>
                );
              })}
            </div>
          </section>
          </>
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
