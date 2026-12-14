"use client";

import { useMemo, useTransition } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  Category,
  TransactionType,
  Wallet,
} from "@/types/finance";
import { addTransactionAction } from "@/app/actions";
import { formatRupiah, getTodayISO } from "@/lib/format";

interface SmartQuickBarProps {
  workspaceId: string;
  wallets: Wallet[];
  categories: Category[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenDetailed: (prefill?: {
    type: TransactionType;
    amount: number;
    description: string;
    walletId: string;
    categoryId: string;
  }) => void;
  onSuccessToast: (msg: string) => void;
}

interface ParsedDraft {
  type: TransactionType;
  amount: number;
  wallet: Wallet | undefined;
  toWallet?: Wallet | undefined;
  category: Category | undefined;
  description: string;
}

function parseIndonesianAmount(rawText: string): {
  amount: number;
  cleanedText: string;
} {
  const regex =
    /(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)\b|(?:rp\.?\s*)?(\d{1,3}(?:\.\d{3})+|\d{4,})\b/i;
  const match = rawText.match(regex);
  if (!match) return { amount: 0, cleanedText: rawText.trim() };

  let amount = 0;
  if (match[1] && match[2]) {
    const base = parseFloat(match[1].replace(",", "."));
    const unit = match[2].toLowerCase();
    if (unit === "jt" || unit === "juta") {
      amount = Math.round(base * 1_000_000);
    } else {
      amount = Math.round(base * 1_000);
    }
  } else if (match[3]) {
    amount = parseInt(match[3].replace(/\./g, ""), 10);
  }

  const cleanedText = rawText
    .replace(match[0], " ")
    .replace(/\s+/g, " ")
    .trim();
  return { amount, cleanedText };
}

export default function SmartQuickBar({
  workspaceId,
  wallets,
  categories,
  searchQuery,
  onSearchChange,
  onOpenDetailed,
  onSuccessToast,
}: SmartQuickBarProps) {
  const [isPending, startTransition] = useTransition();

  // Hanya tampilkan opsi "Catat Cepat" jika teks mengandung angka nominal Rupiah (> 0)
  const parsed = useMemo<ParsedDraft | null>(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return null;

    const { amount, cleanedText } = parseIndonesianAmount(
      trimmed.replace(/^[+-]\s*/, "")
    );
    if (amount <= 0) return null;

    const lower = trimmed.toLowerCase();
    let type: TransactionType = "expense";
    if (
      trimmed.startsWith("+") ||
      /\b(gaji|bonus|terima|masuk|pendapatan|cair)\b/i.test(lower)
    ) {
      type = "income";
    } else if (/\b(transfer|top\s*up|topup|tarik tunai|pindah)\b/i.test(lower)) {
      type = "transfer";
    }

    const matchedWallet = wallets.find((w) => w.is_default) || wallets[0];
    const toWallet =
      type === "transfer"
        ? wallets.find((w) => w.id !== matchedWallet?.id)
        : undefined;

    const typeCats = categories.filter(
      (c) => c.type === (type === "income" ? "income" : "expense")
    );
    const matchedCat = typeCats[0];

    const finalDesc =
      cleanedText.charAt(0).toUpperCase() + cleanedText.slice(1) ||
      (type === "income"
        ? "Pemasukan"
        : type === "transfer"
        ? "Transfer Dompet"
        : "Pengeluaran");

    return {
      type,
      amount,
      wallet: matchedWallet,
      toWallet,
      category: type === "transfer" ? undefined : matchedCat,
      description: finalDesc,
    };
  }, [searchQuery, wallets, categories]);

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed || parsed.amount <= 0 || !parsed.wallet) return;

    startTransition(async () => {
      const res = await addTransactionAction({
        workspace_id: workspaceId,
        type: parsed.type,
        wallet_id: parsed.wallet!.id,
        to_wallet_id:
          parsed.type === "transfer" ? parsed.toWallet?.id || null : null,
        category_id:
          parsed.type === "transfer" ? null : parsed.category?.id || null,
        amount: parsed.amount,
        description: parsed.description,
        transaction_date: getTodayISO(),
      });

      if (res.ok) {
        onSearchChange("");
        onSuccessToast(
          `Tercatat: ${parsed.description} (${formatRupiah(parsed.amount)})`
        );
      }
    });
  };

  return (
    <div className="relative rounded-2xl border border-slate-200/80 bg-white p-2 shadow-[0_4px_24px_-6px_rgba(15,23,42,0.07)] transition-all focus-within:border-emerald-500/60 focus-within:ring-4 focus-within:ring-emerald-500/10 dark:border-white/[0.08] dark:bg-[#111826]">
      <form
        onSubmit={handleQuickSubmit}
        className="flex items-center gap-2.5 px-2"
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-white/[0.07] dark:text-slate-300">
          <Search className="h-4 w-4" />
        </div>

        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Pencarian"
          className="w-full bg-transparent py-2 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-slate-500"
        />

        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange("")}
            title="Bersihkan pencarian"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}

        {parsed ? (
          <button
            type="submit"
            disabled={isPending}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-xs transition hover:bg-emerald-400 disabled:opacity-50"
          >
            {isPending ? "Menyimpan..." : "Catat Cepat"}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onOpenDetailed()}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-300 dark:hover:bg-white/10"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Form Lengkap</span>
          </button>
        )}
      </form>

      {parsed && (
        <div className="animate-fade-in-up mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-2.5 pt-2 pb-1 text-xs dark:border-white/[0.06]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-slate-400">Catat cepat sebagai:</span>
            <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-bold text-slate-900 tabular-nums dark:bg-white/10 dark:text-white">
              {formatRupiah(parsed.amount)}
            </span>
            <span className="text-slate-600 dark:text-slate-300">
              &ldquo;{parsed.description}&rdquo;
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              onOpenDetailed({
                type: parsed.type,
                amount: parsed.amount,
                description: parsed.description,
                walletId: parsed.wallet?.id || "",
                categoryId: parsed.category?.id || "",
              })
            }
            className="text-[11px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
          >
            Sesuaikan detail →
          </button>
        </div>
      )}
    </div>
  );
}

export function FloatingToast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="animate-fade-in-up fixed bottom-6 right-6 z-50 flex items-center gap-2.5 rounded-2xl border border-emerald-500/30 bg-slate-900 px-4 py-3 text-xs font-semibold text-white shadow-2xl dark:bg-emerald-500 dark:text-slate-950">
      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 dark:text-slate-950" />
      <span>{message}</span>
    </div>
  );
}
