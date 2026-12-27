import test from "node:test";
import assert from "node:assert/strict";
import { parseMoneyChatEntries, toFinanceRecords } from "../src/utils/moneyChat.ts";
import { roundMoney, sumMoney } from "../src/utils/money.ts";
import { calculateCurrentBalance, calculatePersonalFinanceBalance } from "../src/utils/balance.ts";

const today = new Date(2026, 11, 27, 12);

test("parses the requested expense examples with finance categories", () => {
  const result = parseMoneyChatEntries("chai 20\nburger 100\ngroceries 1,500\npetrol 500", today);
  assert.equal(result.entries.length, 4);
  assert.deepEqual(result.entries.map(({ kind, amount, category }) => [kind, amount, category]), [
    ["expense", 20, "Food"], ["expense", 100, "Food"], ["expense", 1500, "Food"], ["expense", 500, "Transport"],
  ]);
});

test("recognizes income forms including received salary and a named source", () => {
  const result = parseMoneyChatEntries("income 3000\nreceived salary 25000\nreceived 5000 from Rahul", today);
  assert.deepEqual(result.entries.map(({ kind, label, amount }) => [kind, label, amount]), [
    ["income", "Income", 3000], ["income", "salary", 25000], ["income", "Rahul", 5000],
  ]);
});

test("recognizes alternative natural-language expense and income phrasing", () => {
  const result = parseMoneyChatEntries("expense 350 for lunch\nI bought groceries for 1,500\nI got paid 4,000\nreceived 2,500 salary\nincome freelance 900", today);
  assert.deepEqual(result.entries.map(({ kind, label, amount }) => [kind, label, amount]), [
    ["expense", "lunch", 350], ["expense", "groceries", 1500], ["income", "Income", 4000], ["income", "salary", 2500], ["income", "freelance", 900],
  ]);
});

test("routes salary, gift expense, government benefits, and utility bills correctly", () => {
  const result = parseMoneyChatEntries("Salary 15000\nexpense gift 5000\nincome government benefit 1000\nelectricity bill 1000", today);
  assert.deepEqual(result.entries.map(({ kind, label, amount, category }) => [kind, label, amount, category]), [
    ["income", "Salary", 15000, "Salary"],
    ["expense", "gift", 5000, "Other"],
    ["income", "government benefit", 1000, "Other"],
    ["expense", "electricity bill", 1000, "Bills"],
  ]);
});

test("routes lend entries into pending lend records", () => {
  const entries = parseMoneyChatEntries("lend 500\nlent 1200 to Rahul\nlend Maya 250\nNupur lend 1000", today).entries;
  const records = toFinanceRecords(entries);
  assert.equal(records.lends.length, 4);
  assert.deepEqual(records.lends.map(({ borrower, amount, status }) => [borrower, amount, status]), [
    ["Borrower not specified", 500, "pending"], ["Rahul", 1200, "pending"], ["Maya", 250, "pending"], ["Nupur", 1000, "pending"],
  ]);
  assert.equal(records.expenses.length, 0);
});

test("recognizes money yet to receive separately from cash already lent", () => {
  const entries = parseMoneyChatEntries("money yet to receive 200\nlent 500 to Rahul", today).entries;
  assert.deepEqual(entries.map(({ direction, label, amount }) => [direction, label, amount]), [
    ["receivable", "Money yet to receive", 200], ["lent", "Rahul", 500],
  ]);
  const records = toFinanceRecords(entries);
  assert.deepEqual(records.lends.map(({ direction, status }) => [direction, status]), [["receivable", "pending"], ["lent", "pending"]]);
});

test("lent cash reduces available balance until returned; received receivables add cash", () => {
  const lends = [
    { id: "lent-open", direction: "lent", borrower: "A", amount: 300, date: "2026-12-01", note: "", status: "pending" },
    { id: "lent-returned", direction: "lent", borrower: "B", amount: 100, date: "2026-12-01", returnedDate: "2026-12-20", note: "", status: "returned" },
    { id: "receive-open", direction: "receivable", borrower: "C", amount: 90, date: "2026-12-01", note: "", status: "pending" },
    { id: "receive-done", direction: "receivable", borrower: "D", amount: 50, date: "2026-12-01", returnedDate: "2026-12-20", note: "", status: "returned" },
  ];
  const income = [{ id: "income", source: "Salary", category: "Salary", amount: 1000, date: "2026-12-01", note: "" }];
  const expenses = [{ id: "expense", name: "Food", category: "Food", amount: 200, date: "2026-12-01", note: "" }];
  assert.equal(calculatePersonalFinanceBalance(income, expenses, lends), 550);
  assert.equal(calculateCurrentBalance({ startingBalance: 1000, transactions: [], expenseTrackingEnabled: true, expenses, lends, balanceAdjustment: 0 }), 550);
  assert.equal(calculateCurrentBalance({ startingBalance: 1000, transactions: [], expenseTrackingEnabled: true, expenses, lends: lends.map((lend) => lend.id === "lent-open" ? { ...lend, status: "returned" } : lend), balanceAdjustment: 0 }), 850);
});

test("personal expenses reduce balance for legacy accounts without a tracking flag", () => {
  const expense = { id: "legacy-expense", name: "Food", category: "Food", amount: 125, date: "2026-12-27", note: "" };
  assert.equal(calculateCurrentBalance({ startingBalance: 1000, transactions: [], expenses: [expense], lends: [] }), 875);
});

test("Money Chat records flow into personal balance and settled lending correctly", () => {
  const entries = parseMoneyChatEntries("income 3000\nchai 20\nlend 500 to Nupur\nmoney yet to receive 200", today).entries;
  const records = toFinanceRecords(entries);
  assert.equal(calculatePersonalFinanceBalance(records.incomes, records.expenses, records.lends), 2480);
  const settled = records.lends.map((lend) => ({ ...lend, status: "returned" }));
  assert.equal(calculatePersonalFinanceBalance(records.incomes, records.expenses, settled), 3180);
});

test("parses paid bills, payment method, and historical date", () => {
  const result = parseMoneyChatEntries("paid electricity bill 1,200 via UPI yesterday", today);
  assert.deepEqual(result.entries[0], {
    kind: "expense", label: "electricity bill", amount: 1200, category: "Bills", date: "2026-12-26", paymentMethod: "upi",
  });
});

test("rejects the full batch if any line is invalid", () => {
  const result = parseMoneyChatEntries("chai 20\nnot a transaction", today);
  assert.equal(result.entries.length, 0);
  assert.match(result.error, /Nothing was saved/);
  assert.equal(parseMoneyChatEntries("chai 20.999", today).entries.length, 0);
});

test("keeps decimal amounts and stores income and expense separately", () => {
  const parsed = parseMoneyChatEntries("coffee 20.50\nincome 3,000.25", today);
  assert.deepEqual(parsed.entries.map(({ amount }) => amount), [20.5, 3000.25]);
  const records = toFinanceRecords(parsed.entries);
  assert.equal(records.expenses.length, 1);
  assert.equal(records.incomes.length, 1);
  assert.equal(records.expenses[0].amount, 20.5);
  assert.equal(records.incomes[0].amount, 3000.25);
});

test("money helpers avoid binary floating-point drift", () => {
  assert.equal(sumMoney([0.1, 0.2, 0.3]), 0.6);
  assert.equal(roundMoney(0.1 + 0.2), 0.3);
});

