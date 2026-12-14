"use client";

import { useEffect, useState, useTransition } from "react";
import {
  ArrowLeftRight,
  Calendar,
  Plus,
  ReceiptText,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import {
  Category,
  Transaction,
  TransactionType,
  Wallet,
} from "@/types/finance";
import {
  addCategoryAction,
  addTransactionAction,
  editTransactionAction,
} from "@/app/actions";
import { formatNumber, getTodayISO } from "@/lib/format";

export interface TransactionPrefill {
  type: TransactionType;
  amount: number;
  description: string;
  walletId: string;
  categoryId: string;
}

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  wallets: Wallet[];
  categories: Category[];
  initialType?: TransactionType;
  editingTx?: Transaction | null;
  prefill?: TransactionPrefill | null;
  onManageCategories?: () => void;
  onSuccessToast?: (msg: string) => void;
}

export default function TransactionModal({
  open,
  onClose,
  workspaceId,
  wallets,
  categories,
  initialType = "expense",
  editingTx = null,
  prefill = null,
  onManageCategories,
  onSuccessToast,
}: TransactionModalProps) {
  const [showQuickCat, setShowQuickCat] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [type, setType] = useState<TransactionType>(initialType);
  const [walletId, setWalletId] = useState<string>("");
  const [toWalletId, setToWalletId] = useState<string>("");
  const [categoryId, setCategoryId] = useState<string>("");
  const [amountRaw, setAmountRaw] = useState<string>("");
  const [description, setDescription] = useState<string>("");
  const [itemsDetail, setItemsDetail] = useState<string>("");
  const [txDate, setTxDate] = useState<string>(getTodayISO());
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    setError(null);

    if (editingTx) {
      setType(editingTx.type);
      setWalletId(editingTx.wallet_id);
      setToWalletId(editingTx.to_wallet_id || "");
      setCategoryId(editingTx.category_id || "");
      setAmountRaw(String(editingTx.amount));
      setDescription(editingTx.description);
      setItemsDetail(editingTx.items_detail || "");
      setTxDate(editingTx.transaction_date);
      return;
    }

    const defaultWallet = wallets.find((w) => w.is_default) || wallets[0];
    const secondWallet = wallets.find((w) => w.id !== defaultWallet?.id);

    if (prefill) {
      setType(prefill.type);
      setWalletId(prefill.walletId || defaultWallet?.id || "");
      setToWalletId(secondWallet?.id || "");
      setCategoryId(prefill.categoryId || "");
      setAmountRaw(prefill.amount > 0 ? String(prefill.amount) : "");
      setDescription(prefill.description || "");
      setItemsDetail("");
      setTxDate(getTodayISO());
      return;
    }

    setType(initialType);
    setWalletId(defaultWallet?.id || "");
    setToWalletId(secondWallet?.id || "");

    const matchingCats = categories.filter(
      (c) => c.type === (initialType === "income" ? "income" : "expense")
    );
    setCategoryId(matchingCats[0]?.id || "");
    setAmountRaw("");
    setDescription("");
    setItemsDetail("");
    setTxDate(getTodayISO());
  }, [open, editingTx, prefill, initialType, wallets, categories]);

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    if (nextType !== "transfer") {
      const matchingCats = categories.filter((c) => c.type === nextType);
      if (!matchingCats.some((c) => c.id === categoryId)) {
        setCategoryId(matchingCats[0]?.id || "");
      }
    }
  };

  if (!open) return null;

  const filteredCategories = categories.filter(
    (c) => c.type === (type === "income" ? "income" : "expense")
  );

  const numericAmount = Number(amountRaw.replace(/\D/g, "")) || 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    startTransition(async () => {
      const payload = {
        workspace_id: workspaceId,
        type,
        wallet_id: walletId,
        to_wallet_id: type === "transfer" ? toWalletId : null,
        category_id: type === "transfer" ? null : categoryId || null,
        amount: numericAmount,
        description,
        items_detail: itemsDetail || null,
        transaction_date: txDate,
      };

      const res = editingTx
        ? await editTransactionAction(editingTx.id, payload)
        : await addTransactionAction(payload);

      if (!res.ok) {
        setError(res.error);
        return;
      }
      onSuccessToast?.(
        editingTx ? "Transaksi berhasil diperbarui" : "Transaksi baru tersimpan"
      );
      onClose();
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-slide-in-right flex h-full w-full max-w-md flex-col border-l border-slate-200/80 bg-white shadow-2xl dark:border-white/10 dark:bg-[#0F141F]"
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5 dark:border-white/[0.07]">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {editingTx ? "Edit Transaksi" : "Catat Transaksi"}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Saldo dompet akan otomatis diperbarui secara real-time
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Drawer Body */}
        <form
          onSubmit={handleSubmit}
          className="flex flex-1 flex-col justify-between overflow-y-auto p-6"
        >
          <div className="space-y-5">
            {/* Segmented Type Selector */}
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-100 p-1.5 text-xs font-bold dark:bg-white/[0.05]">
              <button
                type="button"
                onClick={() => handleTypeChange("expense")}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 transition ${
                  type === "expense"
                    ? "bg-rose-500 text-white shadow-sm shadow-rose-500/30"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                <TrendingDown className="h-3.5 w-3.5" />
                Keluar
              </button>
              <button
                type="button"
                onClick={() => handleTypeChange("income")}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 transition ${
                  type === "income"
                    ? "bg-emerald-500 text-white shadow-sm shadow-emerald-500/30"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                <TrendingUp className="h-3.5 w-3.5" />
                Masuk
              </button>
              <button
                type="button"
                onClick={() => handleTypeChange("transfer")}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 transition ${
                  type === "transfer"
                    ? "bg-sky-500 text-white shadow-sm shadow-sky-500/30"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Transfer
              </button>
            </div>

            {error && (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-600 dark:text-rose-300">
                {error}
              </div>
            )}

            {/* Big Fintech Amount Display */}
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/[0.08] dark:bg-white/[0.03]">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Nominal Rupiah
              </label>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-lg font-bold text-slate-400">Rp</span>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  autoFocus
                  value={numericAmount > 0 ? formatNumber(numericAmount) : ""}
                  onChange={(e) =>
                    setAmountRaw(e.target.value.replace(/\D/g, ""))
                  }
                  placeholder="0"
                  className="w-full bg-transparent text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums focus:outline-none dark:text-white"
                />
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {[15000, 25000, 50000, 100000, 500000].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setAmountRaw(String(numericAmount + val))}
                    className="rounded-lg border border-slate-200/80 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-emerald-500/50 hover:text-emerald-600 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-300"
                  >
                    +{formatNumber(val / 1000)}rb
                  </button>
                ))}
                {numericAmount > 0 && (
                  <button
                    type="button"
                    onClick={() => setAmountRaw("")}
                    className="rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-500 hover:bg-rose-500/10"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {/* Wallet Selection Pills */}
            <div>
              <label className="mb-2 block text-xs font-bold text-slate-600 dark:text-slate-300">
                {type === "transfer" ? "Dari Dompet Asal" : "Sumber Dompet"}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {wallets.map((w) => {
                  const active = walletId === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setWalletId(w.id)}
                      className={`truncate rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                        active
                          ? "border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.04]"
                      }`}
                    >
                      {w.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Destination Wallet OR Category Pills */}
            {type === "transfer" ? (
              <div>
                <label className="mb-2 block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Ke Dompet Tujuan
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {wallets
                    .filter((w) => w.id !== walletId)
                    .map((w) => {
                      const active = toWalletId === w.id;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => setToWalletId(w.id)}
                          className={`truncate rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                            active
                              ? "border-sky-500 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                              : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.04]"
                          }`}
                        >
                          {w.name}
                        </button>
                      );
                    })}
                </div>
              </div>
            ) : (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                    Kategori
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowQuickCat((v) => !v)}
                      className="flex items-center gap-0.5 text-[11px] font-bold text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      <Plus className="h-3 w-3" />
                      Tambah Baru
                    </button>
                    {onManageCategories && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onManageCategories();
                        }}
                        className="text-[11px] font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        Kelola
                      </button>
                    )}
                  </div>
                </div>

                {showQuickCat && (
                  <div className="mb-2.5 flex gap-2">
                    <input
                      type="text"
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder={`Nama kategori ${
                        type === "income" ? "pemasukan" : "pengeluaran"
                      } baru...`}
                      className="flex-1 rounded-xl border border-emerald-500/50 bg-white px-3 py-1.5 text-xs text-slate-900 focus:outline-none dark:bg-white/[0.05] dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={isPending || !newCatName.trim()}
                      onClick={() => {
                        const clean = newCatName.trim();
                        if (!clean) return;
                        startTransition(async () => {
                          const res = await addCategoryAction({
                            workspace_id: workspaceId,
                            name: clean,
                            type: type === "income" ? "income" : "expense",
                          });
                          if (res.ok) {
                            setNewCatName("");
                            setShowQuickCat(false);
                            onSuccessToast?.(`Kategori "${clean}" ditambahkan`);
                          } else {
                            setError(res.error);
                          }
                        });
                      }}
                      className="rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-50"
                    >
                      Simpan
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {filteredCategories.map((c) => {
                    const active = categoryId === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCategoryId(c.id)}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-950"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300"
                        }`}
                      >
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Description & Date */}
            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Deskripsi Transaksi
                </label>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    type === "transfer"
                      ? "Contoh: Top up GoPay / Tarik tunai"
                      : "Contoh: Makan siang bersama tim"
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  Tanggal
                </label>
                <input
                  type="date"
                  required
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                  <ReceiptText className="h-3.5 w-3.5 text-slate-400" />
                  Rincian Barang Struk / Catatan (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={itemsDetail}
                  onChange={(e) => setItemsDetail(e.target.value)}
                  placeholder="Otomatis terisi saat scan foto struk via Bot Telegram..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
                />
              </div>
            </div>
          </div>

          {/* Drawer Footer */}
          <div className="mt-6 flex gap-2.5 border-t border-slate-100 pt-4 dark:border-white/[0.07]">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-200 py-3 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="flex-[2] rounded-xl bg-emerald-500 py-3 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {isPending
                ? "Menyimpan..."
                : editingTx
                ? "Simpan Perubahan"
                : "Simpan Transaksi"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
