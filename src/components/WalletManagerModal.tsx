"use client";

import { useState, useTransition } from "react";
import {
  Building2,
  Check,
  CreditCard,
  Pencil,
  Plus,
  Smartphone,
  Star,
  Trash2,
  Wallet as WalletIcon,
  X,
} from "lucide-react";
import { Wallet, WalletType } from "@/types/finance";
import {
  addWalletAction,
  editWalletAction,
  removeWalletAction,
  setDefaultWalletAction,
} from "@/app/actions";
import { formatNumber, formatRupiah } from "@/lib/format";

interface WalletManagerModalProps {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  wallets: Wallet[];
  onSuccessToast?: (msg: string) => void;
}

export const WALLET_TYPE_LABELS: Record<WalletType, string> = {
  bank: "Rekening Bank",
  cash: "Kas Tunai",
  ewallet: "E-Wallet / QRIS",
  credit_card: "Kartu Kredit",
};

export function WalletTypeIcon({
  type,
  className = "h-4 w-4",
}: {
  type: WalletType;
  className?: string;
}) {
  switch (type) {
    case "bank":
      return <Building2 className={className} />;
    case "ewallet":
      return <Smartphone className={className} />;
    case "credit_card":
      return <CreditCard className={className} />;
    default:
      return <WalletIcon className={className} />;
  }
}

export default function WalletManagerModal({
  open,
  onClose,
  workspaceId,
  wallets,
  onSuccessToast,
}: WalletManagerModalProps) {
  const [name, setName] = useState("");
  const [type, setType] = useState<WalletType>("bank");
  const [initialRaw, setInitialRaw] = useState("");

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editType, setEditType] = useState<WalletType>("bank");
  const [editInitialRaw, setEditInitialRaw] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!open) return null;

  const numericInitial = Number(initialRaw.replace(/\D/g, "")) || 0;
  const numericEditInitial = Number(editInitialRaw.replace(/\D/g, "")) || 0;

  const startEditing = (w: Wallet) => {
    setEditingId(w.id);
    setEditName(w.name);
    setEditType(w.type);
    setEditInitialRaw(String(w.initial_balance || 0));
  };

  const handleSaveEdit = (walletId: string) => {
    setError(null);
    startTransition(async () => {
      const res = await editWalletAction(walletId, {
        name: editName,
        type: editType,
        initial_balance: numericEditInitial,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setEditingId(null);
      onSuccessToast?.("Nama & saldo awal dompet diperbarui");
    });
  };

  const handleSetDefault = (w: Wallet) => {
    if (w.is_default) return;
    setError(null);
    startTransition(async () => {
      const res = await setDefaultWalletAction(workspaceId, w.id);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onSuccessToast?.(`"${w.name}" dijadikan Dompet Utama`);
    });
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await addWalletAction({
        workspace_id: workspaceId,
        name,
        type,
        initial_balance: numericInitial,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setName("");
      setInitialRaw("");
      onSuccessToast?.(`Dompet "${name}" ditambahkan`);
    });
  };

  const handleDelete = (walletId: string) => {
    setError(null);
    startTransition(async () => {
      const res = await removeWalletAction(walletId);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onSuccessToast?.("Dompet berhasil dihapus");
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
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5 dark:border-white/[0.07]">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Dompet & Kartu Rekening
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Klik ✏️ untuk ganti nama/bank & ⭐ untuk pilih Dompet Utama
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {error && (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Wallet Cards List */}
          <div className="space-y-2.5">
            {wallets.map((w) => {
              const isEditing = editingId === w.id;
              return (
                <div
                  key={w.id}
                  className={`rounded-2xl border p-3.5 transition ${
                    w.is_default
                      ? "border-emerald-500/40 bg-emerald-500/[0.04] dark:border-emerald-500/30 dark:bg-emerald-500/[0.06]"
                      : "border-slate-200/80 bg-slate-50/70 dark:border-white/[0.08] dark:bg-white/[0.03]"
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          placeholder="Nama bank / dompet"
                          className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 dark:border-white/15 dark:bg-slate-900 dark:text-white"
                        />
                        <select
                          value={editType}
                          onChange={(e) =>
                            setEditType(e.target.value as WalletType)
                          }
                          className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-white/15 dark:bg-slate-900 dark:text-white"
                        >
                          <option value="bank">Rekening Bank</option>
                          <option value="cash">Kas Tunai</option>
                          <option value="ewallet">E-Wallet / QRIS</option>
                          <option value="credit_card">Kartu Kredit</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                            Saldo Awal Rp
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={
                              numericEditInitial > 0
                                ? formatNumber(numericEditInitial)
                                : "0"
                            }
                            onChange={(e) =>
                              setEditInitialRaw(
                                e.target.value.replace(/\D/g, "")
                              )
                            }
                            className="w-full rounded-xl border border-slate-200 bg-white py-1.5 pl-24 pr-3 text-xs font-bold text-slate-900 tabular-nums dark:border-white/15 dark:bg-slate-900 dark:text-white"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleSaveEdit(w.id)}
                          className="flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Simpan
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-slate-700 shadow-2xs dark:bg-white/10 dark:text-white">
                          <WalletTypeIcon type={w.type} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                              {w.name}
                            </p>
                            {w.is_default && (
                              <span className="shrink-0 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                Utama
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {WALLET_TYPE_LABELS[w.type]} • Awal{" "}
                            {formatRupiah(w.initial_balance)}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <span className="mr-1 text-xs font-extrabold text-slate-900 tabular-nums dark:text-white">
                          {formatRupiah(w.current_balance ?? w.initial_balance)}
                        </span>
                        <button
                          type="button"
                          disabled={isPending || w.is_default}
                          onClick={() => handleSetDefault(w)}
                          title={
                            w.is_default
                              ? "Dompet Utama aktif"
                              : "Jadikan Dompet Utama (default)"
                          }
                          className={`rounded-lg p-1.5 transition ${
                            w.is_default
                              ? "text-amber-400"
                              : "text-slate-300 hover:bg-amber-500/10 hover:text-amber-400 dark:text-slate-600"
                          }`}
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${
                              w.is_default ? "fill-amber-400" : ""
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditing(w)}
                          title="Ganti nama bank / atur saldo awal"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-800 dark:hover:bg-white/10 dark:hover:text-white"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {wallets.length > 1 && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleDelete(w.id)}
                            title="Hapus dompet"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Add New Wallet Form */}
          <form
            onSubmit={handleAdd}
            className="space-y-3 rounded-2xl border border-slate-200/80 p-4 dark:border-white/[0.08]"
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Tambah Kartu / Rekening Baru
            </h3>

            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Bank Mandiri / BRI / SeaBank / OVO"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
            />

            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={type}
                onChange={(e) => setType(e.target.value as WalletType)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-[#161E2E] dark:text-white"
              >
                <option value="bank">Rekening Bank</option>
                <option value="cash">Kas Tunai</option>
                <option value="ewallet">E-Wallet / QRIS</option>
                <option value="credit_card">Kartu Kredit</option>
              </select>

              <input
                type="text"
                inputMode="numeric"
                value={numericInitial > 0 ? formatNumber(numericInitial) : ""}
                onChange={(e) =>
                  setInitialRaw(e.target.value.replace(/\D/g, ""))
                }
                placeholder="Saldo awal (Rp 0)"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 shadow-md shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {isPending ? "Menambahkan..." : "Tambah Dompet"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
