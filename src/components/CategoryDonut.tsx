"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { formatRupiah } from "@/lib/format";

export interface CategorySlice {
  id: string;
  name: string;
  total: number;
  percent: number;
}

const SLICE_PALETTE = [
  "#10B981", // Emerald
  "#3B82F6", // Blue
  "#F59E0B", // Amber
  "#EC4899", // Pink
  "#8B5CF6", // Violet
  "#06B6D4", // Cyan
  "#F43F5E", // Rose
  "#6366F1", // Indigo
];

interface CategoryDonutProps {
  slices: CategorySlice[];
  totalExpense: number;
  selectedCategoryId: string;
  onSelectCategory: (catId: string) => void;
  onManageCategories?: () => void;
  hideNumbers?: boolean;
}

export default function CategoryDonut({
  slices,
  totalExpense,
  selectedCategoryId,
  onSelectCategory,
  onManageCategories,
  hideNumbers = false,
}: CategoryDonutProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const radius = 67;
  const circumference = 2 * Math.PI * radius;
  let cumulativePercent = 0;

  const activeSlice =
    slices.find((s) => s.id === hoveredId) ||
    slices.find((s) => s.id === selectedCategoryId);

  const mask = (n: number) => (hideNumbers ? "Rp ••••••" : formatRupiah(n));

  return (
    <div className="rounded-3xl border border-slate-200/70 bg-white p-5 shadow-[0_2px_20px_-4px_rgba(15,23,42,0.05)] transition-colors dark:border-white/[0.07] dark:bg-[#101622]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
            Distribusi Pengeluaran
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Klik segmen untuk memfilter transaksi
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {selectedCategoryId !== "all" && (
            <button
              type="button"
              onClick={() => onSelectCategory("all")}
              className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300"
            >
              Reset
            </button>
          )}
          {onManageCategories && (
            <button
              type="button"
              onClick={onManageCategories}
              className="flex items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-100 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200 dark:hover:bg-white/15"
            >
              <Plus className="h-3 w-3" />
              Kategori
            </button>
          )}
        </div>
      </div>

      {slices.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <div className="mb-3 flex h-24 w-24 items-center justify-center rounded-full border-[10px] border-dashed border-slate-100 dark:border-white/[0.06]">
            <span className="text-xs font-bold text-slate-400">0%</span>
          </div>
          <p className="text-xs text-slate-400">
            Belum ada pengeluaran tercatat di periode ini
          </p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-5">
          {/* SVG Donut Ring */}
          <div className="relative flex h-44 w-44 items-center justify-center">
            <svg viewBox="0 0 168 168" className="h-full w-full -rotate-90">
              <circle
                cx="84"
                cy="84"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="16"
                className="text-slate-100 dark:text-white/[0.05]"
              />
              {slices.map((slice, idx) => {
                const color = SLICE_PALETTE[idx % SLICE_PALETTE.length];
                const fraction = totalExpense > 0 ? slice.total / totalExpense : 0;
                const dashLen = Math.max(fraction * circumference - 3, 2);
                const dashOffset = -cumulativePercent * circumference;
                cumulativePercent += fraction;

                const isFocused =
                  hoveredId === slice.id || selectedCategoryId === slice.id;

                return (
                  <circle
                    key={slice.id}
                    cx="84"
                    cy="84"
                    r={radius}
                    fill="none"
                    stroke={color}
                    strokeWidth={isFocused ? 21 : 16}
                    strokeDasharray={`${dashLen} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="butt"
                    className="cursor-pointer transition-all duration-200"
                    style={{
                      opacity:
                        hoveredId && hoveredId !== slice.id ? 0.45 : 1,
                    }}
                    onMouseEnter={() => setHoveredId(slice.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() =>
                      onSelectCategory(
                        selectedCategoryId === slice.id ? "all" : slice.id
                      )
                    }
                  />
                );
              })}
            </svg>

            {/* Center Label */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
              <span className="max-w-23 truncate text-[10px] font-medium text-slate-400">
                {activeSlice ? activeSlice.name : "Total Keluar"}
              </span>
              <span className="mt-0.5 text-xs font-extrabold tracking-tight text-slate-900 tabular-nums sm:text-sm dark:text-white">
                {mask(activeSlice ? activeSlice.total : totalExpense)}
              </span>
              {activeSlice && (
                <span className="mt-0.5 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                  {activeSlice.percent}%
                </span>
              )}
            </div>
          </div>

          {/* Interactive Legend List */}
          <div className="w-full space-y-1.5">
            {slices.slice(0, 6).map((slice, idx) => {
              const color = SLICE_PALETTE[idx % SLICE_PALETTE.length];
              const isSelected = selectedCategoryId === slice.id;
              return (
                <button
                  key={slice.id}
                  type="button"
                  onMouseEnter={() => setHoveredId(slice.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() =>
                    onSelectCategory(isSelected ? "all" : slice.id)
                  }
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition ${
                    isSelected
                      ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                      : "hover:bg-slate-50 dark:hover:bg-white/[0.04]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5 pr-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    <span className="truncate font-semibold">{slice.name}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 tabular-nums">
                    <span className="font-bold">{mask(slice.total)}</span>
                    <span
                      className={`w-9 text-right text-[11px] ${
                        isSelected
                          ? "text-white/75 dark:text-slate-600"
                          : "text-slate-400"
                      }`}
                    >
                      {slice.percent}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
