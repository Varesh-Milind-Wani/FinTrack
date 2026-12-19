import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import { Activity, ArrowUpRight, CalendarDays, ChartCandlestick, ChevronDown, ChevronLeft, ChevronRight, Copy, Eye, EyeOff, LineChart, Lock, Magnet, Minus, MousePointer2, MoveUpRight, Palette, Pencil, Percent, Plus, RotateCcw, Ruler, Scale, SeparatorVertical, SlidersHorizontal, Square, Trash2, TrendingUp, Type, Undo2, Unlock, X } from "lucide-react";
import Highcharts from "highcharts";
import HighchartsStock from "highcharts/highstock";
import "highcharts/modules/accessibility";
import HighchartsReact from "highcharts-react-official";
import * as echarts from "echarts";
import { ECHARTS_THEME, echartsTheme, highchartsThemeOptions } from "../utils/chartTheme";

Highcharts.setOptions(highchartsThemeOptions);
echarts.registerTheme(ECHARTS_THEME, echartsTheme);
import type { HighchartsReactRefObject } from "highcharts-react-official";
import ReactECharts from "echarts-for-react";
import type { EChartsInstance } from "echarts-for-react";
import { usePersistentState } from "../hooks/usePersistentState";
import { CHART_TIMEFRAME_OPTIONS, getTimeframeCandleWindow, splitDailyCandlesByTimeframe, type ChartTimeframe } from "../utils/candleGrouping";
import { formatCurrency } from "../utils/money";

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

const chartRangeOptions = [
  { type: "day", count: 1, label: "1 day" },
  { type: "week", count: 1, label: "1 week" },
  { type: "month", count: 1, label: "1 month" },
  { type: "month", count: 3, label: "3 months" },
  { type: "month", count: 6, label: "6 months" },
  { type: "year", count: 1, label: "1 year" },
  { type: "year", count: 3, label: "3 years" },
  { type: "year", count: 5, label: "5 years" },
  { type: "year", count: 10, label: "10 years" },
  { type: "all", count: 0, label: "All" },
] as const;

const applyChartRange = (chart: Highcharts.Chart | undefined, index: number) => {
  if (!chart) return;

  const stockRangeSelector = (chart as Highcharts.Chart & {
    rangeSelector?: { clickButton: (buttonIndex: number) => void };
  }).rangeSelector;
  if (stockRangeSelector) {
    stockRangeSelector.clickButton(index);
    return;
  }

  const axis = chart.xAxis[0] as (Highcharts.Axis & { dataMin?: number; dataMax?: number }) | undefined;
  if (!axis || typeof axis.dataMin !== "number" || typeof axis.dataMax !== "number") return;

  const range = chartRangeOptions[index];
  if (!range || range.type === "all") {
    axis.setExtremes(undefined, undefined);
    return;
  }

  const max = axis.dataMax;
  const minDate = new Date(max);
  if (range.type === "day") minDate.setDate(minDate.getDate() - range.count);
  if (range.type === "week") minDate.setDate(minDate.getDate() - range.count * 7);
  if (range.type === "month") minDate.setMonth(minDate.getMonth() - range.count);
  if (range.type === "year") minDate.setFullYear(minDate.getFullYear() - range.count);
  axis.setExtremes(Math.max(axis.dataMin, minDate.getTime()), max);
};

const getEchartsRangeStart = (option: Record<string, unknown>, index: number) => {
  const range = chartRangeOptions[index];
  if (!range || range.type === "all") return 0;

  const series = Array.isArray(option.series) ? option.series : [];
  const values = series.flatMap((entry) => {
    const data = entry && typeof entry === "object" && "data" in entry
      ? (entry as { data?: unknown }).data
      : undefined;
    return Array.isArray(data) ? data : [];
  }).map((point) => {
    const value = Array.isArray(point) ? point[0] : point;
    const timestamp = value instanceof Date
      ? value.getTime()
      : typeof value === "number"
        ? value
        : /^\d+(?:\.\d+)?$/.test(String(value))
          ? Number(value)
          : new Date(String(value)).getTime();
    return Number.isFinite(timestamp) ? timestamp : null;
  }).filter((value): value is number => value !== null).sort((a, b) => a - b);

  if (values.length < 2) return 0;
  const max = values[values.length - 1];
  const min = new Date(max);
  if (range.type === "day") min.setDate(min.getDate() - range.count);
  if (range.type === "week") min.setDate(min.getDate() - range.count * 7);
  if (range.type === "month") min.setMonth(min.getMonth() - range.count);
  if (range.type === "year") min.setFullYear(min.getFullYear() - range.count);
  return Math.max(0, Math.min(100, ((min.getTime() - values[0]) / (max - values[0])) * 100));
};

type ChartKind = "highcharts" | "stock" | "echarts";
type ChartMode = "classic" | "candlestick";
type CandleReadout = { x: number; start: number; end: number; open: number; low: number; high: number; close: number };
type DrawingTool = "select" | "trendline" | "ray" | "arrow" | "channel" | "rectangle" | "horizontal" | "vertical" | "measure" | "position" | "fibonacci" | "brush" | "text";
type DrawingLineStyle = "solid" | "dashed" | "dotted";
type ChartDrawing = {
  id: string;
  tool: Exclude<DrawingTool, "select">;
  start: { x: number; y: number };
  end: { x: number; y: number };
  stopY?: number;
  points?: Array<{ x: number; y: number }>;
  color: string;
  width: number;
  style?: DrawingLineStyle;
  text?: string;
  locked?: boolean;
};
type IndicatorType = "ema" | "sma" | "wma" | "bb" | "vwap";
type ChartIndicator = {
  id: string;
  type: IndicatorType;
  period: number;
  stdDev?: number;
  color: string;
  visible: boolean;
};
const MAX_ACTIVE_INDICATORS = 4;
const INDICATOR_LABELS: Record<IndicatorType, string> = {
  ema: "EMA",
  sma: "SMA",
  wma: "WMA",
  bb: "Bollinger Bands",
  vwap: "Session Avg (VWAP)",
};
type DrawingHandle = { x: number; y: number; mode: "start" | "end" | "start-x-end-y" | "end-x-start-y" | "level" | "vertical-x" | "stop-y" };
type DrawingDrag = { id: string; original: ChartDrawing; pointerStart: { x: number; y: number }; mode: DrawingHandle["mode"] | "move" };
const FIB_RETRACEMENT_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;

const DRAWING_TOOL_LABELS: Record<Exclude<DrawingTool, "select">, string> = {
  trendline: "Trend line",
  ray: "Ray",
  arrow: "Arrow",
  channel: "Parallel channel",
  rectangle: "Rectangle",
  horizontal: "Horizontal line",
  vertical: "Vertical line",
  measure: "Measure",
  position: "Risk / Reward",
  fibonacci: "Fib retracement",
  brush: "Freehand brush",
  text: "Text note",
};

const getDashArray = (style: DrawingLineStyle | undefined, width: number): string | undefined => {
  if (style === "dashed") return `${Math.max(6, width * 3)},${Math.max(4, width * 2)}`;
  if (style === "dotted") return `${Math.max(1, width)},${Math.max(3, width * 2)}`;
  return undefined;
};

const isChartDrawing = (value: unknown): value is ChartDrawing => {
  if (!value || typeof value !== "object") return false;
  const drawing = value as Partial<ChartDrawing>;
  const pointIsValid = (point: unknown) => Boolean(point && typeof point === "object"
    && Number.isFinite((point as { x?: unknown }).x) && Number.isFinite((point as { y?: unknown }).y));
  const validTool = drawing.tool === "trendline"
    || drawing.tool === "ray"
    || drawing.tool === "arrow"
    || drawing.tool === "channel"
    || drawing.tool === "rectangle"
    || drawing.tool === "horizontal"
    || drawing.tool === "vertical"
    || drawing.tool === "measure"
    || drawing.tool === "position"
    || drawing.tool === "fibonacci"
    || drawing.tool === "brush"
    || drawing.tool === "text";
  const validStyle = drawing.style === undefined || drawing.style === "solid" || drawing.style === "dashed" || drawing.style === "dotted";
  return typeof drawing.id === "string"
    && validTool
    && validStyle
    && pointIsValid(drawing.start) && pointIsValid(drawing.end)
    && typeof drawing.color === "string" && /^#[\da-f]{6}$/i.test(drawing.color)
    && typeof drawing.width === "number" && drawing.width >= 1 && drawing.width <= 4;
};

