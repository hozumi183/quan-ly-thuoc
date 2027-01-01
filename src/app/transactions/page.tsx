import type { Metadata } from "next";
import { requirePageUser } from "@/lib/auth";
import { getFilteredTransactions } from "@/lib/services/transaction-service";
import { TransactionsClient } from "@/components/transactions/transactions-client";

export const metadata: Metadata = {
  title: "Lịch sử giao dịch",
};

export const dynamic = "force-dynamic";

export default async function TransactionsPage() {
  const user = await requirePageUser();
  const { transactions, summary, pagination } = await getFilteredTransactions(
    undefined,
    {
      role: user.role,
      userId: user.id,
    }
  );

  return (
    <TransactionsClient
      initialTransactions={transactions}
      initialSummary={summary}
      initialPagination={pagination}
      isAdmin={user.role === "ADMIN"}
    />
  );
}
