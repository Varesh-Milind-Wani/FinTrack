import type { Expense, IncomeEntry, LendRecord } from "../types/finance";

export type MoneyChatEntry =
  | { kind: "lend"; direction: "lent" | "receivable"; label: string; amount: number; date: string; currency?: string }
  | { kind: "expense"; label: string; amount: number; category: string; date: string; paymentMethod?: string; currency?: string }
  | { kind: "income"; label: string; amount: number; category: string; date: string; paymentMethod?: string; currency?: string };

const localDateString = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const parseDate = (value: string, today: Date): string | null => {
  if (/^today$/i.test(value)) return localDateString(today);
  if (/^yesterday$/i.test(value)) {
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    return localDateString(yesterday);
  }
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const local = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  const year = iso ? Number(iso[1]) : local ? Number(local[3]) : today.getFullYear();
  const month = iso ? Number(iso[2]) : local ? Number(local[2]) : -1;
  const day = iso ? Number(iso[3]) : local ? Number(local[1]) : -1;
  if (!iso && !local) return null;
  const parsed = new Date(year, month - 1, day);
  return parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day ? localDateString(parsed) : null;
};

const expenseCategory = (label: string) => {
  const normalized = label.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const matches = (pattern: RegExp) => pattern.test(normalized);

  // Check travel and vehicle terms first, including common Indian ride services.
  if (matches(/\b(?:transport|travel fare|commute|ride|taxi|cab|uber|ola|rapido|auto|rickshaw|tuk tuk|bus|train|metro|subway|flight|airfare|ferry|car|vehicle|bike|bicycle|motorcycle|scooter|scooty|fuel|petrol|gasoline|diesel|cng|ev charging|charging station|parking|toll|fastag|vehicle repair|car wash)\b/)) return "Transport";

  if (matches(/\b(?:bill|bills|electricity|power bill|water bill|water utility|gas bill|utility|utilities|rent|mortgage|internet|broadband|wifi|wi fi|phone bill|mobile bill|phone recharge|mobile recharge|recharge|dth|cable bill|maintenance fee)\b/)) return "Bills";

  if (matches(/\b(?:medicine|medication|pharmacy|chemist|doctor|dentist|dental|hospital|clinic|medical|health|checkup|check up|lab test|blood test|scan|prescription|therapy)\b/)) return "Health";

  if (matches(/\b(?:food|meal|breakfast|brunch|lunch|dinner|snack|groceries|grocery|vegetable|vegetables|fruit|fruits|milk|dairy|bread|bakery|restaurant|cafe|coffee|tea|chai|latte|espresso|cappuccino|juice|water bottle|soft drink|soda|pizza|burger|sandwich|wrap|pasta|noodles|momos|dumpling|sushi|fries|rice|roti|chapati|naan|paratha|dosa|idli|sambar|vada|biryani|curry|paneer|chicken|fish|seafood|egg|eggs|salad|soup|dessert|sweet|sweets|mithai|chocolate|ice cream|biscuit|cookie|chips|restaurant|canteen|tiffin|takeaway|takeout|delivery)\b/)) return "Food";

  if (matches(/\b(?:movie|cinema|theatre|theater|concert|event ticket|entertainment|video game|gaming|game|streaming|netflix|prime video|hotstar|spotify|music)\b/)) return "Entertainment";

  if (matches(/\b(?:shopping|clothes|clothing|apparel|shirt|trousers|dress|shoe|shoes|footwear|sandal|electronics|laptop|computer|mobile phone|smartphone|accessory|accessories|cosmetic|cosmetics|makeup|jewellery|jewelry|bag|furniture|appliance)\b/)) return "Shopping";

  return "Other";
};