const extractClosePoints = (series: readonly unknown[] | undefined): Array<[number, number]> => {
  const first = Array.isArray(series) ? series[0] : undefined;
  if (!first || typeof first !== "object" || !("data" in first) || !Array.isArray(first.data)) return [];
  const points: Array<[number, number]> = [];
  for (const raw of first.data) {
    if (Array.isArray(raw)) {
      const x = Number(raw[0]);
      const y = raw.length >= 5 ? Number(raw[4]) : Number(raw[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) points.push([x, y]);
    } else if (raw && typeof raw === "object") {
      const obj = raw as { x?: unknown; y?: unknown; close?: unknown };
      const x = Number(obj.x);
      const y = Number(obj.close ?? obj.y);
      if (Number.isFinite(x) && Number.isFinite(y)) points.push([x, y]);
    }
  }
  return points.sort((a, b) => a[0] - b[0]);
};

const computeIndicatorSeriesData = (points: Array<[number, number]>, indicator: ChartIndicator) => {
  if (!points.length) return { primary: [] as Array<[number, number]>, upper: [] as Array<[number, number]>, lower: [] as Array<[number, number]> };
  const period = Math.max(2, Math.min(200, Math.round(indicator.period || 20)));
  const primary: Array<[number, number]> = [];
  const upper: Array<[number, number]> = [];
  const lower: Array<[number, number]> = [];

  if (indicator.type === "ema") {
    const k = 2 / (period + 1);
    let ema = points[0][1];
    points.forEach(([x, close], idx) => {
      ema = idx === 0 ? close : close * k + ema * (1 - k);
      primary.push([x, Number(ema.toFixed(2))]);
    });
  } else if (indicator.type === "sma") {
    let sum = 0;
    points.forEach(([x, close], idx) => {
      sum += close;
      if (idx >= period) sum -= points[idx - period][1];
      const count = Math.min(idx + 1, period);
      primary.push([x, Number((sum / count).toFixed(2))]);
    });
  } else if (indicator.type === "wma") {
    points.forEach(([x], idx) => {
      const start = Math.max(0, idx - period + 1);
      let weightedSum = 0;
      let weightTotal = 0;
      for (let i = start; i <= idx; i++) {
        const w = i - start + 1;
        weightedSum += points[i][1] * w;
        weightTotal += w;
      }
      primary.push([x, Number((weightedSum / Math.max(1, weightTotal)).toFixed(2))]);
    });
  } else if (indicator.type === "bb") {
    const mult = indicator.stdDev ?? 2;
    points.forEach(([x], idx) => {
      const start = Math.max(0, idx - period + 1);
      const slice = points.slice(start, idx + 1).map((p) => p[1]);
      const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
      const variance = slice.reduce((a, b) => a + (b - mean) ** 2, 0) / slice.length;
      const std = Math.sqrt(variance);
      primary.push([x, Number(mean.toFixed(2))]);
      upper.push([x, Number((mean + mult * std).toFixed(2))]);
      lower.push([x, Number((mean - mult * std).toFixed(2))]);
    });
  } else if (indicator.type === "vwap") {
    let running = 0;
    points.forEach(([x, close], idx) => {
      running += close;
      primary.push([x, Number((running / (idx + 1)).toFixed(2))]);
    });
  }
  return { primary, upper, lower };
};

const getCandleReadout = (
  point?: Highcharts.Point,
  timeframe: ChartTimeframe = "1d",
  intradayTimestamps?: readonly number[],
): CandleReadout | null => {
  if (!point) return null;
  const candle = point as Highcharts.Point & { open?: number; low?: number; high?: number; close?: number };
  if (![point.x, candle.open, candle.low, candle.high, candle.close].every((value) => typeof value === "number" && Number.isFinite(value))) return null;
  const rawX = point.x as number;
  const realTs = timeframe !== "1d" && intradayTimestamps
    ? (intradayTimestamps[Math.round(rawX)] ?? rawX)
    : rawX;
  const window = getTimeframeCandleWindow(realTs, timeframe);
  return { x: realTs, ...window, open: candle.open as number, low: candle.low as number, high: candle.high as number, close: candle.close as number };
};
const formatCandleTime = (timestamp: number) => new Date(timestamp).toLocaleString("en-IN", {
  day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
});

interface Props {
  open: boolean;
  currency?: string;
  title: string;
  subtitle: string;
  kind: ChartKind;
  highchartsOptions?: Highcharts.Options;
  stockOptions?: Highcharts.Options;
  defaultChartMode?: ChartMode;
  drawingStorageKey?: string;
  echartsOption?: Record<string, unknown>;
  timeInOutcome?: { profitPercent: number; lossPercent: number; profitDays: number; lossDays: number; totalDays: number };
  onClose: () => void;
}

const ChartFullscreenModal = ({
  open,
  currency = "INR",
  title,
  subtitle,
  kind,
  highchartsOptions,
  stockOptions,
  defaultChartMode = "classic",
  drawingStorageKey: drawingScope,
  echartsOption,
  timeInOutcome,
  onClose,
}: Props) => {
  const chartRef = useRef<HighchartsReactRefObject>(null);
  const intradayTimestampsRef = useRef<number[]>([]);
  const echartsHostRef = useRef<HTMLDivElement>(null);
  const echartsInstanceRef = useRef<EChartsInstance | null>(null);
  const [rangeSelection, setRangeSelection] = usePersistentState("charts.fullscreenRange", 9);
  const [timeframe, setTimeframe] = usePersistentState<ChartTimeframe>("charts.fullscreenTimeframe", "1d");
  const [chartMode, setChartMode] =
    useState<ChartMode>(defaultChartMode);
  const [compactChartViewport, setCompactChartViewport] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(max-width: 540px)").matches
  );
  const [candleReadout, setCandleReadout] = useState<CandleReadout | null>(null);
  const [candleReadoutExpanded, setCandleReadoutExpanded] = useState(true);
  const drawingStorageKey = `charts.drawings.${drawingScope ?? title}`;
  useEffect(() => { setCandleReadoutExpanded(true); }, [open, title]);
  const [drawings, setDrawings] = usePersistentState<ChartDrawing[]>(drawingStorageKey, []);
  const [drawingTool, setDrawingTool] = useState<DrawingTool>("select");
  const [drawingColor, setDrawingColor] = useState("#ef476f");
  const [drawingWidth, setDrawingWidth] = useState(2);
  const [drawingLineStyle, setDrawingLineStyle] = useState<DrawingLineStyle>("solid");
  const [snapToOhlc, setSnapToOhlc] = useState(false);
  const [drawingsVisible, setDrawingsVisible] = useState(true);
  const [indicators, setIndicators] = usePersistentState<ChartIndicator[]>(`charts.indicators.${drawingScope ?? title}`, []);
  const [candleColors, setCandleColors] = usePersistentState<{ up: string; down: string }>(`charts.candleColors.${drawingScope ?? title}`, { up: "#00c896", down: "#7c3aed" });
  const [candleColorsOpen, setCandleColorsOpen] = useState(false);
  const [indicatorsModalOpen, setIndicatorsModalOpen] = useState(false);
  const [goToOpen, setGoToOpen] = useState(false);
  const [goToTab, setGoToTab] = useState<"date" | "range">("date");
  const [goToDate, setGoToDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [goToTime, setGoToTime] = useState("09:15");
  const [goToMonthCursor, setGoToMonthCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [goToFromDate, setGoToFromDate] = useState("");
  const [goToToDate, setGoToToDate] = useState("");
  const [newIndicatorType, setNewIndicatorType] = useState<IndicatorType>("ema");
  const [newIndicatorPeriod, setNewIndicatorPeriod] = useState(20);
  const [newIndicatorColor, setNewIndicatorColor] = useState("#22d3ee");
  const [drawingPreview, setDrawingPreview] = useState<ChartDrawing | null>(null);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [pendingTextPoint, setPendingTextPoint] = useState<{ x: number; y: number; existingId?: string } | null>(null);
  const [pendingTextValue, setPendingTextValue] = useState("");
  const safeIndicators = useMemo(() => (Array.isArray(indicators) ? indicators.slice(0, MAX_ACTIVE_INDICATORS) : []), [indicators]);
  const safeDrawings = useMemo(() => Array.isArray(drawings) ? drawings.filter(isChartDrawing) : [], [drawings]);
  const selectedDrawing = useMemo(() => safeDrawings.find((d) => d.id === selectedDrawingId) ?? null, [safeDrawings, selectedDrawingId]);
  const safeDrawingPreview = isChartDrawing(drawingPreview) ? drawingPreview : null;
  const drawingsRef = useRef(drawings);
  const drawingPreviewRef = useRef(safeDrawingPreview);
  const drawingToolRef = useRef(drawingTool);
  const drawingColorRef = useRef(drawingColor);
  const drawingWidthRef = useRef(drawingWidth);
  const drawingLineStyleRef = useRef(drawingLineStyle);
  const snapToOhlcRef = useRef(snapToOhlc);
  const drawingsVisibleRef = useRef(drawingsVisible);
  const selectedDrawingIdRef = useRef(selectedDrawingId);
  const undoStackRef = useRef<ChartDrawing[][]>([]);
  drawingsRef.current = safeDrawings;
  drawingPreviewRef.current = safeDrawingPreview;
  drawingToolRef.current = drawingTool;
  drawingColorRef.current = drawingColor;
  drawingWidthRef.current = drawingWidth;
  drawingLineStyleRef.current = drawingLineStyle;
  snapToOhlcRef.current = snapToOhlc;
  drawingsVisibleRef.current = drawingsVisible;
  selectedDrawingIdRef.current = selectedDrawingId;
  const getLiveEchartsInstance = useCallback(() => {
    const instance = echartsInstanceRef.current;
    if (!instance) return null;
    if (instance.isDisposed()) {
      if (echartsInstanceRef.current === instance) echartsInstanceRef.current = null;
      return null;
    }
    return instance;
  }, []);

  useEffect(() => {
    if (!Array.isArray(drawings) || safeDrawings.length !== drawings.length) setDrawings(safeDrawings);
  }, [drawings, safeDrawings, setDrawings]);
  const commitDrawings = useCallback((next: ChartDrawing[]) => {
    undoStackRef.current.push([...drawingsRef.current]);
    if (undoStackRef.current.length > 100) undoStackRef.current.shift();
    setDrawings(next);
  }, [setDrawings]);
  const undoDrawingChange = useCallback(() => {
    const previous = undoStackRef.current.pop();
    if (!previous) return;
    setDrawings(previous);
    if (selectedDrawingIdRef.current && !previous.some((drawing) => drawing.id === selectedDrawingIdRef.current)) {
      setSelectedDrawingId(null);
    }
  }, [setDrawings]);
  const deleteSelectedDrawing = useCallback(() => {
    const selectedId = selectedDrawingIdRef.current;
    if (!selectedId) return;
    const next = drawingsRef.current.filter((drawing) => drawing.id !== selectedId);
    if (next.length !== drawingsRef.current.length) commitDrawings(next);
    selectedDrawingIdRef.current = null;
    setSelectedDrawingId(null);
  }, [commitDrawings]);
  const updateSelectedDrawing = useCallback((patch: Partial<Pick<ChartDrawing, "color" | "width" | "style" | "text" | "locked">>) => {
    const selectedId = selectedDrawingIdRef.current;
    if (!selectedId) return;
    const next = drawingsRef.current.map((drawing) => drawing.id === selectedId ? { ...drawing, ...patch } : drawing);
    commitDrawings(next);
  }, [commitDrawings]);
  const addIndicator = useCallback((type: IndicatorType, period: number, color: string) => {
    if (safeIndicators.length >= MAX_ACTIVE_INDICATORS) return;
    const next: ChartIndicator = {
      id: `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      period: Math.max(2, Math.min(200, Math.round(period || 20))),
      stdDev: type === "bb" ? 2 : undefined,
      color,
      visible: true,
    };
    setIndicators([...safeIndicators, next]);
  }, [safeIndicators, setIndicators]);
  const updateIndicator = useCallback((id: string, patch: Partial<ChartIndicator>) => {
    setIndicators(safeIndicators.map((ind) => ind.id === id ? { ...ind, ...patch } : ind));
  }, [safeIndicators, setIndicators]);
  const removeIndicator = useCallback((id: string) => {
    setIndicators(safeIndicators.filter((ind) => ind.id !== id));
  }, [safeIndicators, setIndicators]);
  const duplicateSelectedDrawing = useCallback(() => {
    const selectedId = selectedDrawingIdRef.current;
    if (!selectedId) return;
    const target = drawingsRef.current.find((drawing) => drawing.id === selectedId);
    if (!target) return;
    const yOffset = Math.abs(target.end.y - target.start.y) * 0.12 || Math.max(10, Math.abs(target.start.y) * 0.02);
    const copy: ChartDrawing = {
      ...target,
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      start: { x: target.start.x, y: target.start.y + yOffset },
      end: { x: target.end.x, y: target.end.y + yOffset },
    };
    commitDrawings([...drawingsRef.current, copy]);
    selectedDrawingIdRef.current = copy.id;
    setSelectedDrawingId(copy.id);
  }, [commitDrawings]);
  const removeDrawingById = useCallback((id: string) => {
    const next = drawingsRef.current.filter((drawing) => drawing.id !== id);
    if (next.length !== drawingsRef.current.length) commitDrawings(next);
    if (selectedDrawingIdRef.current === id) {
      selectedDrawingIdRef.current = null;
      setSelectedDrawingId(null);
    }
  }, [commitDrawings]);
  const savePendingTextNote = useCallback(() => {
    if (!pendingTextPoint) return;
    const trimmed = pendingTextValue.trim();
    if (trimmed) {
      if (pendingTextPoint.existingId) {
        commitDrawings(drawingsRef.current.map((drawing) => drawing.id === pendingTextPoint.existingId ? { ...drawing, text: trimmed } : drawing));
      } else {
        const note: ChartDrawing = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          tool: "text",
          start: { x: pendingTextPoint.x, y: pendingTextPoint.y },
          end: { x: pendingTextPoint.x, y: pendingTextPoint.y },
          color: drawingColorRef.current,
          width: drawingWidthRef.current,
          text: trimmed,
        };
        commitDrawings([...drawingsRef.current, note]);
        selectedDrawingIdRef.current = note.id;
        setSelectedDrawingId(note.id);
        drawingToolRef.current = "select";
        setDrawingTool("select");
      }
    }
    setPendingTextPoint(null);
    setPendingTextValue("");
  }, [commitDrawings, pendingTextPoint, pendingTextValue]);
  useEffect(() => {
    if (!open || chartMode !== "candlestick") return;
    const handleDrawingKeys = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const activeElement = document.activeElement;
      const isEditable = (element: Element | null) => Boolean(element?.closest("input, textarea, select, [contenteditable='true'], [role='textbox']"));
      if (isEditable(target) || isEditable(activeElement instanceof Element ? activeElement : null)) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        event.stopPropagation();
        undoDrawingChange();
      } else if ((event.key === "Delete" || event.key === "Backspace") && selectedDrawingIdRef.current) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        deleteSelectedDrawing();
      }
    };
    // Capture the key before chart/canvas handlers can consume it.
    document.addEventListener("keydown", handleDrawingKeys, true);
    return () => document.removeEventListener("keydown", handleDrawingKeys, true);
  }, [chartMode, deleteSelectedDrawing, open, undoDrawingChange]);
  const closeModal = useCallback(() => {
    // Reveal the underlying page immediately. Chart teardown can take a frame,
    // and a stale fullscreen backdrop must never leave the app looking blank.
    const overlay = document.querySelector<HTMLElement>(".chart-fullscreen-overlay");
    if (overlay) overlay.style.display = "none";
    document.body.style.removeProperty("overflow");
    onClose();
    window.requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
  }, [onClose]);

  useEffect(() => {
    if (open) {
      setChartMode(defaultChartMode);
      setDrawingTool("select");
    }
  }, [defaultChartMode, open, title]);

  useEffect(() => {
    if (!open || chartMode !== "candlestick") return;
    const chart = chartRef.current?.chart;
    if (!chart?.container || !chart.xAxis[0] || !chart.yAxis[0]) return;

    const chartContainer = chart.container;
    const renderer = chart.renderer;
    let group: Highcharts.SVGElement | null = null;
    const renderDrawings = () => {
      if (!chart.container?.isConnected || !chart.renderer.box || !chart.xAxis[0] || !chart.yAxis[0]) return;
      group?.destroy();
      if (!drawingsVisibleRef.current) return;
      group = renderer.g("user-chart-drawings").attr({ zIndex: 7 }).add();
      const allDrawings = drawingPreviewRef.current
        ? [...drawingsRef.current.filter((drawing) => drawing.id !== drawingPreviewRef.current?.id), drawingPreviewRef.current]
        : drawingsRef.current;
      allDrawings.forEach((drawing) => {
        if (!isChartDrawing(drawing)) return;
        const selected = drawing.id === selectedDrawingIdRef.current;
        const x1 = chart.xAxis[0].toPixels(drawing.start.x);
        const y1 = chart.yAxis[0].toPixels(drawing.start.y);
        const x2 = drawing.tool === "vertical" ? x1 : chart.xAxis[0].toPixels(drawing.end.x);
        const y2 = drawing.tool === "horizontal" ? y1 : chart.yAxis[0].toPixels(drawing.end.y);
        const dashArray = getDashArray(drawing.style, drawing.width);
        const attrs = {
          stroke: selected ? "#60a5fa" : drawing.color,
          "stroke-width": selected ? drawing.width + 1 : drawing.width,
          "stroke-linecap": "round" as const,
          "stroke-linejoin": "round" as const,
          ...(dashArray ? { "stroke-dasharray": dashArray } : {}),
        };
        if (drawing.tool === "rectangle") {
          const left = Math.min(x1, x2);
          const right = Math.max(x1, x2);
          const top = Math.min(y1, y2);
          const bottom = Math.max(y1, y2);
          renderer.rect(left, top, Math.max(1, right - left), Math.max(1, bottom - top), 2)
            .attr({ ...attrs, fill: Highcharts.color(drawing.color).setOpacity(0.12).get(), "fill-opacity": 1 })
            .add(group!);
          renderer.path([["M", left, (top + bottom) / 2], ["L", right, (top + bottom) / 2]])
            .attr({ stroke: selected ? "#93c5fd" : drawing.color, "stroke-width": Math.max(1, drawing.width - 0.5), "stroke-dasharray": "2,4", "stroke-linecap": "round", opacity: 0.9 })
            .add(group!);
        } else if (drawing.tool === "vertical") {
          renderer.path([["M", x1, chart.plotTop], ["L", x1, chart.plotTop + chart.plotHeight]])
            .attr(attrs)
            .add(group!);
          const dateLabel = new Date(drawing.start.x).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
          renderer.label(dateLabel, x1 - 24, chart.plotTop + 4, "rect")
            .attr({ fill: "rgba(11, 17, 32, .92)", stroke: selected ? "#60a5fa" : drawing.color, "stroke-width": 1, padding: 3, r: 4, zIndex: 9 })
            .css({ color: "#e8edf7", fontSize: "9px", fontWeight: "700" })
            .add(group!);
        } else if (drawing.tool === "horizontal") {
          renderer.path([["M", chart.plotLeft, y1], ["L", chart.plotLeft + chart.plotWidth, y1]])
            .attr(attrs)
            .add(group!);
          renderer.label(formatCurrency(drawing.start.y, currency), chart.plotLeft + chart.plotWidth - 78, y1 - 11, "rect")
            .attr({ fill: "rgba(11, 17, 32, .92)", stroke: selected ? "#60a5fa" : drawing.color, "stroke-width": 1, padding: 3, r: 4, zIndex: 9 })
            .css({ color: "#e8edf7", fontSize: "9px", fontWeight: "700" })
            .add(group!);
        } else if (drawing.tool === "text") {
          const text = drawing.text || "Note";
          renderer.label(text, x1, y1, "callout")
            .attr({
              fill: "rgba(11, 17, 32, .94)",
              stroke: selected ? "#60a5fa" : drawing.color,
              "stroke-width": selected ? 2 : 1.2,
              padding: 6,
              r: 6,
              zIndex: 9,
            })
            .css({ color: "#f1f5f9", fontSize: "10px", fontWeight: "600" })
            .add(group!);
        } else if (drawing.tool === "ray") {
          const dx = x2 - x1;
          const dy = y2 - y1;
          const endX = chart.plotLeft + chart.plotWidth;
          const targetX = dx > 0.5 ? endX : dx < -0.5 ? chart.plotLeft : x2;
          const targetY = Math.abs(dx) > 0.5 ? y1 + (dy / dx) * (targetX - x1) : y2;
          renderer.path([["M", x1, y1], ["L", targetX, targetY]])
            .attr(attrs)
            .add(group!);
        } else if (drawing.tool === "arrow") {
          renderer.path([["M", x1, y1], ["L", x2, y2]])
            .attr(attrs)
            .add(group!);
          const angle = Math.atan2(y2 - y1, x2 - x1);
          const headLen = Math.max(10, drawing.width * 4);
          const hx1 = x2 - headLen * Math.cos(angle - Math.PI / 6);
          const hy1 = y2 - headLen * Math.sin(angle - Math.PI / 6);
          const hx2 = x2 - headLen * Math.cos(angle + Math.PI / 6);
          const hy2 = y2 - headLen * Math.sin(angle + Math.PI / 6);
          renderer.path([["M", hx1, hy1], ["L", x2, y2], ["L", hx2, hy2]])
            .attr({ ...attrs, "stroke-dasharray": undefined })
            .add(group!);
        } else if (drawing.tool === "brush" && drawing.points?.length) {
          const pathData = drawing.points.map((pt, idx) => [idx === 0 ? "M" : "L", chart.xAxis[0].toPixels(pt.x), chart.yAxis[0].toPixels(pt.y)] as [string, number, number]);
          renderer.path(pathData as unknown as Highcharts.SVGPathArray)
            .attr(attrs)
            .add(group!);
        } else if (drawing.tool === "channel") {
          const offsetPx = 38;
          renderer.path([["M", x1, y1], ["L", x2, y2]])
            .attr(attrs)
            .add(group!);
          renderer.path([["M", x1, y1 - offsetPx], ["L", x2, y2 - offsetPx]])
            .attr({ ...attrs, opacity: 0.8 })
            .add(group!);
          renderer.path([["M", x1, y1 - offsetPx / 2], ["L", x2, y2 - offsetPx / 2]])
            .attr({ stroke: selected ? "#93c5fd" : drawing.color, "stroke-width": 1, "stroke-dasharray": "3,4", opacity: 0.7 })
            .add(group!);
          renderer.path([["M", x1, y1], ["L", x2, y2], ["L", x2, y2 - offsetPx], ["L", x1, y1 - offsetPx], ["Z"]])
            .attr({ fill: Highcharts.color(drawing.color).setOpacity(0.1).get(), stroke: "none" })
            .add(group!);
        } else if (drawing.tool === "position") {
          const left = Math.min(x1, x2);
          const right = Math.max(x1, x2);
          const w = Math.max(24, right - left);
          const entryPrice = drawing.start.y;
          const targetPrice = drawing.end.y;
          const defaultStop = targetPrice >= entryPrice
            ? entryPrice - Math.abs(targetPrice - entryPrice) * 0.5
            : entryPrice + Math.abs(targetPrice - entryPrice) * 0.5;
          const stopPrice = typeof drawing.stopY === "number" && Number.isFinite(drawing.stopY) ? drawing.stopY : defaultStop;
          const yStop = chart.yAxis[0].toPixels(stopPrice);
          const topTarget = Math.min(y1, y2);
          const hTarget = Math.max(2, Math.abs(y2 - y1));
          const topStop = Math.min(y1, yStop);
          const hStop = Math.max(2, Math.abs(yStop - y1));
          const rewardAmt = Math.abs(targetPrice - entryPrice);
          const riskAmt = Math.abs(entryPrice - stopPrice);
          const rrRatio = riskAmt > 0 ? rewardAmt / riskAmt : 0;
          const pctTarget = entryPrice ? ((targetPrice - entryPrice) / Math.abs(entryPrice)) * 100 : 0;
          const pctStop = entryPrice ? ((stopPrice - entryPrice) / Math.abs(entryPrice)) * 100 : 0;
          renderer.rect(left, topTarget, w, hTarget, 2)
            .attr({ fill: "rgba(16, 185, 129, 0.16)", stroke: "#10b981", "stroke-width": 1 })
            .add(group!);
          renderer.rect(left, topStop, w, hStop, 2)
            .attr({ fill: "rgba(244, 63, 94, 0.16)", stroke: "#f43f5e", "stroke-width": 1 })
            .add(group!);
          renderer.path([["M", left, y1], ["L", left + w, y1]])
            .attr({ stroke: selected ? "#60a5fa" : "#e2e8f0", "stroke-width": 1.6 })
            .add(group!);
          renderer.label(`R:R ${rrRatio.toFixed(2)} · Target ${pctTarget >= 0 ? "+" : ""}${pctTarget.toFixed(1)}%`, left + 6, topTarget + 4, "rect")
            .attr({ fill: "rgba(11, 17, 32, .92)", stroke: "#10b981", "stroke-width": 1, padding: 3, r: 4, zIndex: 9 })
            .css({ color: "#34d399", fontSize: "9px", fontWeight: "700" })
            .add(group!);
          renderer.label(`Stop ${pctStop >= 0 ? "+" : ""}${pctStop.toFixed(1)}% · Risk ${formatCurrency(riskAmt, currency)}`, left + 6, topStop + Math.max(4, hStop - 22), "rect")
            .attr({ fill: "rgba(11, 17, 32, .92)", stroke: "#f43f5e", "stroke-width": 1, padding: 3, r: 4, zIndex: 9 })
            .css({ color: "#fda4af", fontSize: "9px", fontWeight: "700" })
            .add(group!);
        } else if (drawing.tool === "fibonacci") {
          const left = Math.min(x1, x2);
          const right = Math.max(x1, x2);
          const top = Math.min(y1, y2);
          const bottom = Math.max(y1, y2);
          const midpoint = chart.yAxis[0].toPixels((drawing.start.y + drawing.end.y) / 2);
          const fibGreen = "#22c55e";
          const boundary = "#a1a1aa";
          renderer.rect(left, top, Math.max(1, right - left), Math.max(1, midpoint - top), 0)
            .attr({ fill: "rgba(34, 197, 94, .11)", stroke: "none", zIndex: 6 })
            .add(group!);
          renderer.rect(left, midpoint, Math.max(1, right - left), Math.max(1, bottom - midpoint), 0)
            .attr({ fill: "rgba(148, 163, 184, .08)", stroke: "none", zIndex: 6 })
            .add(group!);
          renderer.path([["M", x1, y1], ["L", x2, y2]])
            .attr({ stroke: selected ? "#93c5fd" : "#a1a1aa", "stroke-width": 1.5, dashstyle: "Dash", opacity: 0.8 })
            .add(group!);
          FIB_RETRACEMENT_LEVELS.forEach((level) => {
            const price = drawing.end.y + (drawing.start.y - drawing.end.y) * level;
            const y = chart.yAxis[0].toPixels(price);
            const isMidpoint = level === 0.5;
            const isBoundary = level === 0 || level === 1;
            const levelColor = selected ? "#93c5fd" : isMidpoint ? fibGreen : isBoundary ? boundary : "#718096";
            renderer.path([["M", left, y], ["L", right, y]])
              .attr({ stroke: levelColor, "stroke-width": isMidpoint ? Math.max(1.5, drawing.width) : isBoundary ? 1.2 : 1, opacity: isMidpoint || isBoundary ? 0.95 : 0.55 })
              .add(group!);
            const levelLabel = level === 0 || level === 1 ? String(level) : Highcharts.numberFormat(level, 3);
            const priceLabel = Highcharts.numberFormat(price, 1);
            renderer.label(`${levelLabel} (${priceLabel})`, left - 82, y - 9, "rect")
              .attr({ fill: "rgba(5, 8, 13, .88)", stroke: "none", padding: 2, r: 2, zIndex: 8 })
              .css({ color: isMidpoint ? fibGreen : levelColor, fontSize: "10px", fontWeight: isMidpoint || isBoundary ? "700" : "500" })
              .add(group!);
          });
        } else {
          renderer.path([["M", x1, y1], ["L", x2, y2]])
            .attr(attrs)
            .add(group!);
          if (drawing.tool === "measure") {
            const pointDelta = drawing.end.y - drawing.start.y;
            const percentDelta = drawing.start.y ? pointDelta / Math.abs(drawing.start.y) * 100 : 0;
            const measurement = `${pointDelta >= 0 ? "+" : ""}${Highcharts.numberFormat(pointDelta, 2)} pts · ${percentDelta >= 0 ? "+" : ""}${Highcharts.numberFormat(percentDelta, 2)}%`;
            renderer.label(measurement, (x1 + x2) / 2 + 8, (y1 + y2) / 2 - 24, "rect")
              .attr({ fill: "rgba(15, 23, 42, .96)", stroke: drawing.color, "stroke-width": 1, padding: 5, r: 4, zIndex: 9 })
              .css({ color: "#e8edf7", fontSize: "11px", fontWeight: "700" })
              .add(group!);
          }
        }
        if (selected) {
          if (drawing.tool === "fibonacci") {
            [{ x: x1, y: y1 }, { x: x2, y: y2 }].forEach((handle) => renderer.circle(handle.x, handle.y, 5)
              .attr({ fill: "#05080d", stroke: "#3b82f6", "stroke-width": 2, zIndex: 10 })
              .add(group!));
          }
          const handles = drawing.tool === "rectangle"
            ? [
              { x: x1, y: y1 }, { x: x2, y: y2 },
              { x: x2, y: y1 }, { x: x1, y: y2 },
            ]
            : drawing.tool === "horizontal"
              ? [{ x: chart.plotLeft + chart.plotWidth / 2, y: y1 }]
              : drawing.tool === "vertical"
                ? [{ x: x1, y: chart.plotTop + chart.plotHeight / 2 }]
                : drawing.tool === "text"
                  ? [{ x: x1, y: y1 }]
                  : drawing.tool === "position"
                    ? (() => {
                      const defaultStop = drawing.end.y >= drawing.start.y
                        ? drawing.start.y - Math.abs(drawing.end.y - drawing.start.y) * 0.5
                        : drawing.start.y + Math.abs(drawing.end.y - drawing.start.y) * 0.5;
                      const stopVal = typeof drawing.stopY === "number" && Number.isFinite(drawing.stopY) ? drawing.stopY : defaultStop;
                      return [
                        { x: x1, y: y1 },
                        { x: x2, y: y2 },
                        { x: (x1 + x2) / 2, y: chart.yAxis[0].toPixels(stopVal) },
                      ];
                    })()
                    : [{ x: x1, y: y1 }, { x: x2, y: y2 }];
          if (drawing.tool !== "fibonacci") handles.forEach((handle) => renderer.rect(handle.x - 5, handle.y - 5, 10, 10, 2)
            .attr({ fill: "#111827", stroke: "#60a5fa", "stroke-width": 1.5, zIndex: 10 })
            .add(group!));
        }
      });
    };
    renderDrawings();
    Highcharts.addEvent(chart, "redraw", renderDrawings);

    let start: { x: number; y: number } | null = null;
    let drawingDrag: DrawingDrag | null = null;
    let previewId = "drawing-preview";
    const refreshPointerPosition = () => {
      (chart.pointer as unknown as { chartPosition?: unknown }).chartPosition = undefined;
    };
    const snapPointToCandle = (raw: { x: number; y: number }): { x: number; y: number } => {
      if (!snapToOhlcRef.current) return raw;
      const series = chart.series[0];
      if (!series?.points?.length) return raw;
      let nearest = series.points[0] as Highcharts.Point & { open?: number; high?: number; low?: number; close?: number };
      let bestDist = Infinity;
      for (const pt of series.points) {
        const dist = Math.abs((pt.x ?? 0) - raw.x);
        if (dist < bestDist) {
          bestDist = dist;
          nearest = pt as Highcharts.Point & { open?: number; high?: number; low?: number; close?: number };
        }
      }
      const candidates = [nearest.open, nearest.high, nearest.low, nearest.close].filter((v): v is number => typeof v === "number" && Number.isFinite(v));
      if (!candidates.length || typeof nearest.x !== "number") return raw;
      let snappedY = candidates[0];
      let bestY = Math.abs(snappedY - raw.y);
      for (const c of candidates) {
        const d = Math.abs(c - raw.y);
        if (d < bestY) { bestY = d; snappedY = c; }
      }
      return { x: nearest.x, y: snappedY };
    };
    const getValue = (event: PointerEvent, clampToPlot = false) => {
      refreshPointerPosition();
      const point = chart.pointer.normalize(event);
      if (!clampToPlot && !chart.isInsidePlot(point.chartX - chart.plotLeft, point.chartY - chart.plotTop)) return null;
      const chartX = clampToPlot
        ? Math.max(chart.plotLeft, Math.min(chart.plotLeft + chart.plotWidth, point.chartX))
        : point.chartX;
      const chartY = clampToPlot
        ? Math.max(chart.plotTop, Math.min(chart.plotTop + chart.plotHeight, point.chartY))
        : point.chartY;
      return snapPointToCandle({ x: chart.xAxis[0].toValue(chartX), y: chart.yAxis[0].toValue(chartY) });
    };
    const stopChartInteraction = (event: PointerEvent) => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    };
    const getHandleMode = (drawing: ChartDrawing, chartX: number, chartY: number): DrawingHandle["mode"] | null => {
      const x1 = chart.xAxis[0].toPixels(drawing.start.x), y1 = chart.yAxis[0].toPixels(drawing.start.y);
      const x2 = chart.xAxis[0].toPixels(drawing.end.x), y2 = chart.yAxis[0].toPixels(drawing.end.y);
      const candidates: DrawingHandle[] = drawing.tool === "rectangle"
        ? [
          { x: x1, y: y1, mode: "start" }, { x: x2, y: y2, mode: "end" },
          { x: x2, y: y1, mode: "end-x-start-y" }, { x: x1, y: y2, mode: "start-x-end-y" },
        ]
        : drawing.tool === "horizontal"
          ? [{ x: chart.plotLeft + chart.plotWidth / 2, y: y1, mode: "level" }]
          : drawing.tool === "vertical"
            ? [{ x: x1, y: chart.plotTop + chart.plotHeight / 2, mode: "vertical-x" }]
            : drawing.tool === "text"
              ? []
              : drawing.tool === "position"
                ? (() => {
                  const defaultStop = drawing.end.y >= drawing.start.y
                    ? drawing.start.y - Math.abs(drawing.end.y - drawing.start.y) * 0.5
                    : drawing.start.y + Math.abs(drawing.end.y - drawing.start.y) * 0.5;
                  const stopVal = typeof drawing.stopY === "number" && Number.isFinite(drawing.stopY) ? drawing.stopY : defaultStop;
                  return [
                    { x: x1, y: y1, mode: "start" },
                    { x: x2, y: y2, mode: "end" },
                    { x: (x1 + x2) / 2, y: chart.yAxis[0].toPixels(stopVal), mode: "stop-y" },
                  ];
                })()
                : [{ x: x1, y: y1, mode: "start" }, { x: x2, y: y2, mode: "end" }];
      return candidates.find((handle) => Math.hypot(chartX - handle.x, chartY - handle.y) <= 14)?.mode ?? null;
    };
    const hitTest = (drawing: ChartDrawing, chartX: number, chartY: number) => {
      const x1 = chart.xAxis[0].toPixels(drawing.start.x), y1 = chart.yAxis[0].toPixels(drawing.start.y);
      const x2 = chart.xAxis[0].toPixels(drawing.end.x), y2 = chart.yAxis[0].toPixels(drawing.end.y);
      if (drawing.tool === "rectangle") {
        return chartX >= Math.min(x1, x2) - 5 && chartX <= Math.max(x1, x2) + 5
          && chartY >= Math.min(y1, y2) - 5 && chartY <= Math.max(y1, y2) + 5;
      }
      if (drawing.tool === "fibonacci") {
        if (chartX < Math.min(x1, x2) - 5 || chartX > Math.max(x1, x2) + 5) return false;
        return FIB_RETRACEMENT_LEVELS.some((level) => {
          const price = drawing.end.y + (drawing.start.y - drawing.end.y) * level;
          return Math.abs(chartY - chart.yAxis[0].toPixels(price)) <= 9;
        });
      }
      if (drawing.tool === "brush" && drawing.points?.length) {
        return drawing.points.some((pt) => Math.hypot(chartX - chart.xAxis[0].toPixels(pt.x), chartY - chart.yAxis[0].toPixels(pt.y)) <= 10);
      }
      if (drawing.tool === "position") {
        const left = Math.min(x1, x2);
        const right = Math.max(x1, x2);
        const defaultStop = drawing.end.y >= drawing.start.y
          ? drawing.start.y - Math.abs(drawing.end.y - drawing.start.y) * 0.5
          : drawing.start.y + Math.abs(drawing.end.y - drawing.start.y) * 0.5;
        const stopVal = typeof drawing.stopY === "number" && Number.isFinite(drawing.stopY) ? drawing.stopY : defaultStop;
        const yStop = chart.yAxis[0].toPixels(stopVal);
        const topBox = Math.min(y1, y2, yStop);
        const bottomBox = Math.max(y1, y2, yStop);
        return chartX >= left - 6 && chartX <= right + 6 && chartY >= topBox - 6 && chartY <= bottomBox + 6;
      }
      if (drawing.tool === "horizontal") return Math.abs(chartY - y1) <= 8;
      if (drawing.tool === "vertical") return Math.abs(chartX - x1) <= 8;
      if (drawing.tool === "text") return Math.abs(chartX - x1) <= 68 && Math.abs(chartY - y1) <= 22;
      if (drawing.tool === "ray") {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const endX = chart.plotLeft + chart.plotWidth;
        const tx = dx > 0.5 ? endX : dx < -0.5 ? chart.plotLeft : x2;
        const ty = Math.abs(dx) > 0.5 ? y1 + (dy / dx) * (tx - x1) : y2;
        const rdx = tx - x1, rdy = ty - y1;
        const rLenSq = rdx * rdx + rdy * rdy;
        const rRatio = rLenSq ? Math.max(0, Math.min(1, ((chartX - x1) * rdx + (chartY - y1) * rdy) / rLenSq)) : 0;
        return Math.hypot(chartX - (x1 + rRatio * rdx), chartY - (y1 + rRatio * rdy)) <= 8;
      }
      const dx = x2 - x1, dy = y2 - y1;
      const lengthSquared = dx * dx + dy * dy;
      const ratio = lengthSquared ? Math.max(0, Math.min(1, ((chartX - x1) * dx + (chartY - y1) * dy) / lengthSquared)) : 0;
      return Math.hypot(chartX - (x1 + ratio * dx), chartY - (y1 + ratio * dy)) <= 8;
    };
    const editDrawingAt = (drag: DrawingDrag, value: { x: number; y: number }): ChartDrawing => {
      const { original, pointerStart, mode } = drag;
      const dx = value.x - pointerStart.x, dy = value.y - pointerStart.y;
      if (mode === "move") {
        return {
          ...original,
          start: { x: original.start.x + dx, y: original.start.y + dy },
          end: { x: original.end.x + dx, y: original.end.y + dy },
          ...(typeof original.stopY === "number" ? { stopY: original.stopY + dy } : {}),
          ...(original.points ? { points: original.points.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })) } : {}),
        };
      }
      if (mode === "stop-y") return { ...original, stopY: value.y };
      if (mode === "start") return { ...original, start: value };
      if (mode === "end") return { ...original, end: value };
      if (mode === "level") return { ...original, start: { ...original.start, y: value.y }, end: { ...original.end, y: value.y } };
      if (mode === "vertical-x") return { ...original, start: { ...original.start, x: value.x }, end: { ...original.end, x: value.x } };
      if (mode === "end-x-start-y") return { ...original, end: { ...original.end, x: value.x }, start: { ...original.start, y: value.y } };
      return { ...original, start: { ...original.start, x: value.x }, end: { ...original.end, y: value.y } };
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const value = getValue(event);
      if (!value) return;
      if (drawingToolRef.current === "select") {
        const pointer = chart.pointer.normalize(event);
        const existing = drawingsRef.current;
        const selected = existing.find((drawing) => drawing.id === selectedDrawingIdRef.current);
        const selectedHandle = selected ? getHandleMode(selected, pointer.chartX, pointer.chartY) : null;
        const hit = selectedHandle && selected
          ? selected
          : [...existing].reverse().find((drawing) => hitTest(drawing, pointer.chartX, pointer.chartY));
        if (!hit) { selectedDrawingIdRef.current = null; setSelectedDrawingId(null); return; }
        stopChartInteraction(event);
        selectedDrawingIdRef.current = hit.id;
        setSelectedDrawingId(hit.id);
        if (hit.locked) return;
        drawingDrag = {
          id: hit.id,
          original: hit,
          pointerStart: value,
          mode: selectedHandle && selected ? selectedHandle : "move",
        };
        return;
      }
      stopChartInteraction(event);
      if (drawingToolRef.current === "text") {
        setPendingTextPoint({ x: value.x, y: value.y });
        setPendingTextValue("");
        return;
      }
      start = value;
      brushPoints = drawingToolRef.current === "brush" ? [value] : [];
      setDrawingPreview({
        id: previewId,
        tool: drawingToolRef.current,
        start: value,
        end: value,
        ...(drawingToolRef.current === "brush" ? { points: [value] } : {}),
        color: drawingColorRef.current,
        width: drawingWidthRef.current,
        style: drawingLineStyleRef.current,
      });
    };
    let brushPoints: Array<{ x: number; y: number }> = [];
    const onPointerMove = (event: PointerEvent) => {
      if (drawingDrag) {
        const value = getValue(event, true);
        if (!value) return;
        setDrawingPreview(editDrawingAt(drawingDrag, value));
        return;
      }
      if (!start || drawingToolRef.current === "select") return;
      const value = getValue(event, true);
      if (!value) return;
      if (drawingToolRef.current === "brush") {
        brushPoints = [...brushPoints, value];
        setDrawingPreview({ id: previewId, tool: "brush", start, end: value, points: brushPoints, color: drawingColorRef.current, width: drawingWidthRef.current, style: drawingLineStyleRef.current });
        return;
      }
      setDrawingPreview({ id: previewId, tool: drawingToolRef.current, start, end: value, color: drawingColorRef.current, width: drawingWidthRef.current, style: drawingLineStyleRef.current });
    };
    const onPointerUp = (event: PointerEvent) => {
      if (drawingDrag) {
        stopChartInteraction(event);
        const finalValue = getValue(event, true);
        const completedEdit = finalValue ? editDrawingAt(drawingDrag, finalValue) : drawingPreviewRef.current;
        if (completedEdit && completedEdit.id === drawingDrag.id && isChartDrawing(completedEdit)) {
          commitDrawings(drawingsRef.current.map((drawing) => drawing.id === drawingDrag!.id ? completedEdit : drawing));
        }
        drawingDrag = null;
        setDrawingPreview(null);
        return;
      }
      if (!start || drawingToolRef.current === "select") return;
      const drawStart = start;
      const tool = drawingToolRef.current as ChartDrawing["tool"];
      const color = drawingColorRef.current;
      const width = drawingWidthRef.current;
      const value = getValue(event, true) ?? start;
      stopChartInteraction(event);
      const dx = Math.abs(chart.xAxis[0].toPixels(value.x) - chart.xAxis[0].toPixels(drawStart.x));
      const dy = Math.abs(chart.yAxis[0].toPixels(value.y) - chart.yAxis[0].toPixels(drawStart.y));
      if (dx > 3 || dy > 3 || tool === "horizontal" || tool === "vertical" || (tool === "brush" && brushPoints.length > 2)) {
        const completedDrawing: ChartDrawing = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          tool,
          start: drawStart,
          end: value,
          ...(tool === "brush" ? { points: brushPoints } : {}),
          color,
          width,
          style: drawingLineStyleRef.current,
        };
        commitDrawings([...drawingsRef.current, completedDrawing]);
        selectedDrawingIdRef.current = completedDrawing.id;
        setSelectedDrawingId(completedDrawing.id);
        drawingToolRef.current = "select";
        setDrawingTool("select");
      }
      start = null;
      brushPoints = [];
      previewId = "drawing-preview";
      setDrawingPreview(null);
    };
    const onPointerCancel = () => {
      start = null;
      drawingDrag = null;
      setDrawingPreview(null);
    };
    chartContainer.addEventListener("pointerdown", onPointerDown, { capture: true });
    document.addEventListener("pointermove", onPointerMove, { capture: true });
    document.addEventListener("pointerup", onPointerUp, { capture: true });
    document.addEventListener("pointercancel", onPointerCancel, { capture: true });
    return () => {
      chartContainer.removeEventListener("pointerdown", onPointerDown, { capture: true });
      document.removeEventListener("pointermove", onPointerMove, { capture: true });
      document.removeEventListener("pointerup", onPointerUp, { capture: true });
      document.removeEventListener("pointercancel", onPointerCancel, { capture: true });
      Highcharts.removeEvent(chart, "redraw", renderDrawings);
      group?.destroy();
    };
  }, [chartMode, commitDrawings, open]);

  useEffect(() => {
    if (chartMode === "candlestick") chartRef.current?.chart?.redraw(false);
  }, [chartMode, safeDrawings, safeDrawingPreview, selectedDrawingId]);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 540px)");
    const updateCompactViewport = () => setCompactChartViewport(query.matches);
    updateCompactViewport();
    query.addEventListener("change", updateCompactViewport);
    return () => query.removeEventListener("change", updateCompactViewport);
  }, []);

  const intradayCandles = useMemo(() => {
    if (chartMode !== "candlestick" || timeframe === "1d") return null;
    const selectedOptions = stockOptions ?? highchartsOptions;
    const rawSeries = Array.isArray(selectedOptions?.series) ? selectedOptions.series : [];
    const first = rawSeries[0];
    if (!first || typeof first !== "object" || !("data" in first) || !Array.isArray(first.data)) return null;
    return splitDailyCandlesByTimeframe(first.data, timeframe);
  }, [chartMode, highchartsOptions, stockOptions, timeframe]);

  intradayTimestampsRef.current = intradayCandles ? intradayCandles.map((c) => c[0]) : [];

  const fullscreenHighchartsOptions = useMemo(() => {
    const selectedOptions =
      chartMode === "candlestick"
        ? stockOptions ?? highchartsOptions
        : highchartsOptions;

    if (!selectedOptions) {
      return undefined;
    }

    const addChartEndPadding = (axis: Highcharts.XAxisOptions): Highcharts.XAxisOptions => {
      const hasDateOrCategoryScale = axis.type === "datetime" || axis.type === "category";
      if (chartMode === "candlestick" && intradayCandles) {
        const timestamps = intradayCandles.map((c) => c[0]);
        return {
          ...axis,
          type: "linear",
          ordinal: false,
          startOnTick: false,
          endOnTick: false,
          tickPixelInterval: 90,
          maxPadding: 0.06,
          labels: {
            ...axis.labels,
            formatter: function () {
              const idx = Math.round(Number(this.value));
              const ts = timestamps[idx];
              if (ts == null) return "";
              const d = new Date(ts);
              const hh = String(d.getHours()).padStart(2, "0");
              const mm = String(d.getMinutes()).padStart(2, "0");
              if (hh === "09" && mm === "15") {
                return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
              }
              return `${hh}:${mm}`;
            },
          },
        };
      }
      return {
        ...axis,
        startOnTick: false,
        endOnTick: false,
        ...(hasDateOrCategoryScale
          ? { maxPadding: Math.max(axis.maxPadding ?? 0, chartMode === "candlestick" ? 0.14 : 0.08) }
          : {}),
        ...(chartMode === "candlestick" ? { ordinal: false } : {}),
      };
    };
    const shiftCandlestickAxisLabels = (axis: Highcharts.YAxisOptions): Highcharts.YAxisOptions => {
      const crosshair = typeof axis.crosshair === "object" ? axis.crosshair : undefined;
      return {
        ...axis,
        crosshair: crosshair ? {
          ...crosshair,
          label: { ...crosshair.label, enabled: true },
        } : axis.crosshair,
        ...(chartMode === "candlestick"
          ? { labels: { ...axis.labels, x: compactChartViewport ? 0 : Math.min(axis.labels?.x ?? 8, 10) } }
          : {}),
      };
    };
    const fullscreenXAxis = Array.isArray(selectedOptions.xAxis)
      ? selectedOptions.xAxis.map(addChartEndPadding)
      : selectedOptions.xAxis
        ? addChartEndPadding(selectedOptions.xAxis)
        : undefined;
    const fullscreenYAxis = Array.isArray(selectedOptions.yAxis)
      ? selectedOptions.yAxis.map(shiftCandlestickAxisLabels)
      : selectedOptions.yAxis
        ? shiftCandlestickAxisLabels(selectedOptions.yAxis)
        : undefined;
    const hasRightYAxis = Array.isArray(selectedOptions.yAxis)
      ? selectedOptions.yAxis.some((axis) => axis.opposite === true)
      : selectedOptions.yAxis?.opposite === true;
    const sourceSpacing = selectedOptions.chart?.spacing ?? [12, 16, 12, 12];
    const fullscreenSpacing: [number, number, number, number] = [
      sourceSpacing[0] ?? 12,
      compactChartViewport
        ? 8
        : chartMode === "candlestick" || hasRightYAxis
          ? 16
          : Math.min(sourceSpacing[1] ?? 16, 20),
      chartMode === "candlestick" ? 6 : Math.min(sourceSpacing[2] ?? 12, 12),
      sourceSpacing[3] ?? 12,
    ];

    const fitFullscreenChart = (chart: Highcharts.Chart) => {
      const chartBody = chart.container.parentElement;
      if (!chartBody) return;

      const resizeChart = () => {
        const width = chartBody.clientWidth;
        const height = chartBody.clientHeight;
        if (width > 0 && height > 0 && (chart.chartWidth !== width || chart.chartHeight !== height)) {
          chart.setSize(width, height, false);
        }
        (chart.pointer as unknown as { chartPosition?: unknown }).chartPosition = undefined;
      };

      const rafId = window.requestAnimationFrame(resizeChart);
      if (typeof ResizeObserver !== "undefined") {
        const observer = new ResizeObserver(resizeChart);
        observer.observe(chartBody);
        resizeChart();
        Highcharts.addEvent(chart, "destroy", () => {
          window.cancelAnimationFrame(rafId);
          observer.disconnect();
        });
      } else {
        resizeChart();
        Highcharts.addEvent(chart, "destroy", () => window.cancelAnimationFrame(rafId));
      }
    };

    // Shared drag-pan handler for fullscreen charts; wheel scrolling stays available.
    const attachInteraction = (chart: Highcharts.Chart) => {
      const listeners = new AbortController();
      let isDragging = false;
      let dragMode: "pan" | "scale-x" | "scale-y" | null = null;
      let dragStartX = 0, dragStartY = 0;
      let dxMin = 0, dxMax = 0, dyMin = 0, dyMax = 0;
      let xAnchorRatio = 0.5, yAnchorRatio = 0.5;
      let zoomFrame = 0;
      let pendingZoomDelta = 0;
      let zoomAnchorRatio = 0.5;

      // Zoom the time axis with the wheel, keeping the point under the pointer fixed.
      const handleWheelZoom = (event: WheelEvent) => {
        const target = event.target instanceof Element ? event.target : null;
        if (target?.closest(".chart-range-dropdown")) return;
        const point = chart.pointer.normalize(event);
        const insidePlot = chart.isInsidePlot(
          point.chartX - chart.plotLeft,
          point.chartY - chart.plotTop
        );
        const xAxis = chart.xAxis[0];
        const extremes = xAxis?.getExtremes();
        if (
          insidePlot &&
          xAxis &&
          typeof extremes?.min === "number" &&
          typeof extremes.max === "number" &&
          typeof extremes.dataMin === "number" &&
          typeof extremes.dataMax === "number"
        ) {
          const fullRange = extremes.dataMax - extremes.dataMin;
          const currentRange = extremes.max - extremes.min;
          if (fullRange > 0 && currentRange > 0 && chart.plotWidth > 0) {
            const rawDelta = event.deltaMode === WheelEvent.DOM_DELTA_LINE
              ? event.deltaY * 16
              : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
                ? event.deltaY * chart.plotHeight
                : event.deltaY;
            event.preventDefault();
            pendingZoomDelta = Math.max(-600, Math.min(600, pendingZoomDelta + rawDelta));
            zoomAnchorRatio = Math.max(0, Math.min(1, (point.chartX - chart.plotLeft) / chart.plotWidth));
            if (!zoomFrame) {
              zoomFrame = window.requestAnimationFrame(() => {
                zoomFrame = 0;
                const latest = xAxis.getExtremes();
                const delta = pendingZoomDelta;
                pendingZoomDelta = 0;
                if (typeof latest.min !== "number" || typeof latest.max !== "number"
                  || typeof latest.dataMin !== "number" || typeof latest.dataMax !== "number") return;
                const latestRange = latest.max - latest.min;
                const latestFullRange = latest.dataMax - latest.dataMin;
                if (latestRange <= 0 || latestFullRange <= 0) return;
                // Keep zoom-out bounded like TradingView (~1.25x full range) so candles never squish into a tiny clump.
                const maxRange = latestFullRange * 1.25;
                const nextRange = Math.max(latestFullRange / 500, Math.min(maxRange, latestRange * Math.exp(delta * 0.002)));
                const anchor = latest.min + zoomAnchorRatio * latestRange;
                let nextMin = anchor - zoomAnchorRatio * nextRange;
                let nextMax = nextMin + nextRange;
                const minBound = latest.dataMin - latestFullRange * 0.08;
                const maxBound = latest.dataMax + latestFullRange * 0.17;
                if (nextMin < minBound) { nextMin = minBound; nextMax = Math.min(maxBound, nextMin + nextRange); }
                if (nextMax > maxBound) { nextMax = maxBound; nextMin = Math.max(minBound, nextMax - nextRange); }
                xAxis.setExtremes(nextMin, nextMax, false, false);
                chart.redraw(false);
              });
            }
            return;
          }
        }
        event.preventDefault();
      };
      chart.container.addEventListener("wheel", handleWheelZoom, {
        capture: true,
        passive: false,
        signal: listeners.signal,
      });

      const syncPointerPosition = () => {
        (chart.pointer as unknown as { chartPosition?: unknown }).chartPosition = undefined;
      };
      chart.container.addEventListener("mouseenter", syncPointerPosition, { capture: true, signal: listeners.signal });
      chart.container.addEventListener("pointermove", syncPointerPosition, { capture: true, signal: listeners.signal });
      Highcharts.addEvent(chart, "redraw", syncPointerPosition);

      chart.container.addEventListener("pointermove", (event: PointerEvent) => {
        if (isDragging) return;
        (chart.pointer as unknown as { chartPosition?: unknown }).chartPosition = undefined;
        const point = chart.pointer.normalize(event);
        const besidePlot = point.chartX < chart.plotLeft || point.chartX > chart.plotLeft + chart.plotWidth;
        const withinPlotHeight = point.chartY >= chart.plotTop && point.chartY <= chart.plotTop + chart.plotHeight;
        const belowPlot = point.chartY > chart.plotTop + chart.plotHeight && point.chartY <= chart.plotTop + chart.plotHeight + 30;
        chart.container.style.cursor = besidePlot && withinPlotHeight
          ? "ns-resize"
          : belowPlot && point.chartX >= chart.plotLeft && point.chartX <= chart.plotLeft + chart.plotWidth
            ? "ew-resize"
            : "";
      }, { signal: listeners.signal });

      chart.container.addEventListener("pointerdown", (e: PointerEvent) => {
        if (e.button !== 0) return;
        const target = e.target instanceof Element ? e.target : null;
        if (
          target?.closest(
            ".highcharts-button, .highcharts-range-selector-group, .highcharts-navigator, .highcharts-scrollbar"
          )
        ) {
          return;
        }
        const point = chart.pointer.normalize(e);
        const insidePlot = chart.isInsidePlot(
          point.chartX - chart.plotLeft,
          point.chartY - chart.plotTop
        );
        const besidePlot = point.chartX < chart.plotLeft || point.chartX > chart.plotLeft + chart.plotWidth;
        const insidePlotHeight = point.chartY >= chart.plotTop && point.chartY <= chart.plotTop + chart.plotHeight;
        const belowPlot = point.chartY > chart.plotTop + chart.plotHeight && point.chartY <= chart.plotTop + chart.plotHeight + 30;
        const insideXAxisWidth = point.chartX >= chart.plotLeft && point.chartX <= chart.plotLeft + chart.plotWidth;
        if (!insidePlot && !(besidePlot && insidePlotHeight) && !(belowPlot && insideXAxisWidth)) {
          return;
        }
        isDragging = true;
        dragStartX = e.clientX; dragStartY = e.clientY;
        const xExtremes = chart.xAxis[0].getExtremes();
        dxMin = typeof xExtremes.min === "number" ? xExtremes.min : 0;
        dxMax = typeof xExtremes.max === "number" ? xExtremes.max : 1;
        const yExtremes = chart.yAxis[0].getExtremes();
        dyMin = typeof yExtremes.min === "number" ? yExtremes.min : 0;
        dyMax = typeof yExtremes.max === "number" ? yExtremes.max : 1;
        dragMode = besidePlot && insidePlotHeight ? "scale-y" : belowPlot && insideXAxisWidth ? "scale-x" : "pan";
        xAnchorRatio = Math.max(0, Math.min(1, (point.chartX - chart.plotLeft) / chart.plotWidth));
        yAnchorRatio = Math.max(0, Math.min(1, (chart.plotTop + chart.plotHeight - point.chartY) / chart.plotHeight));
        chart.container.style.cursor = dragMode === "scale-y" ? "ns-resize" : dragMode === "scale-x" ? "ew-resize" : "grabbing";
        chart.container.classList.add('dragging');
        e.preventDefault();
      }, { signal: listeners.signal });
      document.addEventListener("pointermove", (e: PointerEvent) => {
        if (!isDragging) return;
        if (dragMode === "scale-y") {
          const startRange = dyMax - dyMin;
          if (startRange <= 0) return;
          const scale = Math.max(0.1, Math.min(10, Math.exp((e.clientY - dragStartY) / 180)));
          const nextRange = startRange * scale;
          const anchor = dyMin + yAnchorRatio * startRange;
          const min = anchor - yAnchorRatio * nextRange;
          chart.yAxis[0].setExtremes(min, min + nextRange, true, false);
          return;
        }
        if (dragMode === "scale-x") {
          const startRange = dxMax - dxMin;
          if (startRange <= 0) return;
          const scale = Math.max(0.1, Math.min(10, Math.exp((e.clientX - dragStartX) / 180)));
          const nextRange = startRange * scale;
          const anchor = dxMin + xAnchorRatio * startRange;
          const min = anchor - xAnchorRatio * nextRange;
          chart.xAxis[0].setExtremes(min, min + nextRange, true, false);
          return;
        }
        const xShift = -((e.clientX - dragStartX) / chart.plotWidth) * (dxMax - dxMin);
        const yShift = ((e.clientY - dragStartY) / chart.plotHeight) * (dyMax - dyMin);
        chart.xAxis[0].setExtremes(dxMin + xShift, dxMax + xShift, false, false);
        chart.yAxis[0].setExtremes(dyMin + yShift, dyMax + yShift, false, false);
        chart.redraw(false);
      }, { signal: listeners.signal });
      const endDrag = () => {
        if (!isDragging) return;
        isDragging = false;
        dragMode = null;
        chart.container.style.cursor = '';
        chart.container.classList.remove('dragging');
      };
      document.addEventListener("pointerup", endDrag, { signal: listeners.signal });
      document.addEventListener("pointercancel", endDrag, { signal: listeners.signal });


      chart.container.addEventListener('dblclick', () => {
        chart.xAxis[0].setExtremes(undefined, undefined, false);
        chart.yAxis[0].setExtremes(undefined, undefined, true);
      }, { signal: listeners.signal });
      // `container` is the generated chart element; its parent is the
      // render target whose height controls the fullscreen chart.
      const chartBody = chart.container.parentElement;
      if (chartBody && typeof ResizeObserver !== "undefined") {
        const fitChartToBody = () => {
          const width = chartBody!.clientWidth;
          const height = chartBody!.clientHeight;
          if (width > 0 && height > 0 && (chart.chartWidth !== width || chart.chartHeight !== height)) {
            chart.setSize(width, height, false);
          }
        };
        const observer = new ResizeObserver(fitChartToBody);
        observer.observe(chartBody!);
        fitChartToBody();
        listeners.signal.addEventListener("abort", () => observer.disconnect(), { once: true });
      }
      Highcharts.addEvent(chart, "destroy", () => {
        listeners.abort();
        if (zoomFrame) window.cancelAnimationFrame(zoomFrame);
      });
    };

    // The standard Highcharts renderer used for Classic charts does not
    // provide Stock's built-in crosshair label, so render an equivalent badge.
    const attachClassicValueLabel = (chart: Highcharts.Chart) => {
      const axis = chart.yAxis[0];
      let label: Highcharts.SVGElement | undefined;

      const hideLabel = () => label?.hide();
      const updateLabel = (event: MouseEvent) => {
        const point = chart.pointer.normalize(event);
        const withinPlot = chart.isInsidePlot(
          point.chartX - chart.plotLeft,
          point.chartY - chart.plotTop
        );

        if (!withinPlot) {
          hideLabel();
          return;
        }

        const value = axis.toValue(point.chartY);
        const text = formatCurrency(value, currency);

        if (!label) {
          label = chart.renderer
            .label(text, 0, 0, "callout")
            .attr({
              fill: "#2563eb",
              stroke: "#60a5fa",
              "stroke-width": 1,
              padding: 6,
              r: 4,
              zIndex: 8,
            })
            .css({ color: "#ffffff", fontSize: "11px", fontWeight: "700" })
            .add();
        }

        label.attr({ text }).show();
        const box = label.getBBox();
        const x = Math.min(
          chart.plotLeft + chart.plotWidth + 10,
          chart.chartWidth - box.width - 10
        );
        const y = Math.max(
          chart.plotTop,
          Math.min(point.chartY - box.height / 2, chart.plotTop + chart.plotHeight - box.height)
        );
        label.attr({ x, y });
      };

      chart.container.addEventListener("mousemove", updateLabel);
      chart.container.addEventListener("mouseleave", hideLabel);
    };

    return {
      ...selectedOptions,
      // Candlestick values are rendered in the fixed readout below. The Stock
      // tooltip can be clipped under the drawing rail on narrow screens and
      // obscures the plot, so keep it off in fullscreen for both modes.
      tooltip: chartMode === "candlestick"
        ? { enabled: false, outside: false }
        : { ...selectedOptions.tooltip, enabled: selectedOptions.tooltip?.enabled !== false },
      ...(chartMode === "candlestick" ? {
        plotOptions: {
          ...selectedOptions.plotOptions,
          candlestick: {
            ...selectedOptions.plotOptions?.candlestick,
            upColor: candleColors.up,
            upLineColor: candleColors.up,
            color: candleColors.down,
            lineColor: candleColors.down,
            opacity: 1,
            states: {
              ...selectedOptions.plotOptions?.candlestick?.states,
              inactive: { ...(selectedOptions.plotOptions?.candlestick?.states?.inactive ?? {}), opacity: 1 },
              hover: { enabled: false },
            },
          },
          series: {
            ...selectedOptions.plotOptions?.series,
            states: {
              ...selectedOptions.plotOptions?.series?.states,
              inactive: { ...(selectedOptions.plotOptions?.series?.states?.inactive ?? {}), opacity: 1 },
            },
          },
        },
      } : {}),
      chart: {
        ...selectedOptions.chart,
        // The dashboard chart has a compact fixed height; in fullscreen let
        // Highcharts measure the full-size container instead.
        height: null,
        // Remove the stock navigator's reserved footer space so the plot can
        // use the full fullscreen canvas while the navigator stays disabled.
        // Leave room for the date labels while using the former navigator
        // area for the plot itself.
        marginBottom: chartMode === "candlestick" ? 30 : selectedOptions.chart?.marginBottom,
        spacingBottom: chartMode === "candlestick" ? 4 : selectedOptions.chart?.spacingBottom,
        // Candlestick charts need extra room at the right edge so the final
        // candle cannot run underneath the opposite-axis value labels.
        spacing: fullscreenSpacing,
        zoomType: undefined,
        panning: { enabled: false },
        zooming: { mouseWheel: { enabled: false } },
        resetZoomButton: { theme: { display: "none" } },
        events: {
          ...selectedOptions.chart?.events,
          load: function (this: Highcharts.Chart) {
            fitFullscreenChart(this);
            attachInteraction(this);
            if (chartMode === "classic") {
              attachClassicValueLabel(this);
            }
          },
          render: function (this: Highcharts.Chart) {
            const chartBody = this.container?.parentElement;
            if (!chartBody) return;
            const width = chartBody.clientWidth;
            const height = chartBody.clientHeight;
            if (width > 0 && height > 0 && (this.chartWidth !== width || this.chartHeight !== height)) {
              window.requestAnimationFrame(() => {
                if (!this.container?.isConnected) return;
                const w = chartBody.clientWidth;
                const h = chartBody.clientHeight;
                if (w > 0 && h > 0 && (this.chartWidth !== w || this.chartHeight !== h)) {
                  this.setSize(w, h, false);
                  (this.pointer as unknown as { chartPosition?: unknown }).chartPosition = undefined;
                }
              });
            }
          },
        },
      },
      ...(chartMode === "candlestick" ? {
        legend: { ...selectedOptions.legend, enabled: false },
        navigator: {
          ...selectedOptions.navigator,
          enabled: false,
          height: 0,
          margin: 0,
        },
        scrollbar: {
          ...selectedOptions.scrollbar,
          enabled: false,
          height: 0,
        },
      } : {}),
      xAxis: fullscreenXAxis,
      yAxis: fullscreenYAxis,
      ...(chartMode === "candlestick"
        ? {
          series: (() => {
            const rawBaseSeries = (Array.isArray(selectedOptions.series) ? selectedOptions.series : []).map((entry, idx) => {
              if (idx !== 0 || !entry || typeof entry !== "object") return entry;
              return {
                ...entry,
                upColor: candleColors.up,
                upLineColor: candleColors.up,
                color: candleColors.down,
                lineColor: candleColors.down,
              };
            });
            const baseSeries = intradayCandles
              ? rawBaseSeries.map((entry, idx) => {
                  if (idx !== 0 || !entry || typeof entry !== "object" || !("data" in entry)) {
                    return entry;
                  }
                  return {
                    ...entry,
                    data: intradayCandles.map((c, barIdx) => [barIdx, c[1], c[2], c[3], c[4]]),
                    turboThreshold: 0,
                    dataGrouping: { enabled: false },
                    pointRange: 1,
                    pointPadding: 0.18,
                    groupPadding: 0.08,
                    maxPointWidth: 22,
                  };
                })
              : rawBaseSeries;
            const overlaySeries: Highcharts.SeriesOptionsType[] = [];
            if (safeIndicators.some((ind) => ind.visible)) {
              const closePoints = extractClosePoints(baseSeries);
              safeIndicators.filter((ind) => ind.visible).forEach((ind) => {
                const { primary, upper, lower } = computeIndicatorSeriesData(closePoints, ind);
                const label = ind.type === "vwap" ? "VWAP" : `${INDICATOR_LABELS[ind.type]}(${ind.period})`;
                overlaySeries.push({
                  type: "line",
                  name: label,
                  data: primary,
                  color: ind.color,
                  lineWidth: 1.6,
                  marker: { enabled: false },
                  enableMouseTracking: false,
                  zIndex: 5,
                });
                if (ind.type === "bb") {
                  overlaySeries.push(
                    {
                      type: "line",
                      name: `${label} Upper`,
                      data: upper,
                      color: ind.color,
                      dashStyle: "Dash",
                      lineWidth: 1,
                      opacity: 0.75,
                      marker: { enabled: false },
                      enableMouseTracking: false,
                      zIndex: 4,
                    },
                    {
                      type: "line",
                      name: `${label} Lower`,
                      data: lower,
                      color: ind.color,
                      dashStyle: "Dash",
                      lineWidth: 1,
                      opacity: 0.75,
                      marker: { enabled: false },
                      enableMouseTracking: false,
                      zIndex: 4,
                    },
                  );
                }
              });
            }
            return [...baseSeries, ...overlaySeries];
          })(),
        }
        : {}),
    };
  }, [candleColors, chartMode, compactChartViewport, currency, highchartsOptions, intradayCandles, safeIndicators, stockOptions, timeframe]);

  useEffect(() => {
    if (!open || kind === "echarts") return;
    const syncSize = () => {
      const chart = chartRef.current?.chart;
      const chartBody = chart?.container?.parentElement;
      if (!chart || !chartBody) return;
      const width = chartBody.clientWidth;
      const height = chartBody.clientHeight;
      if (width > 0 && height > 0 && (chart.chartWidth !== width || chart.chartHeight !== height)) {
        chart.setSize(width, height, false);
      }
      (chart.pointer as unknown as { chartPosition?: unknown }).chartPosition = undefined;
    };
    const raf1 = window.requestAnimationFrame(() => {
      syncSize();
      window.requestAnimationFrame(syncSize);
    });
    return () => window.cancelAnimationFrame(raf1);
  }, [chartMode, fullscreenHighchartsOptions, kind, open, safeIndicators]);

  const prevTimeframeRef = useRef<ChartTimeframe>(timeframe);

  useEffect(() => {
    if (!open || chartMode !== "candlestick") return;
    const timeframeChanged = prevTimeframeRef.current !== timeframe;
    prevTimeframeRef.current = timeframe;
    const raf = window.requestAnimationFrame(() => {
      const chart = chartRef.current?.chart;
      const xAxis = chart?.xAxis[0];
      if (!chart || !xAxis) return;
      if (timeframe === "1d") {
        applyChartRange(chart, rangeSelection);
        chart.yAxis.forEach((axis) => axis.setExtremes(undefined, undefined, false, false));
        chart.redraw(false);
        return;
      }
      const timestamps = intradayTimestampsRef.current;
      if (timestamps.length > 0) {
        const rangeOpt = chartRangeOptions[rangeSelection];
        let startIdx = 0;
        if (timeframeChanged || !rangeOpt || rangeOpt.type === "all") {
          const visibleBars = timeframe === "1m" ? 60 : timeframe === "5m" ? 72 : timeframe === "15m" ? 72 : timeframe === "30m" ? 72 : timeframe === "1h" ? 72 : 60;
          startIdx = Math.max(0, timestamps.length - visibleBars);
        } else {
          const maxTs = timestamps[timestamps.length - 1];
          const minDate = new Date(maxTs);
          if (rangeOpt.type === "day") minDate.setDate(minDate.getDate() - rangeOpt.count);
          else if (rangeOpt.type === "week") minDate.setDate(minDate.getDate() - rangeOpt.count * 7);
          else if (rangeOpt.type === "month") minDate.setMonth(minDate.getMonth() - rangeOpt.count);
          else if (rangeOpt.type === "year") minDate.setFullYear(minDate.getFullYear() - rangeOpt.count);
          const cutoff = minDate.getTime();
          const foundIdx = timestamps.findIndex((ts) => ts >= cutoff);
          startIdx = foundIdx >= 0 ? foundIdx : 0;
        }
        xAxis.setExtremes(startIdx, timestamps.length - 1, false, false);
        chart.yAxis.forEach((axis) => axis.setExtremes(undefined, undefined, false, false));
        chart.redraw(false);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [chartMode, open, rangeSelection, timeframe]);

  const fullscreenEchartsOption = useMemo(() => {
    if (!echartsOption) {
      return undefined;
    }

    const xAxis = echartsOption.xAxis as
      | { type?: string }
      | undefined;

    const hasTimeAxis = xAxis?.type === "time" || xAxis?.type === "category";
    const grid = (echartsOption.grid as Record<string, unknown> | undefined) ?? {};
    const legend = (echartsOption.legend as Record<string, unknown> | undefined) ?? {};
    const yAxis = echartsOption.yAxis;
    const yAxisIndexes = Array.isArray(yAxis)
      ? yAxis.map((_, index) => index)
      : yAxis
        ? [0]
        : [];
    const echartsYAxes = Array.isArray(yAxis) ? yAxis : yAxis ? [yAxis] : [];
    const hasRightEchartsYAxis = echartsYAxes.some((axis) => {
      if (!axis || typeof axis !== "object") return false;
      const position = (axis as Record<string, unknown>).position;
      return position === "right" || (axis as Record<string, unknown>).opposite === true;
    });
    const enableAxisPointer = (axis: unknown): unknown => {
      if (Array.isArray(axis)) return axis.map(enableAxisPointer);
      if (!axis || typeof axis !== "object") return axis;

      const axisOptions = axis as Record<string, unknown>;
      const axisPointer = (axisOptions.axisPointer as Record<string, unknown> | undefined) ?? {};
      return {
        ...axisOptions,
        axisPointer: {
          ...axisPointer,
          show: true,
          label: {
            ...((axisPointer.label as Record<string, unknown> | undefined) ?? {}),
            show: true,
          },
        },
      };
    };
    const dataZoom: Record<string, unknown>[] = [];

    if (hasTimeAxis) {
      dataZoom.push({
        type: "inside",
        xAxisIndex: 0,
        start: getEchartsRangeStart(echartsOption, rangeSelection),
        end: 100,
        zoomOnMouseWheel: false,
        moveOnMouseMove: true,
        moveOnMouseWheel: false,
      });
    }
    if (yAxisIndexes.length) {
      dataZoom.push({
        type: "inside",
        yAxisIndex: yAxisIndexes,
        zoomOnMouseWheel: true,
        moveOnMouseMove: true,
        moveOnMouseWheel: false,
      });
    }

    const tooltip = (echartsOption.tooltip as Record<string, unknown> | undefined) ?? {};
    const tooltipAxisPointer = (tooltip.axisPointer as Record<string, unknown> | undefined) ?? {};

    return {
      ...echartsOption,
      ...(hasTimeAxis || yAxisIndexes.length ? {
        tooltip: {
          ...tooltip,
          show: true,
          trigger: "axis",
          axisPointer: {
            ...tooltipAxisPointer,
            show: true,
            type: "cross",
          },
        },
        ...(hasTimeAxis ? { xAxis: enableAxisPointer(xAxis) } : {}),
        ...(yAxisIndexes.length ? { yAxis: enableAxisPointer(yAxis) } : {}),
      } : {}),
      grid: {
        ...grid,
        containLabel: grid.containLabel ?? true,
        ...(hasTimeAxis ? { bottom: Math.max(typeof grid.bottom === "number" ? grid.bottom : 0, 88) } : {}),
        ...(hasRightEchartsYAxis ? { right: Math.max(typeof grid.right === "number" ? grid.right : 0, 64) } : {}),
      },
      ...(hasTimeAxis ? {
        legend: { ...legend, top: undefined, bottom: 8 },
      } : {}),
      dataZoom,
    };
  }, [echartsOption, rangeSelection]);

  const candleYAxisOptions = Array.isArray(stockOptions?.yAxis) ? stockOptions?.yAxis[0] : stockOptions?.yAxis;
  const formatCandleValue = (value: number) => {
    const formatter = candleYAxisOptions?.labels?.formatter;
    if (typeof formatter !== "function") return Highcharts.numberFormat(value, 0);
    const context = { value } as Highcharts.AxisLabelsFormatterContextObject;
    return formatter.call(context, context);
  };

  useEffect(() => {
    if (!open || !fullscreenHighchartsOptions) return;

    const frame = window.requestAnimationFrame(() => {
      const chart = chartRef.current?.chart;
      applyChartRange(chart, rangeSelection);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [chartMode, fullscreenHighchartsOptions, highchartsOptions, open, rangeSelection, stockOptions]);

  useEffect(() => {
    if (!open || chartMode !== "candlestick") {
      setCandleReadout(null);
      return;
    }

    let detachListener = () => { };
    const frame = window.requestAnimationFrame(() => {
      const chart = chartRef.current?.chart;
      const candleSeries = chart?.series.find((series) => series.type === "candlestick");
      if (!chart || !candleSeries) return;
      // Highcharts can clear chart.container while React is tearing down the
      // old chart during a Classic/Candlestick switch. Keep the DOM node that
      // received the listener so cleanup remains safe after chart destruction.
      const chartContainer = chart.container;

      const latestPoint = [...candleSeries.points].reverse().find((point) => getCandleReadout(point, timeframe, intradayTimestampsRef.current));
      setCandleReadout(getCandleReadout(latestPoint, timeframe, intradayTimestampsRef.current));

      const updateReadout = (event: MouseEvent) => {
        const pointer = chart.pointer.normalize(event);
        if (!chart.isInsidePlot(pointer.chartX - chart.plotLeft, pointer.chartY - chart.plotTop)) return;
        const nextReadout = getCandleReadout(candleSeries.searchPoint(pointer, true), timeframe, intradayTimestampsRef.current);
        if (nextReadout) setCandleReadout((current) => current?.x === nextReadout.x ? current : nextReadout);
      };

      chartContainer.addEventListener("mousemove", updateReadout);
      detachListener = () => chartContainer.removeEventListener("mousemove", updateReadout);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      detachListener();
    };
  }, [chartMode, fullscreenHighchartsOptions, open, timeframe]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const triggerResize = () => {
      window.dispatchEvent(new Event("resize"));
    };

    window.requestAnimationFrame(triggerResize);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeModal();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [closeModal, open]);

  useEffect(() => {
    if (!open || kind !== "echarts" || !echartsOption) return;
    const host = echartsHostRef.current;
    if (!host) return;

    type ZoomRange = { index: number; start: number; end: number };
    let drag: {
      mode: "pan" | "scale-y";
      startX: number;
      startY: number;
      min: number;
      max: number;
      anchorRatio: number;
      plotWidth: number;
      plotHeight: number;
      xZoom?: ZoomRange;
      yZoom?: ZoomRange;
    } | null = null;
    let pendingPointer: { clientX: number; clientY: number } | null = null;
    let dragFrame = 0;
    const isOverValueAxis = (event: PointerEvent) => {
      const bounds = host.getBoundingClientRect();
      return event.clientX >= bounds.right - 62 && event.clientX <= bounds.right
        && event.clientY >= bounds.top + 10 && event.clientY <= bounds.bottom - 88;
    };
    const isInsidePlot = (event: PointerEvent) => {
      const bounds = host.getBoundingClientRect();
      return event.clientX >= bounds.left + 48 && event.clientX <= bounds.right - 62
        && event.clientY >= bounds.top + 10 && event.clientY <= bounds.bottom - 88;
    };
    const getYAxisExtent = () => {
      const instance = getLiveEchartsInstance();
      if (!instance) return null;
      try {
        const model = (instance as unknown as {
          getModel: () => {
            getComponent: (type: string, index: number) => {
              axis?: { scale?: { getExtent: () => [number, number] } };
            };
          }
        }).getModel();
        const extent = model.getComponent("yAxis", 0)?.axis?.scale?.getExtent();
        if (extent && extent.every(Number.isFinite) && extent[1] > extent[0]) return extent;
      } catch {
        // Fall back to the visible series data if ECharts has no initialized axis model yet.
      }

      const option = instance.getOption() as unknown as {
        yAxis?: Array<{ min?: number; max?: number }> | { min?: number; max?: number };
        series?: Array<{ data?: Array<number | [unknown, number] | { value?: [unknown, number] }> }>;
      };
      const axis = Array.isArray(option.yAxis) ? option.yAxis[0] : option.yAxis;
      if (typeof axis?.min === "number" && typeof axis.max === "number" && axis.max > axis.min) {
        return [axis.min, axis.max] as [number, number];
      }
      const values = (option.series ?? []).flatMap((series) => (series.data ?? []).map((point) => {
        if (typeof point === "number") return point;
        if (Array.isArray(point)) return Number(point[1]);
        return Number(point.value?.[1]);
      })).filter(Number.isFinite);
      if (!values.length) return null;
      const dataMin = Math.min(...values);
      const dataMax = Math.max(...values);
      const padding = (dataMax - dataMin) * 0.15 || Math.max(Math.abs(dataMax) * 0.15, 1);
      return [Math.min(0, dataMin - padding), dataMax + padding];
    };
    const getAxisZoomRanges = () => {
      const instance = getLiveEchartsInstance();
      if (!instance) return {};
      const option = instance.getOption() as unknown as {
        dataZoom?: Array<{ xAxisIndex?: number | number[]; yAxisIndex?: number | number[]; start?: number; end?: number }>;
      };
      const zooms = option.dataZoom ?? [];
      const xIndex = zooms.findIndex((zoom) => zoom.xAxisIndex !== undefined);
      const rangeAt = (index: number): ZoomRange | undefined => {
        if (index < 0) return undefined;
        const zoom = zooms[index];
        return { index, start: zoom.start ?? 0, end: zoom.end ?? 100 };
      };
      return { xZoom: rangeAt(xIndex) };
    };
    const applyDragMove = (clientX: number, clientY: number) => {
      const instance = getLiveEchartsInstance();
      if (!instance || !drag) return;
      if (drag.mode === "pan") {
        const shiftRange = (range: ZoomRange, distance: number, size: number, direction: number) => {
          const span = range.end - range.start;
          const shift = direction * distance / Math.max(1, size) * span;
          const start = Math.max(0, Math.min(100 - span, range.start + shift));
          instance.dispatchAction({ type: "dataZoom", dataZoomIndex: range.index, start, end: start + span });
        };
        if (drag.xZoom) shiftRange(drag.xZoom, clientX - drag.startX, drag.plotWidth, -1);
        const yShift = (clientY - drag.startY) / Math.max(1, drag.plotHeight) * (drag.max - drag.min);
        instance.setOption({ yAxis: { min: drag.min + yShift, max: drag.max + yShift } }, { lazyUpdate: true, silent: true });
        return;
      }
      const startRange = drag.max - drag.min;
      const scale = Math.max(0.1, Math.min(10, Math.exp((clientY - drag.startY) / 180)));
      const nextRange = startRange * scale;
      const anchor = drag.min + drag.anchorRatio * startRange;
      const min = anchor - drag.anchorRatio * nextRange;
      instance.setOption({ yAxis: { min, max: min + nextRange } }, { lazyUpdate: true, silent: true });
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!drag) {
        const bounds = host.getBoundingClientRect();
        const point: [number, number] = [event.clientX - bounds.left, event.clientY - bounds.top];
        host.style.cursor = isOverValueAxis(event)
          ? "ns-resize"
          : getLiveEchartsInstance()?.containPixel({ gridIndex: 0 }, point) ? "grab" : "";
        return;
      }
      pendingPointer = { clientX: event.clientX, clientY: event.clientY };
      event.preventDefault();
      if (!dragFrame) {
        dragFrame = window.requestAnimationFrame(() => {
          dragFrame = 0;
          const latestPointer = pendingPointer;
          pendingPointer = null;
          if (latestPointer) applyDragMove(latestPointer.clientX, latestPointer.clientY);
        });
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const instance = getLiveEchartsInstance();
      if (!instance) return;
      const bounds = host.getBoundingClientRect();
      if (isOverValueAxis(event)) {
        const extent = getYAxisExtent();
        if (!extent) return;
        const anchorRatio = Math.max(0, Math.min(1, (bounds.bottom - event.clientY) / bounds.height));
        drag = {
          mode: "scale-y",
          startX: event.clientX,
          startY: event.clientY,
          min: extent[0],
          max: extent[1],
          anchorRatio,
          plotWidth: 0,
          plotHeight: bounds.height,
        };
        host.style.cursor = "ns-resize";
      } else if (isInsidePlot(event)) {
        const { xZoom } = getAxisZoomRanges();
        const extent = getYAxisExtent() ?? [0, 1];
        drag = {
          mode: "pan",
          startX: event.clientX,
          startY: event.clientY,
          min: extent[0],
          max: extent[1],
          anchorRatio: 0.5,
          plotWidth: bounds.width - 110,
          plotHeight: bounds.height - 98,
          xZoom,
        };
        host.style.cursor = "grabbing";
      } else {
        return;
      }
      host.classList.add("chart-dragging");
      try { host.setPointerCapture(event.pointerId); } catch { /* Capture may be unavailable during teardown. */ }
      event.preventDefault();
      event.stopPropagation();
    };
    const endDrag = () => {
      drag = null;
      pendingPointer = null;
      if (dragFrame) window.cancelAnimationFrame(dragFrame);
      dragFrame = 0;
      host.classList.remove("chart-dragging");
      host.style.cursor = "";
    };
    const onDoubleClick = (event: MouseEvent) => {
      if (!isOverValueAxis(event as unknown as PointerEvent)) return;
      getLiveEchartsInstance()?.setOption({ yAxis: { min: "dataMin", max: "dataMax" } });
    };

    host.addEventListener("pointerdown", onPointerDown, true);
    host.addEventListener("dblclick", onDoubleClick);
    // Pointer capture keeps drag events flowing through document, so a second
    // host listener would process every drag move twice and make panning lag.
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", endDrag);
    document.addEventListener("pointercancel", endDrag);
    return () => {
      drag = null;
      pendingPointer = null;
      if (dragFrame) window.cancelAnimationFrame(dragFrame);
      dragFrame = 0;
      host.classList.remove("chart-dragging");
      host.style.cursor = "";
      host.removeEventListener("pointerdown", onPointerDown, true);
      host.removeEventListener("dblclick", onDoubleClick);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", endDrag);
      document.removeEventListener("pointercancel", endDrag);
      echartsInstanceRef.current = null;
    };
  }, [echartsOption, getLiveEchartsInstance, kind, open]);

  const resetChartView = useCallback(() => {
    if (kind === "echarts") {
      const instance = getLiveEchartsInstance();
      if (!instance || !fullscreenEchartsOption) return;
      instance.clear();
      instance.setOption(fullscreenEchartsOption);
      instance.resize();
      return;
    }

    const chart = chartRef.current?.chart;
    if (!chart || !chart.container) return;
    if (chartMode === "candlestick" && timeframe !== "1d" && intradayTimestampsRef.current.length > 0) {
      const timestamps = intradayTimestampsRef.current;
      const rangeOpt = chartRangeOptions[rangeSelection];
      let startIdx = 0;
      if (!rangeOpt || rangeOpt.type === "all") {
        const visibleBars = timeframe === "1m" ? 60 : timeframe === "5m" ? 72 : timeframe === "15m" ? 72 : timeframe === "30m" ? 72 : timestamps.length;
        startIdx = Math.max(0, timestamps.length - visibleBars);
      } else {
        const maxTs = timestamps[timestamps.length - 1];
        const minDate = new Date(maxTs);
        if (rangeOpt.type === "day") minDate.setDate(minDate.getDate() - rangeOpt.count);
        else if (rangeOpt.type === "week") minDate.setDate(minDate.getDate() - rangeOpt.count * 7);
        else if (rangeOpt.type === "month") minDate.setMonth(minDate.getMonth() - rangeOpt.count);
        else if (rangeOpt.type === "year") minDate.setFullYear(minDate.getFullYear() - rangeOpt.count);
        const cutoff = minDate.getTime();
        const foundIdx = timestamps.findIndex((ts) => ts >= cutoff);
        startIdx = foundIdx >= 0 ? foundIdx : 0;
      }
      chart.xAxis[0]?.setExtremes(startIdx, timestamps.length - 1, false, false);
      chart.yAxis.forEach((axis) => axis.setExtremes(undefined, undefined, false, false));
      chart.redraw(false);
      return;
    }
    applyChartRange(chart, rangeSelection);
    chart.yAxis.forEach((axis) => axis.setExtremes(undefined, undefined, false, false));
    chart.redraw(false);
  }, [chartMode, fullscreenEchartsOption, getLiveEchartsInstance, highchartsOptions, kind, rangeSelection, timeframe]);

  const applyGoToNavigation = useCallback(() => {
    const chart = chartRef.current?.chart;
    const xAxis = chart?.xAxis[0];
    if (!chart || !xAxis) return;
    const timestamps = intradayTimestampsRef.current;
    const isIntraday = chartMode === "candlestick" && timeframe !== "1d" && timestamps.length > 0;

    if (goToTab === "range" && goToFromDate && goToToDate) {
      const fromTs = new Date(`${goToFromDate}T00:00:00`).getTime();
      const toTs = new Date(`${goToToDate}T23:59:59`).getTime();
      if (!Number.isFinite(fromTs) || !Number.isFinite(toTs)) return;
      const minT = Math.min(fromTs, toTs);
      const maxT = Math.max(fromTs, toTs);
      if (isIntraday) {
        let startIdx = timestamps.findIndex((ts) => ts >= minT);
        if (startIdx < 0) startIdx = 0;
        let endIdx = timestamps.length - 1;
        for (let i = timestamps.length - 1; i >= 0; i--) {
          if (timestamps[i] <= maxT) { endIdx = i; break; }
        }
        xAxis.setExtremes(startIdx, Math.max(startIdx + 1, endIdx), false, false);
      } else {
        xAxis.setExtremes(minT, maxT, false, false);
      }
      chart.yAxis.forEach((axis) => axis.setExtremes(undefined, undefined, false, false));
      chart.redraw(false);
      setGoToOpen(false);
      return;
    }

    if (!goToDate) return;
    const targetTs = new Date(`${goToDate}T${goToTime || "09:15"}:00`).getTime();
    if (!Number.isFinite(targetTs)) return;

    if (isIntraday) {
      let nearestIdx = 0;
      let bestDiff = Infinity;
      timestamps.forEach((ts, idx) => {
        const d = Math.abs(ts - targetTs);
        if (d < bestDiff) { bestDiff = d; nearestIdx = idx; }
      });
      const halfSpan = 30;
      const startIdx = Math.max(0, nearestIdx - halfSpan);
      const endIdx = Math.min(timestamps.length - 1, Math.max(startIdx + 10, nearestIdx + halfSpan));
      xAxis.setExtremes(startIdx, endIdx, false, false);
    } else {
      const extremes = xAxis.getExtremes();
      const currentSpan = typeof extremes.max === "number" && typeof extremes.min === "number" && extremes.max > extremes.min
        ? extremes.max - extremes.min
        : 30 * 86_400_000;
      const span = Math.min(currentSpan, 45 * 86_400_000);
      xAxis.setExtremes(targetTs - span / 2, targetTs + span / 2, false, false);
    }
    chart.yAxis.forEach((axis) => axis.setExtremes(undefined, undefined, false, false));
    chart.redraw(false);
    setGoToOpen(false);
  }, [chartMode, goToDate, goToFromDate, goToTab, goToTime, goToToDate, timeframe]);

  if (!open) {
    return null;
  }

  return createPortal((
    <div
      className="modal-overlay chart-fullscreen-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          closeModal();
        }
      }}
    >
      <div className="chart-fullscreen-modal">
        <div className="chart-fullscreen-header">
          <div>
            <span className="eyebrow">CHART VIEW</span>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>

          <div className="chart-fullscreen-actions">
            {(kind === "highcharts" || kind === "stock") && (
              <div className="chart-view-toggle">
                <button
                  type="button"
                  className={
                    chartMode === "classic"
                      ? "chart-view-toggle-button active"
                      : "chart-view-toggle-button"
                  }
                  onClick={() => setChartMode("classic")}
                >
                  <LineChart size={14} />
                  Classic
                </button>

                <button
                  type="button"
                  className={
                    chartMode === "candlestick"
                      ? "chart-view-toggle-button active"
                      : "chart-view-toggle-button"
                  }
                  onClick={() => setChartMode("candlestick")}
                >
                  <ChartCandlestick size={14} />
                  Candlestick
                </button>
              </div>
            )}

            <button
              type="button"
              className="close-button"
              onClick={closeModal}
              aria-label="Close fullscreen chart"
            >
              <X size={19} />
            </button>
          </div>
        </div>

        <div className={`chart-fullscreen-body${chartMode === "candlestick" && title.toLowerCase().includes("wealth") ? " has-drawing-sidebar" : ""}`}>
          {timeInOutcome && title === "Profit & Loss Trend" && (
            <div className="chart-time-in-outcome" aria-label="Share of active trading days by gross result">
              <article className="profit"><span>Time in profit</span><strong>{timeInOutcome.totalDays ? `${timeInOutcome.profitPercent.toFixed(1)}%` : "—"}</strong><small>{timeInOutcome.profitDays} profitable {timeInOutcome.profitDays === 1 ? "day" : "days"}</small></article>
              <article className="loss"><span>Time in loss</span><strong>{timeInOutcome.totalDays ? `${timeInOutcome.lossPercent.toFixed(1)}%` : "—"}</strong><small>{timeInOutcome.lossDays} losing {timeInOutcome.lossDays === 1 ? "day" : "days"}</small></article>
              <p>Share of {timeInOutcome.totalDays} active trading days, based on each day’s gross net P&amp;L before costs.</p>
            </div>
          )}
          {(fullscreenHighchartsOptions || fullscreenEchartsOption) && (
            <div className="chart-toolbar-controls">
              <label className="chart-range-dropdown">
                <span>Range</span>
                <select
                  value={rangeSelection}
                  aria-label="Chart date range"
                  onChange={(event) => setRangeSelection(Number(event.target.value))}
                >
                  {chartRangeOptions.map((option, index) => (
                    <option key={`${option.type}-${option.count}`} value={index}>{option.label}</option>
                  ))}
                </select>
              </label>
              {chartMode === "candlestick" && fullscreenHighchartsOptions && (
                <label className="chart-range-dropdown">
                  <span>Time frame</span>
                  <select
                    value={timeframe}
                    aria-label="Chart candle time frame"
                    onChange={(event) => setTimeframe(event.target.value as ChartTimeframe)}
                  >
                    {CHART_TIMEFRAME_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </label>
              )}
              <button type="button" className="chart-reset-view-button" onClick={resetChartView}>
                <RotateCcw size={14} />
                <span>Reset view</span>
              </button>
              {chartMode === "candlestick" && fullscreenHighchartsOptions && (
                <>
                  <button type="button" className={`chart-reset-view-button chart-indicators-button${safeIndicators.length ? " has-active" : ""}`} onClick={() => setIndicatorsModalOpen(true)}>
                    <SlidersHorizontal size={14} />
                    <span>Indicators ({safeIndicators.length}/{MAX_ACTIVE_INDICATORS})</span>
                  </button>
                  <button type="button" className="chart-reset-view-button chart-candle-colors-button" onClick={() => setCandleColorsOpen(true)} title="Customize bullish & bearish candle colors">
                    <Palette size={14} />
                    <span>Candles</span>
                    <span className="chart-candle-color-dots" aria-hidden="true">
                      <i style={{ background: candleColors.up }} />
                      <i style={{ background: candleColors.down }} />
                    </span>
                  </button>
                  <button type="button" className="chart-reset-view-button" onClick={() => setGoToOpen(true)} title="Go to a specific date or custom date range">
                    <CalendarDays size={14} />
                    <span>Go to</span>
                  </button>
                </>
              )}
              {chartMode === "candlestick" && safeIndicators.length > 0 && (
                <div className="chart-active-indicators-strip" aria-label="Active indicators">
                  {safeIndicators.map((ind) => (
                    <span key={ind.id} className={`chart-indicator-pill${ind.visible ? "" : " muted"}`} style={{ borderColor: ind.color }}>
                      <i style={{ background: ind.color }} />
                      <span>{ind.type === "vwap" ? "VWAP" : `${INDICATOR_LABELS[ind.type]}(${ind.period})`}</span>
                      <button type="button" title={ind.visible ? "Hide indicator" : "Show indicator"} aria-label={ind.visible ? "Hide indicator" : "Show indicator"} onClick={() => updateIndicator(ind.id, { visible: !ind.visible })}>
                        {ind.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                      </button>
                      <button type="button" title="Remove indicator" aria-label="Remove indicator" onClick={() => removeIndicator(ind.id)}>
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
          {chartMode === "candlestick" && title.toLowerCase().includes("wealth") && <div className="chart-drawing-tools" role="toolbar" aria-orientation="vertical" aria-label="Candlestick drawing tools">
            <button type="button" className={drawingTool === "select" ? "active" : ""} aria-pressed={drawingTool === "select"} title="Select, move, and edit drawings" onClick={() => setDrawingTool("select")}><MousePointer2 size={17} /><span>Select</span></button>
            <button type="button" className={drawingTool === "trendline" ? "active" : ""} aria-pressed={drawingTool === "trendline"} title="Draw trend line" onClick={() => setDrawingTool("trendline")}><TrendingUp size={17} /><span>Trend line</span></button>
            <button type="button" className={drawingTool === "ray" ? "active" : ""} aria-pressed={drawingTool === "ray"} title="Draw extending ray" onClick={() => setDrawingTool("ray")}><MoveUpRight size={17} /><span>Ray</span></button>
            <button type="button" className={drawingTool === "arrow" ? "active" : ""} aria-pressed={drawingTool === "arrow"} title="Draw arrow pointer" onClick={() => setDrawingTool("arrow")}><ArrowUpRight size={17} /><span>Arrow</span></button>
            <button type="button" className={drawingTool === "channel" ? "active" : ""} aria-pressed={drawingTool === "channel"} title="Draw parallel channel" onClick={() => setDrawingTool("channel")}><Activity size={17} /><span>Channel</span></button>
            <button type="button" className={drawingTool === "rectangle" ? "active" : ""} aria-pressed={drawingTool === "rectangle"} title="Draw rectangle zone" onClick={() => setDrawingTool("rectangle")}><Square size={17} /><span>Rectangle</span></button>
            <button type="button" className={drawingTool === "fibonacci" ? "active" : ""} aria-pressed={drawingTool === "fibonacci"} title="Draw Fibonacci retracement levels" onClick={() => setDrawingTool("fibonacci")}><Percent size={17} /><span>Fib retracement</span></button>
            <button type="button" className={drawingTool === "horizontal" ? "active" : ""} aria-pressed={drawingTool === "horizontal"} title="Draw horizontal price level" onClick={() => setDrawingTool("horizontal")}><Minus size={17} /><span>Horizontal line</span></button>
            <button type="button" className={drawingTool === "vertical" ? "active" : ""} aria-pressed={drawingTool === "vertical"} title="Draw vertical date marker" onClick={() => setDrawingTool("vertical")}><SeparatorVertical size={17} /><span>Vertical line</span></button>
            <button type="button" className={drawingTool === "measure" ? "active" : ""} aria-pressed={drawingTool === "measure"} title="Measure price points and percentage" onClick={() => setDrawingTool("measure")}><Ruler size={17} /><span>Measure</span></button>
            <button type="button" className={drawingTool === "position" ? "active" : ""} aria-pressed={drawingTool === "position"} title="Risk / Reward target & stop zone" onClick={() => setDrawingTool("position")}><Scale size={17} /><span>Risk/Reward</span></button>
            <button type="button" className={drawingTool === "brush" ? "active" : ""} aria-pressed={drawingTool === "brush"} title="Freehand brush" onClick={() => setDrawingTool("brush")}><Pencil size={17} /><span>Brush</span></button>
            <button type="button" className={drawingTool === "text" ? "active" : ""} aria-pressed={drawingTool === "text"} title="Place text note on chart" onClick={() => setDrawingTool("text")}><Type size={17} /><span>Text note</span></button>
            <span className="chart-drawing-tools-separator" aria-hidden="true" />
            <button type="button" className={snapToOhlc ? "active" : ""} aria-pressed={snapToOhlc} title="Magnet: snap to candle OHLC" onClick={() => setSnapToOhlc((v) => !v)}><Magnet size={16} /><span>Snap OHLC</span></button>
            <button type="button" className={!drawingsVisible ? "active" : ""} aria-pressed={!drawingsVisible} title={drawingsVisible ? "Hide all drawings" : "Show all drawings"} onClick={() => setDrawingsVisible((v) => !v)}>{drawingsVisible ? <Eye size={16} /> : <EyeOff size={16} />}<span>{drawingsVisible ? "Hide" : "Show"}</span></button>
            <label title="Drawing color"><span className="sr-only">Drawing color</span><input type="color" value={selectedDrawing ? selectedDrawing.color : drawingColor} onChange={(event) => { const next = event.target.value; setDrawingColor(next); if (selectedDrawing) updateSelectedDrawing({ color: next }); }} /></label>
            <label className="chart-tool-width-label" title="Line width"><span className="sr-only">Line width</span><select value={selectedDrawing ? selectedDrawing.width : drawingWidth} onChange={(event) => { const next = Number(event.target.value); setDrawingWidth(next); if (selectedDrawing) updateSelectedDrawing({ width: next }); }} aria-label="Drawing line width"><option value={1}>1px</option><option value={2}>2px</option><option value={3}>3px</option><option value={4}>4px</option></select></label>
            <label className="chart-tool-width-label" title="Line style"><span className="sr-only">Line style</span><select value={selectedDrawing ? (selectedDrawing.style ?? "solid") : drawingLineStyle} onChange={(event) => { const next = event.target.value as DrawingLineStyle; setDrawingLineStyle(next); if (selectedDrawing) updateSelectedDrawing({ style: next }); }} aria-label="Drawing line style"><option value="solid">───</option><option value="dashed">- - -</option><option value="dotted">···</option></select></label>
            <span className="chart-drawing-tools-separator" aria-hidden="true" />
            <button type="button" title="Undo last drawing or edit (Ctrl+Z)" aria-label="Undo last drawing or edit" onClick={undoDrawingChange} disabled={!undoStackRef.current.length}><Undo2 size={17} /><span>Undo</span></button>
            <button type="button" title="Delete selected drawing (asks confirmation)" aria-label="Delete selected drawing" onClick={() => { if (selectedDrawingId) setPendingDeleteId(selectedDrawingId); }} disabled={!selectedDrawingId}><Trash2 size={17} /><span>Delete selected</span></button>
            <button type="button" title="Remove drawings (choose which drawing or clear all)" aria-label="Remove drawings" onClick={() => setRemoveDialogOpen(true)} disabled={!safeDrawings.length}><X size={17} /><span>Remove drawings</span></button>
          </div>}
          {chartMode === "candlestick" && title.toLowerCase().includes("wealth") && selectedDrawing && (
            <div className="chart-drawing-inspector" role="region" aria-label="Edit selected drawing">
              <span className="chart-inspector-title">{DRAWING_TOOL_LABELS[selectedDrawing.tool]}</span>
              <input type="color" title="Change color" value={selectedDrawing.color} onChange={(event) => updateSelectedDrawing({ color: event.target.value })} />
              <select title="Line width" value={selectedDrawing.width} onChange={(event) => updateSelectedDrawing({ width: Number(event.target.value) })}>
                <option value={1}>1px</option><option value={2}>2px</option><option value={3}>3px</option><option value={4}>4px</option>
              </select>
              {selectedDrawing.tool !== "text" && (
                <select title="Line style" value={selectedDrawing.style ?? "solid"} onChange={(event) => updateSelectedDrawing({ style: event.target.value as DrawingLineStyle })}>
                  <option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option>
                </select>
              )}
              {selectedDrawing.tool === "text" && (
                <button type="button" onClick={() => { setPendingTextPoint({ x: selectedDrawing.start.x, y: selectedDrawing.start.y, existingId: selectedDrawing.id }); setPendingTextValue(selectedDrawing.text ?? ""); }}>Edit text</button>
              )}
              <button type="button" title={selectedDrawing.locked ? "Unlock position" : "Lock position"} onClick={() => updateSelectedDrawing({ locked: !selectedDrawing.locked })}>
                {selectedDrawing.locked ? <Unlock size={13} /> : <Lock size={13} />} {selectedDrawing.locked ? "Unlock" : "Lock"}
              </button>
              <button type="button" title="Duplicate drawing" onClick={duplicateSelectedDrawing}><Copy size={13} /> Duplicate</button>
              <button type="button" className="danger" title="Delete this drawing" onClick={() => setPendingDeleteId(selectedDrawing.id)}><Trash2 size={13} /> Delete</button>
            </div>
          )}
          {goToOpen && (() => {
            const year = goToMonthCursor.getFullYear();
            const month = goToMonthCursor.getMonth();
            const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
            const daysInMonth = new Date(year, month + 1, 0).getDate();
            const cells: Array<number | null> = [
              ...Array.from({ length: firstWeekday }, () => null),
              ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
            ];
            return (
              <div className="chart-tool-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setGoToOpen(false); }}>
                <div className="chart-tool-dialog chart-goto-dialog" role="dialog" aria-modal="true" aria-label="Go to date">
                  <div className="chart-goto-header">
                    <h3>Go to</h3>
                    <button type="button" className="chart-goto-close" aria-label="Close Go to dialog" onClick={() => setGoToOpen(false)}><X size={16} /></button>
                  </div>
                  <div className="chart-goto-tabs" role="tablist">
                    <button type="button" role="tab" aria-selected={goToTab === "date"} className={goToTab === "date" ? "active" : ""} onClick={() => setGoToTab("date")}>Date</button>
                    <button type="button" role="tab" aria-selected={goToTab === "range"} className={goToTab === "range" ? "active" : ""} onClick={() => setGoToTab("range")}>Custom range</button>
                  </div>
                  {goToTab === "date" ? (
                    <>
                      <div className="chart-goto-inputs">
                        <input type="date" value={goToDate} onChange={(e) => { setGoToDate(e.target.value); const parsed = new Date(`${e.target.value}T00:00:00`); if (Number.isFinite(parsed.getTime())) setGoToMonthCursor(new Date(parsed.getFullYear(), parsed.getMonth(), 1)); }} aria-label="Target date" />
                        <input type="time" value={goToTime} onChange={(e) => setGoToTime(e.target.value)} aria-label="Target time" />
                      </div>
                      <div className="chart-goto-calendar">
                        <div className="chart-goto-cal-nav">
                          <button type="button" aria-label="Previous month" onClick={() => setGoToMonthCursor(new Date(year, month - 1, 1))}><ChevronLeft size={15} /></button>
                          <strong>{goToMonthCursor.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</strong>
                          <button type="button" aria-label="Next month" onClick={() => setGoToMonthCursor(new Date(year, month + 1, 1))}><ChevronRight size={15} /></button>
                        </div>
                        <div className="chart-goto-weekdays">
                          {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => <span key={d}>{d}</span>)}
                        </div>
                        <div className="chart-goto-days">
                          {cells.map((day, idx) => {
                            if (day === null) return <span key={`empty-${idx}`} />;
                            const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                            const active = goToDate === iso;
                            return (
                              <button
                                type="button"
                                key={iso}
                                className={active ? "active" : ""}
                                onClick={() => setGoToDate(iso)}
                              >
                                {day}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="chart-goto-range-inputs">
                      <label>
                        <span>From date</span>
                        <input type="date" value={goToFromDate} onChange={(e) => setGoToFromDate(e.target.value)} />
                      </label>
                      <label>
                        <span>To date</span>
                        <input type="date" value={goToToDate} onChange={(e) => setGoToToDate(e.target.value)} />
                      </label>
                    </div>
                  )}
                  <div className="chart-tool-dialog-actions">
                    <button type="button" className="secondary" onClick={() => setGoToOpen(false)}>Cancel</button>
                    <button type="button" className="primary" onClick={applyGoToNavigation} disabled={goToTab === "date" ? !goToDate : (!goToFromDate || !goToToDate)}>Go to</button>
                  </div>
                </div>
              </div>
            );
          })()}
          {candleColorsOpen && (
            <div className="chart-tool-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setCandleColorsOpen(false); }}>
              <div className="chart-tool-dialog chart-indicators-dialog" role="dialog" aria-modal="true" aria-label="Candle colors">
                <h3>Candlestick colors</h3>
                <p>Customize bullish (profit) and bearish (loss) candle body &amp; wick colors.</p>
                <div className="chart-indicator-presets">
                  <button type="button" onClick={() => setCandleColors({ up: "#00c896", down: "#7c3aed" })}>FinTrack Default</button>
                  <button type="button" onClick={() => setCandleColors({ up: "#089981", down: "#f23645" })}>TradingView</button>
                  <button type="button" onClick={() => setCandleColors({ up: "#22d3ee", down: "#f43f5e" })}>Cyan / Rose</button>
                  <button type="button" onClick={() => setCandleColors({ up: "#10b981", down: "#f59e0b" })}>Emerald / Amber</button>
                </div>
                <div className="chart-candle-color-pickers">
                  <label>
                    <span>Bullish (Up) candle</span>
                    <input type="color" value={candleColors.up} onChange={(event) => setCandleColors({ ...candleColors, up: event.target.value })} />
                  </label>
                  <label>
                    <span>Bearish (Down) candle</span>
                    <input type="color" value={candleColors.down} onChange={(event) => setCandleColors({ ...candleColors, down: event.target.value })} />
                  </label>
                </div>
                <div className="chart-tool-dialog-actions">
                  <button type="button" className="secondary" onClick={() => setCandleColors({ up: "#00c896", down: "#7c3aed" })}>Reset default</button>
                  <button type="button" className="primary" onClick={() => setCandleColorsOpen(false)}>Done</button>
                </div>
              </div>
            </div>
          )}
          {indicatorsModalOpen && (
            <div className="chart-tool-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setIndicatorsModalOpen(false); }}>
              <div className="chart-tool-dialog chart-indicators-dialog" role="dialog" aria-modal="true" aria-label="Chart indicators">
                <h3>Indicators ({safeIndicators.length}/{MAX_ACTIVE_INDICATORS})</h3>
                <p>Add up to {MAX_ACTIVE_INDICATORS} indicators simultaneously (EMA, SMA, WMA, Bollinger Bands, or VWAP).</p>
                <div className="chart-indicator-presets">
                  <button type="button" disabled={safeIndicators.length >= MAX_ACTIVE_INDICATORS} onClick={() => addIndicator("ema", 9, "#22d3ee")}>+ EMA 9</button>
                  <button type="button" disabled={safeIndicators.length >= MAX_ACTIVE_INDICATORS} onClick={() => addIndicator("ema", 20, "#f59e0b")}>+ EMA 20</button>
                  <button type="button" disabled={safeIndicators.length >= MAX_ACTIVE_INDICATORS} onClick={() => addIndicator("ema", 50, "#a78bfa")}>+ EMA 50</button>
                  <button type="button" disabled={safeIndicators.length >= MAX_ACTIVE_INDICATORS} onClick={() => addIndicator("sma", 20, "#34d399")}>+ SMA 20</button>
                  <button type="button" disabled={safeIndicators.length >= MAX_ACTIVE_INDICATORS} onClick={() => addIndicator("bb", 20, "#60a5fa")}>+ Bollinger (20)</button>
                </div>
                <div className="chart-indicator-add-row">
                  <select value={newIndicatorType} onChange={(event) => setNewIndicatorType(event.target.value as IndicatorType)} aria-label="Indicator type">
                    <option value="ema">EMA</option>
                    <option value="sma">SMA</option>
                    <option value="wma">WMA</option>
                    <option value="bb">Bollinger Bands</option>
                    <option value="vwap">Session Avg (VWAP)</option>
                  </select>
                  {newIndicatorType !== "vwap" && (
                    <input type="number" min={2} max={200} value={newIndicatorPeriod} onChange={(event) => setNewIndicatorPeriod(Number(event.target.value))} aria-label="Period" placeholder="Period" />
                  )}
                  <input type="color" value={newIndicatorColor} onChange={(event) => setNewIndicatorColor(event.target.value)} aria-label="Indicator color" />
                  <button type="button" className="primary" disabled={safeIndicators.length >= MAX_ACTIVE_INDICATORS} onClick={() => addIndicator(newIndicatorType, newIndicatorPeriod, newIndicatorColor)}>
                    <Plus size={13} /> Add
                  </button>
                </div>
                {safeIndicators.length > 0 && (
                  <ul className="chart-remove-list">
                    {safeIndicators.map((ind) => (
                      <li key={ind.id}>
                        <input type="color" value={ind.color} onChange={(event) => updateIndicator(ind.id, { color: event.target.value })} aria-label="Edit indicator color" />
                        <span className="chart-remove-meta">
                          <strong>{INDICATOR_LABELS[ind.type]}</strong>
                          <small>{ind.type === "vwap" ? "Cumulative session average" : `Period: ${ind.period}`}</small>
                        </span>
                        {ind.type !== "vwap" && (
                          <input type="number" className="chart-indicator-period-edit" min={2} max={200} value={ind.period} onChange={(event) => updateIndicator(ind.id, { period: Math.max(2, Math.min(200, Number(event.target.value) || 20)) })} aria-label="Edit period" />
                        )}
                        <button type="button" onClick={() => updateIndicator(ind.id, { visible: !ind.visible })}>{ind.visible ? "Hide" : "Show"}</button>
                        <button type="button" className="danger" onClick={() => removeIndicator(ind.id)}>Remove</button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="chart-tool-dialog-actions">
                  <button type="button" className="secondary" onClick={() => setIndicatorsModalOpen(false)}>Done</button>
                </div>
              </div>
            </div>
          )}
          {pendingTextPoint && (
            <div className="chart-tool-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setPendingTextPoint(null); setPendingTextValue(""); } }}>
              <div className="chart-tool-dialog" role="dialog" aria-modal="true" aria-label={pendingTextPoint.existingId ? "Edit text note" : "Add text note"}>
                <h3>{pendingTextPoint.existingId ? "Edit chart note" : "Add chart note"}</h3>
                <p>Write a short annotation to display at this price &amp; date.</p>
                <input
                  type="text"
                  autoFocus
                  maxLength={60}
                  placeholder="e.g. Breakout level, Key support…"
                  value={pendingTextValue}
                  onChange={(event) => setPendingTextValue(event.target.value)}
                  onKeyDown={(event) => { if (event.key === "Enter") savePendingTextNote(); if (event.key === "Escape") { setPendingTextPoint(null); setPendingTextValue(""); } }}
                />
                <div className="chart-tool-dialog-actions">
                  <button type="button" className="secondary" onClick={() => { setPendingTextPoint(null); setPendingTextValue(""); }}>Cancel</button>
                  <button type="button" className="primary" onClick={savePendingTextNote} disabled={!pendingTextValue.trim()}>Save note</button>
                </div>
              </div>
            </div>
          )}
          {pendingDeleteId && (
            <div className="chart-tool-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPendingDeleteId(null); }}>
              <div className="chart-tool-dialog" role="dialog" aria-modal="true" aria-label="Confirm remove drawing">
                <h3>Remove this drawing?</h3>
                <p>Are you sure you want to remove <strong>{(() => { const d = safeDrawings.find((item) => item.id === pendingDeleteId); return d ? `${DRAWING_TOOL_LABELS[d.tool]}${d.text ? ` “${d.text}”` : ""}` : "this drawing"; })()}</strong>? You can undo with Ctrl+Z.</p>
                <div className="chart-tool-dialog-actions">
                  <button type="button" className="secondary" onClick={() => setPendingDeleteId(null)}>Cancel</button>
                  <button type="button" className="danger" onClick={() => { removeDrawingById(pendingDeleteId); setPendingDeleteId(null); }}>Remove</button>
                </div>
              </div>
            </div>
          )}
          {removeDialogOpen && (
            <div className="chart-tool-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setRemoveDialogOpen(false); }}>
              <div className="chart-tool-dialog" role="dialog" aria-modal="true" aria-label="Manage and remove drawings">
                <h3>Remove drawings</h3>
                <p>Choose which drawing to remove, or clear all {safeDrawings.length} drawings.</p>
                <ul className="chart-remove-list">
                  {safeDrawings.map((drawing, index) => (
                    <li key={drawing.id}>
                      <span className="chart-remove-swatch" style={{ background: drawing.color }} />
                      <span className="chart-remove-meta">
                        <strong>{DRAWING_TOOL_LABELS[drawing.tool]}{drawing.text ? ` — “${drawing.text}”` : ` #${index + 1}`}</strong>
                        <small>{formatCurrency(drawing.start.y, currency)} · {new Date(drawing.start.x).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" })}</small>
                      </span>
                      <button type="button" className="danger" onClick={() => { setRemoveDialogOpen(false); setPendingDeleteId(drawing.id); }}>Remove</button>
                    </li>
                  ))}
                </ul>
                <div className="chart-tool-dialog-actions">
                  <button type="button" className="secondary" onClick={() => setRemoveDialogOpen(false)}>Close</button>
                  <button type="button" className="danger" onClick={() => { commitDrawings([]); setSelectedDrawingId(null); setRemoveDialogOpen(false); }}>Clear all ({safeDrawings.length})</button>
                </div>
              </div>
            </div>
          )}
          {chartMode === "candlestick" && candleReadout && (
            candleReadoutExpanded ? <section className="chart-candle-readout" aria-label="Selected candle values">
              <header className="chart-candle-readout-header">
                <time dateTime={new Date(candleReadout.x).toISOString()}>{new Date(candleReadout.x).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase()}</time>
                <button type="button" className="chart-candle-readout-toggle" onClick={() => setCandleReadoutExpanded(false)} aria-expanded="true" aria-label="Hide candle details">Hide details <ChevronDown size={13} /></button>
              </header>
              <div className="chart-candle-readout-period" aria-label="Candle start and end time">
                <span>Start <strong>{formatCandleTime(candleReadout.start)}</strong></span>
                <span>End <strong>{formatCandleTime(candleReadout.end)}</strong></span>
              </div>
              <div className="chart-candle-readout-values">
                <span>Open <strong>{formatCandleValue(candleReadout.open)}</strong></span>
                <span>Low <strong className="low">{formatCandleValue(candleReadout.low)}</strong></span>
                <span>High <strong className="high">{formatCandleValue(candleReadout.high)}</strong></span>
                <span>Close <strong className={candleReadout.close >= candleReadout.open ? "high" : "low"}>{formatCandleValue(candleReadout.close)}</strong></span>
              </div>
            </section> : <button type="button" className="chart-candle-readout-show" onClick={() => setCandleReadoutExpanded(true)} aria-expanded="false" aria-label="Show candle details"><ChevronDown size={14} /> Show details</button>
          )}
          {chartMode === "classic" && fullscreenHighchartsOptions ? (
            <HighchartsChart
              ref={chartRef}
              key="fullscreen-classic-chart"
              highcharts={Highcharts}
              constructorType="chart"
              allowChartUpdate={false}
              options={fullscreenHighchartsOptions}
              containerProps={{
                style: {
                  width: "100%",
                  height: "100%",
                },
              }}
            />
          ) : chartMode === "candlestick" && fullscreenHighchartsOptions ? (
            <HighchartsChart
              key={`fullscreen-candlestick-chart-${compactChartViewport ? "mobile" : "wide"}-${timeframe}`}
              ref={chartRef}
              highcharts={
                chartMode === "candlestick"
                  ? HighchartsStock
                  : Highcharts
              }
              // A regular chart canvas avoids Highstock's reserved navigator
              // strip; the toolbar applies date ranges directly to the axis.
              constructorType="chart"
              allowChartUpdate
              options={fullscreenHighchartsOptions}
              containerProps={{
                id: "fullscreen-chart-range-navigator",
                style: {
                  width: "100%",
                  height: "100%",
                },
              }}
            />
          ) : echartsOption ? (
            <div ref={echartsHostRef} className="fullscreen-echarts-host" style={{ width: "100%", height: "100%" }}>
              <EChartsChart
                option={fullscreenEchartsOption}
                onChartReady={(instance) => { if (!instance.isDisposed()) echartsInstanceRef.current = instance; }}
                style={{ width: "100%", height: "100%" }}
                notMerge
                lazyUpdate
              />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  ), document.body);
};

export default ChartFullscreenModal;
