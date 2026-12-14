"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Briefcase, User, X } from "lucide-react";
import { WorkspaceType } from "@/types/finance";
import { addWorkspaceAction } from "@/app/actions";

interface WorkspaceModalProps {
  open: boolean;
  onClose: () => void;
  onSuccessToast?: (msg: string) => void;
}

export default function WorkspaceModal({
  open,
  onClose,
  onSuccessToast,
}: WorkspaceModalProps) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [type, setType] = useState<WorkspaceType>("business");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await addWorkspaceAction({
        name,
        type,
        description,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setName("");
      setDescription("");
      onSuccessToast?.(`Buku "${name}" berhasil dibuat`);
      onClose();
      if (res.data?.id) {
        router.push(`/?ws=${res.data.id}`);
      }
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-scale-in w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#111723]"
      >
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Buat Buku Keuangan Baru
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Saldo, rekening, dan laporan terpisah sepenuhnya
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setType("personal")}
              className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition ${
                type === "personal"
                  ? "border-emerald-500 bg-emerald-500/10"
                  : "border-slate-200 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/[0.04]"
              }`}
            >
              <User className="mb-2 h-5 w-5 text-emerald-500" />
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Pribadi / Keluarga
              </span>
              <span className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Pengeluaran & tabungan
              </span>
            </button>

            <button
              type="button"
              onClick={() => setType("business")}
              className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition ${
                type === "business"
                  ? "border-blue-500 bg-blue-500/10"
                  : "border-slate-200 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/[0.04]"
              }`}
            >
              <Briefcase className="mb-2 h-5 w-5 text-blue-500" />
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Pembukuan Bisnis
              </span>
              <span className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Arus kas & Laba Rugi
              </span>
            </button>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-600 dark:text-slate-300">
              Nama Buku
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                type === "business"
                  ? "Contoh: Studio Kreatif / Usaha Kuliner"
                  : "Contoh: Tabungan Rumah Tangga"
              }
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-600 dark:text-slate-300">
              Catatan Singkat (Opsional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Tujuan pembukuan ini..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400 disabled:opacity-50"
            >
              {isPending ? "Membuat..." : "Buat Buku"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
