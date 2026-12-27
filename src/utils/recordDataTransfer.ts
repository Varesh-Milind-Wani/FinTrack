import type { WorkSheet } from "xlsx";
import type { Expense, IncomeEntry, LendRecord, Transaction, Withdrawal } from "../types/finance";

export type TransferRecordType = "transactions" | "withdrawals" | "incomes" | "expenses" | "lends";
export type TransferRecord = Transaction | Withdrawal | IncomeEntry | Expense | LendRecord;

const TRANSFER_APP = "FinTrack";
const TRANSFER_VERSION = 1;
const MAX_TRANSFER_SIZE = 20 * 1024 * 1024;

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));
const isString = (value: unknown): value is string => typeof value === "string";
const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isDate = (value: unknown) => isString(value) && value.trim().length > 0 && Number.isFinite(Date.parse(value));
const hasBase = (value: unknown): value is Record<string, unknown> & { id: string; date: string; amount: number } =>
  isObject(value) && isString(value.id) && Boolean(value.id.trim()) && isDate(value.date) && isFiniteNumber(value.amount) && value.amount > 0;

const validators: Record<TransferRecordType, (value: unknown) => boolean> = {
  transactions: (value) => hasBase(value) && (value.type === "profit" || value.type === "loss")
    && isFiniteNumber(value.price) && isString(value.category) && isString(value.note),
  withdrawals: (value) => hasBase(value)
    && ["bank", "crypto", "cash", "other", "investment"].includes(String(value.method))
    && ["pending", "completed", "cancelled"].includes(String(value.status)) && isString(value.note),
  incomes: (value) => hasBase(value) && isString(value.source) && isString(value.category) && isString(value.note),
  expenses: (value) => hasBase(value) && isString(value.name) && isString(value.category) && isString(value.note)
    && (value.categories === undefined || (Array.isArray(value.categories) && value.categories.every(isString))),
  lends: (value) => hasBase(value) && isString(value.borrower) && isString(value.note)
    && (value.direction === undefined || value.direction === "lent" || value.direction === "receivable")
    && (value.status === "pending" || value.status === "returned")
    && (value.dueDate === undefined || isDate(value.dueDate))
    && (value.returnedDate === undefined || isDate(value.returnedDate)),
};

const fileStem = (type: TransferRecordType) => type === "incomes" ? "income" : type === "expenses" ? "expenses" : type;

/** Human-readable Excel sheet names for each page export. */
const READABLE_SHEETS: Record<TransferRecordType, string> = {
  transactions: "Transactions",
  withdrawals: "Withdrawals",
  incomes: "Income",
  expenses: "Expenses",
  lends: "Lend",
};

/** Preferred column order for the readable Excel sheet. Extra fields are added after these. */
const COLUMN_ORDER: Record<TransferRecordType, string[]> = {
  transactions: ["id", "date", "type", "amount", "grossAmount", "costAmount", "price", "category", "note", "createdAt", "sourceInvestmentId"],
  withdrawals: ["id", "date", "amount", "method", "status", "note", "sourceInvestmentId"],
  incomes: ["id", "date", "source", "category", "amount", "note"],
  expenses: ["id", "date", "name", "category", "categories", "amount", "note", "location", "latitude", "longitude"],
  lends: ["id", "date", "direction", "borrower", "amount", "status", "dueDate", "returnedDate", "note"],
};

const COLUMN_LABELS: Record<string, string> = {
  id: "ID",
  date: "Date",
  type: "Type",
  amount: "Amount",
  grossAmount: "Gross amount",
  costAmount: "Cost amount",
  price: "Price",
  category: "Category",
  categories: "Categories",
  source: "Source",
  name: "Name",
  note: "Note",
  location: "Location",
  latitude: "Latitude",
  longitude: "Longitude",
  borrower: "Person",
  direction: "Money type",
  dueDate: "Due date",
  returnedDate: "Completed date",
  method: "Method",
  status: "Status",
  createdAt: "Created at",
  sourceInvestmentId: "Source investment ID",
};

const columnLabel = (key: string) =>
  COLUMN_LABELS[key] ??
  key.replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase()).trim();

/** Builds a readable table with every field of every record, including new fields such as location. */
const buildReadableSheet = (
  recordType: TransferRecordType,
  records: unknown[],
  makeSheet: (rows: unknown[][]) => WorkSheet,
) => {
  const keys = [...COLUMN_ORDER[recordType]];
  records.forEach((record) => {
    Object.keys((record ?? {}) as Record<string, unknown>).forEach((key) => {
      if (!keys.includes(key)) keys.push(key);
    });
  });
  const header = keys.map(columnLabel);
  const rows = records.map((record) => {
    const source = (record ?? {}) as Record<string, unknown>;
    return keys.map((key) => {
      const value = source[key];
      if (value === undefined || value === null) return "";
      if (Array.isArray(value)) return value.join(", ");
      return typeof value === "number" || typeof value === "string" || typeof value === "boolean"
        ? value
        : JSON.stringify(value);
    });
  });
  const sheet = makeSheet([header, ...rows]);
  sheet["!cols"] = keys.map((key) => ({ wch: Math.min(44, Math.max(12, columnLabel(key).length + 6)) }));
  return sheet;
};

