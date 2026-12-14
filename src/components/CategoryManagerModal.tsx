"use client";

import { useState, useTransition } from "react";
import { Plus, Trash2, X } from "lucide-react";
import {
  Category,
  CategoryGroupType,
  CategoryType,
  WorkspaceType,
} from "@/types/finance";
import { addCategoryAction, removeCategoryAction } from "@/app/actions";

interface CategoryManagerModalProps {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  workspaceType: WorkspaceType;
  categories: Category[];
  onSuccessToast?: (msg: string) => void;
}

export default function CategoryManagerModal({
  open,
  onClose,
  workspaceId,
  workspaceType,
  categories,
  onSuccessToast,
}: CategoryManagerModalProps) {
  const [activeTab, setActiveTab] = useState<CategoryType>("expense");
  const [name, setName] = useState("");
  const [groupType, setGroupType] = useState<CategoryGroupType>(
    workspaceType === "business" ? "operational" : "personal"
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!open) return null;

  const filtered = categories.filter((c) => c.type === activeTab);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await addCategoryAction({
        workspace_id: workspaceId,
        name,
        type: activeTab,
        group_type: workspaceType === "business" ? groupType : "personal",
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setName("");
      onSuccessToast?.(`Kategori "${name}" ditambahkan`);
    });
  };

  const handleDelete = (id: string) => {
    setError(null);
    startTransition(async () => {
      const res = await removeCategoryAction(id);
      if (!res.ok) setError(res.error);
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
              Kategori Transaksi
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Disesuaikan khusus untuk buku yang sedang aktif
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

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1.5 text-xs font-bold dark:bg-white/[0.05]">
            <button
              type="button"
              onClick={() => {
                setActiveTab("expense");
                setGroupType(
                  workspaceType === "business" ? "operational" : "personal"
                );
              }}
              className={`rounded-xl py-2 transition ${
                activeTab === "expense"
                  ? "bg-white text-rose-600 shadow-2xs dark:bg-white/15 dark:text-rose-300"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              Pengeluaran ({categories.filter((c) => c.type === "expense").length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("income");
                setGroupType(
                  workspaceType === "business" ? "revenue" : "personal"
                );
              }}
              className={`rounded-xl py-2 transition ${
                activeTab === "income"
                  ? "bg-white text-emerald-600 shadow-2xs dark:bg-white/15 dark:text-emerald-300"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              Pemasukan ({categories.filter((c) => c.type === "income").length})
            </button>
          </div>

          {error && (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="space-y-2">
            {filtered.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between rounded-2xl border border-slate-200/70 bg-slate-50/70 px-4 py-3 dark:border-white/[0.07] dark:bg-white/[0.03]"
              >
                <div>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    {c.name}
                  </p>
                  {workspaceType === "business" && (
                    <span className="mt-0.5 inline-block text-[10px] font-medium text-slate-400">
                      {c.group_type === "revenue"
                        ? "Pendapatan Usaha"
                        : c.group_type === "operational"
                        ? "Beban Operasional"
                        : "Non-Operasional"}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleDelete(c.id)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <form
            onSubmit={handleAdd}
            className="space-y-3 rounded-2xl border border-slate-200/80 p-4 dark:border-white/[0.08]"
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Tambah Kategori Baru
            </h3>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama kategori..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
            />

            {workspaceType === "business" && (
              <select
                value={groupType}
                onChange={(e) =>
                  setGroupType(e.target.value as CategoryGroupType)
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-[#161E2E] dark:text-white"
              >
                {activeTab === "income" ? (
                  <>
                    <option value="revenue">Pendapatan Usaha Utama</option>
                    <option value="non_operational">
                      Pendapatan Non-Operasional
                    </option>
                  </>
                ) : (
                  <>
                    <option value="operational">Beban Operasional</option>
                    <option value="non_operational">
                      Beban Non-Operasional / Pajak
                    </option>
                  </>
                )}
              </select>
            )}

            <button
              type="submit"
              disabled={isPending}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 dark:bg-emerald-500 dark:text-slate-950"
            >
              <Plus className="h-4 w-4" />
              Tambah Kategori
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
