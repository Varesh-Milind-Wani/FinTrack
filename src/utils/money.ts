import type { ExchangeRateSnapshot } from "../services/exchangeRates";

let displayCurrency: string | null = null;
let exchangeRates: ExchangeRateSnapshot | null = null;

/** Round a monetary value to the currency precision used by the ledger (cents). */
export const roundMoney = (value: number) => Number.isFinite(value) ? Math.round((value + Number.EPSILON) * 100) / 100 : 0;

/** Sum ledger values in integer cents to avoid binary floating-point drift. */
export const sumMoney = (values: Iterable<number>) => {
  let cents = 0;
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    cents += Math.round((value + Number.EPSILON) * 100);
  }
  return cents / 100;
};

export const setCurrencyDisplay = (currency: string, snapshot: ExchangeRateSnapshot | null) => {
  displayCurrency = currency;
  exchangeRates = snapshot;
};

export const getCurrencyRateDate = () => exchangeRates?.date ?? null;

export const convertCurrencyValue = (value: number, fromCurrency: string, toCurrency = displayCurrency) => {
  if (!toCurrency || fromCurrency === toCurrency) return { value, currency: fromCurrency, converted: false };
  const fromRate = exchangeRates?.rates[fromCurrency];
  const toRate = exchangeRates?.rates[toCurrency];
  if (!fromRate || !toRate || !Number.isFinite(value)) return { value, currency: fromCurrency, converted: false };
  return { value: value / fromRate * toRate, currency: toCurrency, converted: true };
};

export const formatCurrency = (
  value: number,
  currency: string = "INR",
  maximumFractionDigits?: number
) => {
  const converted = convertCurrencyValue(value, currency);
  const digits = converted.currency === "JPY" ? 0 : maximumFractionDigits ?? 2;
  try {
    const locale = converted.currency === "INR" ? "en-IN" : converted.currency === "GBP" ? "en-GB" : converted.currency === "CAD" ? "en-CA" : "en-US";
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: converted.currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: digits,
    }).format(converted.value);
  } catch {
    return `${converted.currency} ${converted.value.toLocaleString("en-IN")}`;
  }
};
