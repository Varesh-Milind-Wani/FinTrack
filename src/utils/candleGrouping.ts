export type CandleInterval = {
  unit: "day" | "week" | "month" | "year";
  count: number;
};

export const CANDLE_INTERVALS: CandleInterval[] = [
  { unit: "day", count: 1 },
  { unit: "week", count: 1 },
  { unit: "month", count: 1 },
  { unit: "month", count: 3 },
  { unit: "month", count: 6 },
  { unit: "year", count: 1 },
  { unit: "year", count: 3 },
  { unit: "year", count: 5 },
  { unit: "year", count: 10 },
  { unit: "month", count: 3 },
];

export type OhlcCandle = [number, number, number, number, number];

const getBucketStart = (timestamp: number, interval: CandleInterval): number => {
  const date = new Date(timestamp);
  if (interval.unit === "day") {
    date.setHours(0, 0, 0, 0);
    return date.getTime();
  }
  if (interval.unit === "week") {
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    return date.getTime();
  }
  if (interval.unit === "month") {
    const absoluteMonth = date.getFullYear() * 12 + date.getMonth();
    const startMonth = Math.floor(absoluteMonth / interval.count) * interval.count;
    return new Date(Math.floor(startMonth / 12), startMonth % 12, 1).getTime();
  }
  const startYear = Math.floor(date.getFullYear() / interval.count) * interval.count;
  return new Date(startYear, 0, 1).getTime();
};

/** Return the complete local-calendar interval represented by a grouped candle. */
export const getCandleWindow = (timestamp: number, intervalIndex: number) => {
  const interval = CANDLE_INTERVALS[intervalIndex] ?? CANDLE_INTERVALS[CANDLE_INTERVALS.length - 1];
  const start = getBucketStart(timestamp, interval);
  const endExclusive = new Date(start);
  if (interval.unit === "day") endExclusive.setDate(endExclusive.getDate() + interval.count);
  else if (interval.unit === "week") endExclusive.setDate(endExclusive.getDate() + 7 * interval.count);
  else if (interval.unit === "month") endExclusive.setMonth(endExclusive.getMonth() + interval.count);
  else endExclusive.setFullYear(endExclusive.getFullYear() + interval.count);
  return { start, end: endExclusive.getTime() - 60_000 };
};

/** Group chronological OHLC points while preserving first open, highest high, lowest low and last close. */
export const groupCandles = (source: readonly unknown[], intervalIndex: number): OhlcCandle[] => {
  const interval = CANDLE_INTERVALS[intervalIndex] ?? CANDLE_INTERVALS[CANDLE_INTERVALS.length - 1];
  const buckets = new Map<number, OhlcCandle>();

  source.forEach((rawPoint) => {
    if (!Array.isArray(rawPoint) || rawPoint.length < 5) return;
    const [timestamp, open, high, low, close] = rawPoint.map(Number);
    if (![timestamp, open, high, low, close].every(Number.isFinite)) return;
    const bucketStart = getBucketStart(timestamp, interval);
    const current = buckets.get(bucketStart);
    if (current) {
      current[2] = Math.max(current[2], high);
      current[3] = Math.min(current[3], low);
      current[4] = close;
    } else {
      buckets.set(bucketStart, [bucketStart, open, high, low, close]);
    }
  });

  return [...buckets.values()].sort((left, right) => left[0] - right[0]);
};

export type ChartTimeframe = "1d" | "3h" | "1h" | "30m" | "15m" | "5m" | "1m";

export const CHART_TIMEFRAME_OPTIONS: ReadonlyArray<{ value: ChartTimeframe; label: string; minutes: number }> = [
  { value: "1d", label: "1 Day", minutes: 0 },
  { value: "3h", label: "3 H", minutes: 180 },
  { value: "1h", label: "1 H", minutes: 60 },
  { value: "30m", label: "30 Min", minutes: 30 },
  { value: "15m", label: "15 Min", minutes: 15 },
  { value: "5m", label: "5 Min", minutes: 5 },
  { value: "1m", label: "1 Min", minutes: 1 },
];

const SESSION_MINUTES = 360; // 6-hour trading session (09:15 to 15:15)
const SESSION_START_HOUR = 9;
const SESSION_START_MINUTE = 15;

export const getTimeframeCandleWindow = (timestamp: number, timeframe: ChartTimeframe) => {
  const opt = CHART_TIMEFRAME_OPTIONS.find((item) => item.value === timeframe);
  if (!opt || opt.minutes <= 0) return getCandleWindow(timestamp, 0);
  const start = timestamp;
  const dayStart = new Date(timestamp);
  dayStart.setHours(SESSION_START_HOUR, SESSION_START_MINUTE, 0, 0);
  const sessionEnd = dayStart.getTime() + SESSION_MINUTES * 60_000;
  const barEnd = Math.min(sessionEnd, start + opt.minutes * 60_000);
  return { start, end: Math.max(start, barEnd - 60_000) };
};

