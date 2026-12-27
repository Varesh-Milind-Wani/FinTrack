import type { Expense, IncomeEntry, LendRecord, UserAccount } from '../types/finance';
import { roundMoney, sumMoney } from './money.ts';

/**
 * Total current value of all investments.
 * Returns 0 if investmentIncluded is off or no investments exist.
 */
export const getInvestmentTotal = (user: UserAccount): number => {
  if (!user.investmentIncluded) return 0;
  return (user.investments ?? []).reduce((sum, inv) => sum + (inv.isClosed ? 0 : inv.currentValue), 0);
};

/** Cash proceeds from exited holdings, counted once they leave the portfolio. */
export const getInvestmentProceeds = (user: UserAccount): number => {
  const optedInInvestmentIds = new Set(
    (user.investments ?? [])
      .filter((investment) => investment.isClosed && investment.withdrawalRecorded)
      .map((investment) => investment.id),
  );
  return (user.withdrawals ?? [])
    .filter((entry) => entry.method === "investment"
      && entry.status === "completed"
      && Boolean(entry.sourceInvestmentId && optedInInvestmentIds.has(entry.sourceInvestmentId)))
    .reduce((sum, entry) => sum + entry.amount, 0);
};

export const getExpenseTotal = (user: UserAccount): number => {
  // Personal expenses are a core ledger and always affect available cash.
  return sumMoney((user.expenses ?? []).map((expense) => expense.amount));
};

/** Cash already lent out remains unavailable until it is marked returned. */
export const getOutstandingLentTotal = (user: UserAccount): number =>
  sumMoney((user.lends ?? [])
    .filter((lend) => (lend.direction ?? "lent") === "lent" && lend.status === "pending")
    .map((lend) => lend.amount));

/** Completed receivables add cash when they are marked received. */
export const getReceivedReceivableTotal = (user: UserAccount): number =>
  sumMoney((user.lends ?? [])
    .filter((lend) => lend.direction === "receivable" && lend.status === "returned")
    .map((lend) => lend.amount));

/** Cash flow balance from the personal finance ledgers, independent of trading balance. */
export const calculatePersonalFinanceBalance = (incomes: IncomeEntry[], expenses: Expense[], lends: LendRecord[]): number => roundMoney(
  sumMoney(incomes.map((entry) => entry.amount))
  - sumMoney(expenses.map((entry) => entry.amount))
  - sumMoney(lends.filter((lend) => (lend.direction ?? 'lent') === 'lent' && lend.status === 'pending').map((lend) => lend.amount))
  + sumMoney(lends.filter((lend) => lend.direction === 'receivable' && lend.status === 'returned').map((lend) => lend.amount)),
);

/**
 * Calculate current trading balance from net transaction amounts plus any
 * manual rebalance saved in Settings.
 */
export const calculateCurrentBalance = (user: UserAccount): number => {
  const totalProfit = sumMoney(user.transactions.filter((transaction) => transaction.type === "profit").map((transaction) => transaction.amount));
  const totalLoss = sumMoney(user.transactions.filter((transaction) => transaction.type === "loss").map((transaction) => transaction.amount));
  return sumMoney([user.startingBalance, totalProfit, -totalLoss, -getExpenseTotal(user), -getOutstandingLentTotal(user), getReceivedReceivableTotal(user), user.balanceAdjustment ?? 0]);
};

/**
 * Get the authoritative current balance used across ALL pages.
 * - Respects manual balance override from Settings.
 * - Adds open investment holdings when investmentIncluded toggle is ON.
 * Closed investment proceeds remain available in Withdrawals, but are not
 * part of the trading balance or net performance.
 */
export const getAuthoritativeBalance = (user: UserAccount): number => {
  // Base trading balance: manual override or calculated from transactions
  const tradingBalance =
    user.currentBalance !== undefined &&
    user.currentBalance !== null &&
    user.currentBalance >= 0
      ? user.currentBalance
      : calculateCurrentBalance(user);

  // Add investment total if toggle is ON
  return tradingBalance + getInvestmentTotal(user);
};

/**
 * Calculate comprehensive balance statistics used by Dashboard and other pages.
 */
export const calculateBalanceStats = (user: UserAccount) => {
  const totalProfit = sumMoney(user.transactions.filter((transaction) => transaction.type === "profit").map((transaction) => transaction.amount));
  const totalLoss = sumMoney(user.transactions.filter((transaction) => transaction.type === "loss").map((transaction) => transaction.amount));

  const investmentTotal = getInvestmentTotal(user);
  const hasManualBalance = user.currentBalance != null && user.currentBalance >= 0;
  const currentBalance = roundMoney((hasManualBalance
    ? (user.currentBalance ?? 0)
    : calculateCurrentBalance(user)) + investmentTotal);
  const netPerformance = roundMoney(currentBalance - user.startingBalance);

  return {
    totalProfit,
    totalLoss,
    currentBalance,
    netPerformance,
    startingBalance: user.startingBalance,
    investmentTotal,
    investmentProceeds: getInvestmentProceeds(user),
  };
};
