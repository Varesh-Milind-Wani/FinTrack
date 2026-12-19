import type Highcharts from "highcharts";

export const ECHARTS_THEME = "fintrack-black";

export const CHART_COLORS = {
  green: "#22c55e",
  red: "#ef4444",
  blue: "#4f8cff",
  cyan: "#22d3ee",
  amber: "#f59e0b",
  violet: "#8b5cf6",
  text: "#e7e9ec",
  muted: "#8a9099",
  grid: "#1b1d21",
  axis: "#24272c",
  panel: "#0b0c0e",
  border: "#2a2d33",
};

const FONT_FAMILY = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';

export const highchartsThemeOptions = {
  colors: [
    CHART_COLORS.blue,
    CHART_COLORS.green,
    CHART_COLORS.red,
    CHART_COLORS.amber,
    CHART_COLORS.violet,
    CHART_COLORS.cyan,
    "#94a3b8",
  ],
  chart: {
    backgroundColor: "transparent",
    plotBackgroundColor: "transparent",
    plotBorderWidth: 0,
    style: { fontFamily: FONT_FAMILY },
    spacing: [10, 12, 10, 12],
  },
  title: {
    style: { color: "#f4f5f7", fontSize: "14px", fontWeight: "600", fontFamily: FONT_FAMILY },
  },
  subtitle: {
    style: { color: CHART_COLORS.muted, fontSize: "11px", fontFamily: FONT_FAMILY },
  },
  credits: { enabled: false },
  lang: {
    noData: "No data recorded",
    thousandsSep: ",",
    rangeSelectorZoom: "",
    rangeSelectorFrom: "From",
    rangeSelectorTo: "To",
  },
  noData: {
    style: { color: "#6a7078", fontSize: "12px", fontWeight: "500", fontFamily: FONT_FAMILY },
  },
  exporting: {
    buttons: {
      contextButton: {
        symbolStroke: "#c8cdd4",
        symbolFill: "#c8cdd4",
        theme: {
          fill: "#111317",
          stroke: CHART_COLORS.border,
          states: {
            hover: { fill: "#181b20", style: { color: "#ffffff" } },
            select: { fill: "#181b20", style: { color: "#ffffff" } },
          },
          style: { color: "#c8cdd4" },
        },
      },
    },
    menuStyle: {
      backgroundColor: CHART_COLORS.panel,
      borderColor: CHART_COLORS.border,
      borderRadius: "8px",
      boxShadow: "none",
      padding: "4px",
    },
    menuItemStyle: {
      color: CHART_COLORS.text,
      fontSize: "11px",
      fontFamily: FONT_FAMILY,
      padding: "6px 10px",
    },
    menuItemHoverStyle: { background: "#17191d", color: "#ffffff" },
  },
  legend: {
    backgroundColor: "transparent",
    align: "left",
    verticalAlign: "top",
    itemDistance: 14,
    symbolRadius: 3,
    symbolWidth: 10,
    symbolHeight: 10,
    itemStyle: {
      color: CHART_COLORS.muted,
      fontSize: "11px",
      fontWeight: "500",
      fontFamily: FONT_FAMILY,
      cursor: "pointer",
    },
    itemHoverStyle: { color: "#ffffff" },
    itemHiddenStyle: { color: "#4a4f57" },
  },
  tooltip: {
    backgroundColor: "rgba(11, 12, 14, 0.96)",
    borderColor: CHART_COLORS.border,
    borderRadius: 8,
    borderWidth: 1,
    padding: 10,
    shadow: false,
    useHTML: true,
    style: {
      color: CHART_COLORS.text,
      fontSize: "11px",
      fontFamily: FONT_FAMILY,
    },
    headerFormat:
      '<span style="color:#8a9099;font-size:10px;font-weight:600;letter-spacing:.04em">{point.key}</span><br/>',
    pointFormat:
      '<span style="color:{point.color}">●</span> <span style="color:#9aa0a8">{series.name}:</span> <b style="color:#ffffff">{point.y:,.2f}</b><br/>',
  },
  xAxis: {
    lineColor: CHART_COLORS.axis,
    tickColor: CHART_COLORS.axis,
    tickLength: 3,
    gridLineColor: CHART_COLORS.grid,
    gridLineDashStyle: "Dot",
    minorGridLineColor: "#15171b",
    minorTickColor: CHART_COLORS.axis,
    labels: { style: { color: CHART_COLORS.muted, fontSize: "10px", fontFamily: FONT_FAMILY } },
    title: {
      style: { color: CHART_COLORS.muted, fontSize: "10px", fontWeight: "500", fontFamily: FONT_FAMILY },
    },
    crosshair: { width: 1, color: "rgba(255,255,255,0.22)", dashStyle: "Dash" },
  },
  yAxis: {
    lineColor: CHART_COLORS.axis,
    tickColor: CHART_COLORS.axis,
    tickLength: 3,
    gridLineColor: CHART_COLORS.grid,
    gridLineDashStyle: "Dot",
    minorGridLineColor: "#15171b",
    minorTickColor: CHART_COLORS.axis,
    labels: { style: { color: CHART_COLORS.muted, fontSize: "10px", fontFamily: FONT_FAMILY } },
    title: {
      style: { color: CHART_COLORS.muted, fontSize: "10px", fontWeight: "500", fontFamily: FONT_FAMILY },
    },
    stackLabels: {
      style: { color: "#c8cdd4", fontSize: "10px", fontWeight: "600", textOutline: "none" },
    },
  },
  plotOptions: {
    series: {
      animation: { duration: 420, easing: "easeOutQuart" },
      turboThreshold: 3000,
      marker: { radius: 3, states: { hover: { enabled: true, radius: 5 } } },
      dataLabels: {
        style: {
          color: CHART_COLORS.text,
          fontSize: "11px",
          fontWeight: "600",
          textOutline: "none",
          fontFamily: FONT_FAMILY,
        },
      },
      states: { inactive: { opacity: 0.35 } },
    },
    line: { lineWidth: 2, states: { hover: { lineWidthPlus: 1 } } },
    spline: { lineWidth: 2, marker: { enabled: false } },
    area: { fillOpacity: 0.16, lineWidth: 2 },
    areaspline: { fillOpacity: 0.16, lineWidth: 2, marker: { enabled: false } },
    column: { borderWidth: 0, borderRadius: 3, groupPadding: 0.18, pointPadding: 0.08 },
    bar: { borderWidth: 0, borderRadius: 3 },
    pie: {
      borderColor: CHART_COLORS.panel,
      borderWidth: 2,
      dataLabels: {
        connectorColor: "#3a3f47",
        style: { color: "#c8cdd4", fontSize: "11px", fontWeight: "500", textOutline: "none" },
      },
    },
    candlestick: {
      color: CHART_COLORS.red,
      upColor: CHART_COLORS.green,
      lineColor: CHART_COLORS.red,
      upLineColor: CHART_COLORS.green,
      lineWidth: 1.2,
    },
    scatter: { marker: { radius: 4 }, states: { hover: { enabled: true } } },
  },
} as Highcharts.Options;