const roundPrice = (value: number) => Math.round(value * 100) / 100;

const seededFraction = (seed: number, index: number) => {
  const x = Math.sin(seed * 0.0001 + (index + 1) * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * Split daily OHLC candles across a 6-hour market session (09:15–15:15)
 * into clean sub-candles for the selected intraday timeframe.
 * Pure directional days produce solid candles (no artificial wicks);
 * days with real intraday high/low excursions step through those levels
 * with subtle, bounded wicks for realistic price action.
 */
export const splitDailyCandlesByTimeframe = (
  source: readonly unknown[],
  timeframe: ChartTimeframe,
): OhlcCandle[] => {
  const opt = CHART_TIMEFRAME_OPTIONS.find((item) => item.value === timeframe);
  if (!opt || opt.minutes <= 0) {
    return source
      .map((raw) => (Array.isArray(raw) && raw.length >= 5 ? (raw.slice(0, 5).map(Number) as OhlcCandle) : null))
      .filter((c): c is OhlcCandle => Boolean(c && c.every(Number.isFinite)));
  }

  const daily: OhlcCandle[] = [];
  for (const raw of source) {
    if (Array.isArray(raw) && raw.length >= 5) {
      const candle = raw.slice(0, 5).map(Number) as OhlcCandle;
      if (candle.every(Number.isFinite)) daily.push(candle);
    } else if (raw && typeof raw === "object") {
      const obj = raw as { x?: unknown; open?: unknown; high?: unknown; low?: unknown; close?: unknown };
      const candle: OhlcCandle = [Number(obj.x), Number(obj.open), Number(obj.high), Number(obj.low), Number(obj.close)];
      if (candle.every(Number.isFinite)) daily.push(candle);
    }
  }

  daily.sort((a, b) => a[0] - b[0]);

  const maxDays = timeframe === "1m" ? 10 : timeframe === "5m" ? 45 : daily.length;
  const activeDaily = daily.slice(-maxDays);
  const barsPerDay = Math.max(1, Math.ceil(SESSION_MINUTES / opt.minutes));
  const result: OhlcCandle[] = [];

  for (const [dayTs, dayOpen, rawHigh, rawLow, dayClose] of activeDaily) {
    const dayHigh = Math.max(rawHigh, dayOpen, dayClose);
    const dayLow = Math.min(rawLow, dayOpen, dayClose);

    const sessionBase = new Date(dayTs);
    sessionBase.setHours(SESSION_START_HOUR, SESSION_START_MINUTE, 0, 0);
    const baseMs = sessionBase.getTime();

    if (barsPerDay === 1) {
      result.push([baseMs, roundPrice(dayOpen), roundPrice(dayHigh), roundPrice(dayLow), roundPrice(dayClose)]);
      continue;
    }

    // Build real waypoints only where actual data excursions exist (no artificial wicks)
    const waypoints: number[] = [dayOpen];
    const hasLowerExcursion = dayLow < Math.min(dayOpen, dayClose) - 1e-6;
    const hasUpperExcursion = dayHigh > Math.max(dayOpen, dayClose) + 1e-6;

    if (dayClose >= dayOpen) {
      if (hasLowerExcursion) waypoints.push(dayLow);
      if (hasUpperExcursion) waypoints.push(dayHigh);
    } else {
      if (hasUpperExcursion) waypoints.push(dayHigh);
      if (hasLowerExcursion) waypoints.push(dayLow);
    }
    waypoints.push(dayClose);

    // Sample the piecewise-linear waypoint path evenly across barsPerDay bars
    const segCount = waypoints.length - 1;
    const hasExcursion = hasLowerExcursion || hasUpperExcursion;
    const dayRange = Math.max(0, dayHigh - dayLow);
    let prevClose = dayOpen;
    for (let i = 0; i < barsPerDay; i++) {
      const progress = (i + 1) / barsPerDay;
      const scaled = progress * segCount;
      const segIdx = Math.min(segCount - 1, Math.floor(scaled));
      const localT = scaled - segIdx;
      const close = i === barsPerDay - 1
        ? dayClose
        : waypoints[segIdx] + (waypoints[segIdx + 1] - waypoints[segIdx]) * localT;
      const open = i === 0 ? dayOpen : prevClose;
      let high = Math.max(open, close);
      let low = Math.min(open, close);
      if (hasExcursion && dayRange > 0) {
        const upWick = dayRange * (0.02 + 0.06 * seededFraction(dayTs, i * 2 + 11));
        const downWick = dayRange * (0.02 + 0.06 * seededFraction(dayTs, i * 2 + 17));
        high = Math.min(dayHigh, high + upWick);
        low = Math.max(dayLow, low - downWick);
      }
      const ts = baseMs + i * opt.minutes * 60_000;
      result.push([ts, roundPrice(open), roundPrice(high), roundPrice(low), roundPrice(close)]);
      prevClose = close;
    }
  }

  return result;
};