const parseLine = (source: string, today: Date): MoneyChatEntry | null => {
  let line = source.trim().replace(/\s+/g, " ");
  if (!line) return null;

  let date = localDateString(today);
  const dateMatch = line.match(/\b(today|yesterday|\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})\b/i);
  if (dateMatch) {
    const parsedDate = parseDate(dateMatch[1], today);
    if (!parsedDate) return null;
    date = parsedDate;
    line = line.replace(dateMatch[0], " ").replace(/\s+/g, " ").trim();
  }

  let paymentMethod: string | undefined;
  const currencySymbol = line.match(/[₹$€£]/)?.[0];
  const currency = currencySymbol === "₹" ? "INR" : currencySymbol === "$" ? "USD" : currencySymbol === "€" ? "EUR" : currencySymbol === "£" ? "GBP" : undefined;
  const paymentMatch = line.match(/\b(?:via|using|paid\s+by|payment\s+method)\s+(cash|card|credit\s+card|debit\s+card|upi|bank\s+transfer)\b/i);
  if (paymentMatch) {
    paymentMethod = paymentMatch[1].toLowerCase().replace(/\s+/g, " ");
    line = line.replace(paymentMatch[0], " ").replace(/\s+/g, " ").trim();
  }

  const amountPattern = "(?:₹|\\$|€|£)?\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)";
  const amountFrom = (value: string) => Number(value.replace(/,/g, ""));
  let kind: "expense" | "income";
  let label: string;
  let amount: number;

  const receivedFrom = line.match(new RegExp(`^(?:i\\s+)?(?:received|earned|got)\\s+${amountPattern}\\s+from\\s+(.+)$`, "i"));
  const receivedType = line.match(new RegExp(`^(?:i\\s+)?(?:received|earned|got)\\s+(salary|freelance|business income|rental income)(?:\\s+of)?\\s+${amountPattern}$`, "i"));
  const incomeFrom = line.match(new RegExp(`^(?:income|received|earned|got)\\s+from\\s+(.+?)\\s+${amountPattern}$`, "i"));
  const incomeNamed = line.match(new RegExp(`^(?:income|earnings)\\s+(.+?)\\s+${amountPattern}$`, "i"));
  const incomeAmount = line.match(new RegExp(`^(income|received|earned|got|salary|freelance)\\s*(?::|of)?[ ]*${amountPattern}$`, "i"));
  const salaryFirst = line.match(new RegExp(`^(salary|freelance|business income|rental income)\\s+(?:received\\s+)?(?:of\\s+)?${amountPattern}$`, "i"));
  const incomeAmountTail = line.match(new RegExp(`^(?:i\\s+)?(?:received|earned|got|got paid|was paid)\\s+${amountPattern}(?:\\s+(?:from|as|for)?\\s*(.+))?$`, "i"));
  const expenseAmountFirst = line.match(new RegExp(`^(?:expense|spending)\\s+${amountPattern}\\s+(?:on|for)\\s+(.+)$`, "i"));
  const expenseNamed = line.match(new RegExp(`^(?:expense|spending)\\s+(.+?)\\s+${amountPattern}$`, "i"));
  const spentFrom = line.match(new RegExp(`^(?:i\\s+)?(?:spent|paid)\\s+${amountPattern}\\s+(?:on|for)\\s+(.+)$`, "i"));
  const expenseTail = line.match(new RegExp(`^(.+?)\\s+(?:cost(?:s)?|for)?\\s*${amountPattern}$`, "i"));
  const receiveNameFirst = line.match(new RegExp(`^(.+?)\\s+(?:money\\s+)?(?:yet\\s+to\\s+receive|to\\s+receive)\\s+${amountPattern}$`, "i"));
  const receiveAmountFirst = line.match(new RegExp(`^(?:money\\s+)?(?:yet\\s+to\\s+receive|to\\s+receive)\\s+${amountPattern}$`, "i"));
  const receiveTrailing = line.match(new RegExp(`^(?:money\\s+)?${amountPattern}\\s+(?:yet\\s+to\\s+receive|to\\s+receive)$`, "i"));
  const lendTo = line.match(new RegExp(`^(?:i\\s+)?(?:lend|lent|loaned)\\s+${amountPattern}\\s+to\\s+(.+)$`, "i"));
  const lendNamed = line.match(new RegExp(`^(?:i\\s+)?(?:lend|lent|loaned)\\s+(.+?)\\s+${amountPattern}$`, "i"));
  const lendBare = line.match(new RegExp(`^(?:i\\s+)?(?:lend|lent|loaned)\\s+${amountPattern}$`, "i"));
  const lendNameFirst = line.match(new RegExp(`^(.+?)\\s+(?:lend|lent|loaned)\\s+${amountPattern}$`, "i"));

  if (receiveNameFirst || receiveAmountFirst || receiveTrailing) {
    const amount = amountFrom((receiveNameFirst?.[2] ?? receiveAmountFirst?.[1] ?? receiveTrailing?.[1])!);
    const namedLabel = receiveNameFirst?.[1]?.trim();
    const label = namedLabel && namedLabel.toLowerCase() !== "money" ? namedLabel : "Money yet to receive";
    if (!Number.isFinite(amount) || amount <= 0) return null;
    return { kind: "lend", direction: "receivable", label, amount, date, ...(currency ? { currency } : {}) };
  } else if (lendTo) {
    const amount = amountFrom(lendTo[1]);
    const label = lendTo[2].trim();
    if (!label || !Number.isFinite(amount) || amount <= 0) return null;
    return { kind: "lend", direction: "lent", label, amount, date, ...(currency ? { currency } : {}) };
  } else if (lendNamed) {
    const amount = amountFrom(lendNamed[2]);
    const label = lendNamed[1].trim();
    if (!label || !Number.isFinite(amount) || amount <= 0) return null;
    return { kind: "lend", direction: "lent", label, amount, date, ...(currency ? { currency } : {}) };
  } else if (lendBare) {
    const amount = amountFrom(lendBare[1]);
    if (!Number.isFinite(amount) || amount <= 0) return null;
    return { kind: "lend", direction: "lent", label: "Borrower not specified", amount, date, ...(currency ? { currency } : {}) };
  } else if (lendNameFirst) {
    const amount = amountFrom(lendNameFirst[2]);
    const label = lendNameFirst[1].trim();
    if (!label || !Number.isFinite(amount) || amount <= 0) return null;
    return { kind: "lend", direction: "lent", label, amount, date, ...(currency ? { currency } : {}) };
  } else if (receivedFrom) {
    kind = "income"; amount = amountFrom(receivedFrom[1]); label = receivedFrom[2].trim();
  } else if (receivedType) {
    kind = "income"; amount = amountFrom(receivedType[2]); label = receivedType[1].trim();
  } else if (incomeFrom) {
    kind = "income"; amount = amountFrom(incomeFrom[2]); label = incomeFrom[1].trim();
  } else if (incomeNamed) {
    kind = "income"; amount = amountFrom(incomeNamed[2]); label = incomeNamed[1].trim();
  } else if (incomeAmount) {
    kind = "income"; amount = amountFrom(incomeAmount[2]);
    label = /^(salary|freelance)$/i.test(incomeAmount[1]) ? incomeAmount[1] : "Income";
  } else if (salaryFirst) {
    kind = "income"; amount = amountFrom(salaryFirst[2]); label = salaryFirst[1].trim();
  } else if (incomeAmountTail) {
    kind = "income"; amount = amountFrom(incomeAmountTail[1]); label = incomeAmountTail[2]?.trim() || "Income";
  } else if (expenseAmountFirst) {
    kind = "expense"; amount = amountFrom(expenseAmountFirst[1]); label = expenseAmountFirst[2].trim();
  } else if (expenseNamed) {
    kind = "expense"; amount = amountFrom(expenseNamed[2]); label = expenseNamed[1].trim();
  } else if (spentFrom) {
    kind = "expense"; amount = amountFrom(spentFrom[1]); label = spentFrom[2].trim();
  } else if (expenseTail) {
    kind = "expense"; amount = amountFrom(expenseTail[2]);
    label = expenseTail[1].replace(/^(?:i\s+)?(?:spent|paid|bought|purchased)\s+/i, "").replace(/\s+(?:for|on)$/i, "").trim();
  } else {
    return null;
  }

  if (!label || label.endsWith(".") || !Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) / 100 !== amount) return null;
  if (kind === "income") return { kind, label, amount, category: /salary/i.test(label) ? "Salary" : /freelance/i.test(label) ? "Freelance" : "Other", date, paymentMethod, ...(currency ? { currency } : {}) };
  return { kind, label, amount, category: expenseCategory(label), date, paymentMethod, ...(currency ? { currency } : {}) };
};