export const echartsTheme: Record<string, unknown> = {
  color: [
    CHART_COLORS.blue,
    CHART_COLORS.green,
    CHART_COLORS.red,
    CHART_COLORS.amber,
    CHART_COLORS.violet,
    CHART_COLORS.cyan,
    "#94a3b8",
  ],
  backgroundColor: "transparent",
  textStyle: { fontFamily: FONT_FAMILY, color: CHART_COLORS.text },
  title: { textStyle: { color: "#f4f5f7", fontWeight: 600 } },
  legend: {
    textStyle: { color: "#aab3bf", fontSize: 11 },
    pageTextStyle: { color: "#aab3bf" },
    inactiveColor: "#4a4f57",
  },
  tooltip: {
    backgroundColor: "rgba(11, 12, 14, 0.96)",
    borderColor: CHART_COLORS.border,
    borderWidth: 1,
    padding: [8, 10],
    textStyle: { color: CHART_COLORS.text, fontSize: 11 },
    extraCssText: "border-radius:8px;box-shadow:none;",
    axisPointer: {
      lineStyle: { color: "#3a3f47" },
      crossStyle: { color: "#3a3f47" },
      shadowStyle: { color: "rgba(255,255,255,0.04)" },
    },
  },
  categoryAxis: {
    axisLine: { lineStyle: { color: CHART_COLORS.axis } },
    axisTick: { lineStyle: { color: CHART_COLORS.axis } },
    axisLabel: { color: CHART_COLORS.muted, fontSize: 10 },
    splitLine: { lineStyle: { color: CHART_COLORS.grid } },
  },
  valueAxis: {
    axisLine: { lineStyle: { color: CHART_COLORS.axis } },
    axisTick: { lineStyle: { color: CHART_COLORS.axis } },
    axisLabel: { color: CHART_COLORS.muted, fontSize: 10 },
    splitLine: { lineStyle: { color: CHART_COLORS.grid } },
  },
  timeAxis: {
    axisLine: { lineStyle: { color: CHART_COLORS.axis } },
    axisLabel: { color: CHART_COLORS.muted, fontSize: 10 },
    splitLine: { lineStyle: { color: CHART_COLORS.grid } },
  },
  line: { symbol: "circle", symbolSize: 5, lineStyle: { width: 2 } },
  bar: { itemStyle: { barBorderRadius: [3, 3, 0, 0] } },
  pie: {
    itemStyle: { borderColor: CHART_COLORS.panel, borderWidth: 2 },
    label: { color: "#c8cdd4" },
    labelLine: { lineStyle: { color: "#3a3f47" } },
  },
};
