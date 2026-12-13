import {
  Plus,
} from "lucide-react";
import type { Transaction, UserAccount } from "../types/finance";
import TransactionTable from "../components/TransactionTable";
import RecordDataTools from "../components/RecordDataTools";

interface Props {
  user: UserAccount;
  onAdd: () => void;
  onDelete: (id: string) => void;
  onEdit: (transaction: Transaction) => void;
  onImport?: (transactions: Transaction[]) => { imported: number; skipped: number; updated?: number };
}

const Transactions = ({
  user,
  onAdd,
  onDelete,
  onEdit,
  onImport,
}: Props) => {
  const importTransactions = (transactions: Transaction[]) => onImport?.(transactions) ?? { imported: 0, skipped: transactions.length };

  return (
    <div className="page-content transactions-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">
            LEDGER
          </span>

          <h1>
            Transaction records
          </h1>

          <p>View and manage your saved trades. Import and export here affects transactions only.</p>
        </div>

        <div className="heading-actions">
          <RecordDataTools recordType="transactions" records={user.transactions} noun="transactions" onImport={importTransactions} />

          <button
            className="primary-button"
            onClick={onAdd}
          >
            <Plus size={17} />
            Add transaction
          </button>
        </div>
      </div>

      <TransactionTable
        transactions={
          user.transactions
        }
        onDelete={onDelete}
        onEdit={onEdit}
        user={user}
      />
    </div>
  );
};

export default Transactions;