export const parseMoneyChatEntries = (text: string, today = new Date()): { entries: MoneyChatEntry[]; error?: string } => {
  const lines = text.split(/[\n;]+/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return { entries: [], error: "Write an income or expense entry first." };
  const entries = lines.map((line) => parseLine(line, today));
  if (entries.some((entry) => !entry)) return { entries: [], error: "I couldn’t read every line. Use one transaction per line, with a description and amount, such as `chai 20` or `income 3000`. Nothing was saved." };
  return { entries: entries as MoneyChatEntry[] };
};

export const toFinanceRecords = (entries: MoneyChatEntry[], note = "Added via Money Chat") => ({
  lends: entries.filter((entry): entry is Extract<MoneyChatEntry, { kind: "lend" }> => entry.kind === "lend").map((entry): LendRecord => ({
    id: crypto.randomUUID(), direction: entry.direction, borrower: entry.label, amount: entry.amount, date: entry.date, note,
    status: "pending",
  })),
  expenses: entries.filter((entry): entry is Extract<MoneyChatEntry, { kind: "expense" }> => entry.kind === "expense").map((entry): Expense => ({
    id: crypto.randomUUID(), name: entry.label, category: entry.category, categories: [entry.category], amount: entry.amount, date: entry.date,
    note: [note, entry.paymentMethod ? `Payment: ${entry.paymentMethod}` : ""].filter(Boolean).join(" · "),
  })),
  incomes: entries.filter((entry): entry is Extract<MoneyChatEntry, { kind: "income" }> => entry.kind === "income").map((entry): IncomeEntry => ({
    id: crypto.randomUUID(), source: entry.label, category: entry.category, amount: entry.amount, date: entry.date,
    note: [note, entry.paymentMethod ? `Payment: ${entry.paymentMethod}` : ""].filter(Boolean).join(" · "),
  })),
});