export const downloadRecordData = async <T extends { id: string }>(recordType: TransferRecordType, records: T[], format: "json" | "excel" = "json") => {
  const backup = { app: TRANSFER_APP, formatVersion: TRANSFER_VERSION, recordType, exportedAt: new Date().toISOString(), records };
  const filename = `fintrack-${fileStem(recordType)}-${new Date().toISOString().slice(0, 10)}`;
  if (format === "excel") {
    const XLSX = await import("xlsx");
    const workbook = XLSX.utils.book_new();
    const payload = JSON.stringify(backup);
    const chunks = Array.from({ length: Math.max(1, Math.ceil(payload.length / 30_000)) }, (_, index) => [index + 1, payload.slice(index * 30_000, (index + 1) * 30_000)]);
    const worksheet = XLSX.utils.aoa_to_sheet([
      ["FinTrack Page Data", "Format Version", TRANSFER_VERSION],
      ["Record Type", recordType],
      ["Exported At", backup.exportedAt],
      ["Chunk", "Data"],
      ...chunks,
    ]);
    const readable = buildReadableSheet(recordType, records, (rows) => XLSX.utils.aoa_to_sheet(rows));
    XLSX.utils.book_append_sheet(workbook, readable, READABLE_SHEETS[recordType]);
    XLSX.utils.book_append_sheet(workbook, worksheet, "FinTrack Page Data");
    XLSX.writeFile(workbook, `${filename}.xlsx`);
    return;
  }
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${filename}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const readRecordDataFile = async <T extends TransferRecord>(file: File, recordType: TransferRecordType): Promise<T[]> => {
  if (file.size > 50 * 1024 * 1024) throw new Error("Page data files must be 50 MB or smaller.");
  let parsed: unknown;
  try {
    if (/\.xlsx?$/i.test(file.name)) {
      const XLSX = await import("xlsx");
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", raw: true });
      const sheet = workbook.Sheets["FinTrack Page Data"];
      if (!sheet) throw new Error("This workbook is missing its FinTrack Page Data sheet.");
      const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: true });
      if (rows[0]?.[0] !== "FinTrack Page Data" || rows[0]?.[2] !== TRANSFER_VERSION || rows[1]?.[0] !== "Record Type") throw new Error("This is not a supported FinTrack page export workbook.");
      if (rows[1]?.[1] !== recordType) throw new Error(`Choose a FinTrack ${fileStem(recordType)} workbook.`);
      const chunks = rows.slice(4).filter((row) => Array.isArray(row) && Number.isInteger(Number(row[0])) && typeof row[1] === "string").sort((a, b) => Number(a[0]) - Number(b[0]));
      if (!chunks.length || chunks.some((row, index) => Number(row[0]) !== index + 1)) throw new Error("The workbook is missing page data or contains invalid data chunks.");
      parsed = JSON.parse(chunks.map((row) => String(row[1])).join(""));
    } else {
      if (file.size > MAX_TRANSFER_SIZE) throw new Error("JSON page data files must be 20 MB or smaller.");
      parsed = JSON.parse(await file.text());
    }
  } catch (error) {
    if (error instanceof Error && (error.message.startsWith("This workbook") || error.message.startsWith("Choose a FinTrack") || error.message.startsWith("The workbook"))) throw error;
    throw new Error("Could not read this file as valid FinTrack page data.");
  }
  if (!isObject(parsed) || parsed.app !== TRANSFER_APP || parsed.formatVersion !== TRANSFER_VERSION || parsed.recordType !== recordType || !Array.isArray(parsed.records)) {
    throw new Error(`Choose a FinTrack ${fileStem(recordType)} export file.`);
  }
  const records = parsed.records;
  if (!records.every(validators[recordType])) throw new Error("The file contains incomplete or invalid records. No data was imported.");
  const ids = records.map((record) => (record as { id: string }).id);
  if (new Set(ids).size !== ids.length) throw new Error("The file contains duplicate record IDs. No data was imported.");
  return records as T[];
};

export const mergeRecordsById = <T extends { id: string }>(existing: T[], incoming: T[]) => {
  const incomingIds = new Set(incoming.map((record) => record.id));
  return [...incoming, ...existing.filter((record) => !incomingIds.has(record.id))];
};
