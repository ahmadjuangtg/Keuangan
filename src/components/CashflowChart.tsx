"use client";

import { useMemo, useState } from "react";
import { BarChart3, TrendingUp } from "lucide-react";
import { Transaction } from "@/types/finance";
import { formatMonthIndo, formatRupiah } from "@/lib/format";

interface CashflowChartProps {
  transactions: Transaction[];
  selectedMonth: string; // YYYY-MM
  isBusiness: boolean;
  hideNumbers?: boolean;
}

interface DayBucket {
  day: number;
  dateISO: string;
  income: number;
  expense: number;
}

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cpx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cpx} ${p0.y.toFixed(1)}, ${cpx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export default function CashflowChart({
  transactions,
  selectedMonth,
  isBusiness,
  hideNumbers = false,
}: CashflowChartProps) {
  const [chartMode, setChartMode] = useState<"area" | "bar">("area");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const buckets = useMemo<DayBucket[]>(() => {
    const [y, m] = selectedMonth.split("-").map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const arr: DayBucket[] = [];

    for (let d = 1; d <= daysInMonth; d++) {
      const dateISO = `${selectedMonth}-${String(d).padStart(2, "0")}`;
      arr.push({ day: d, dateISO, income: 0, expense: 0 });
    }

    for (const tx of transactions) {
      if (!tx.transaction_date.startsWith(selectedMonth)) continue;
      const dayNum = Number(tx.transaction_date.slice(8, 10));
      if (!dayNum || !arr[dayNum - 1]) continue;
      if (tx.type === "income") arr[dayNum - 1].income += tx.amount;
      if (tx.type === "expense") arr[dayNum - 1].expense += tx.amount;
    }

    return arr;
  }, [transactions, selectedMonth]);

  const maxVal = useMemo(() => {
    let m = 0;
    for (const b of buckets) {
      if (b.income > m) m = b.income;
      if (b.expense > m) m = b.expense;
    }
    return m > 0 ? m * 1.15 : 1000000;
  }, [buckets]);

  const hasAnyActivity = useMemo(
    () => buckets.some((b) => b.income > 0 || b.expense > 0),
    [buckets]
  );

  const W = 680;
  const H = 210;
  const PAD_X = 16;
  const PAD_TOP = 18;
  const PAD_BOT = 28;
  const plotW = W - PAD_X * 2;
  const plotH = H - PAD_TOP - PAD_BOT;
  const baselineY = PAD_TOP + plotH;

  const getX = (idx: number) =>
    PAD_X + (buckets.length > 1 ? (idx / (buckets.length - 1)) * plotW : plotW / 2);
  const getY = (val: number) =>
    baselineY - Math.min(val / maxVal, 1) * plotH;

  const incomePts = buckets.map((b, i) => ({ x: getX(i), y: getY(b.income) }));
  const expensePts = buckets.map((b, i) => ({ x: getX(i), y: getY(b.expense) }));

  const incomeLine = buildSmoothPath(incomePts);
  const incomeArea = `${incomeLine} L ${getX(buckets.length - 1).toFixed(1)} ${baselineY} L ${getX(0).toFixed(1)} ${baselineY} Z`;

  const expenseLine = buildSmoothPath(expensePts);
  const expenseArea = `${expenseLine} L ${getX(buckets.length - 1).toFixed(1)} ${baselineY} L ${getX(0).toFixed(1)} ${baselineY} Z`;

  const hovered = hoverIdx !== null ? buckets[hoverIdx] : null;
  const mask = (n: number) => (hideNumbers ? "Rp ••••••" : formatRupiah(n));

  const primaryHex = isBusiness ? "#3B82F6" : "#10B981";

  return (
    <div className="relative overflow-hidden rounded-3xl border border-slate-200/70 bg-white p-5 shadow-[0_2px_20px_-4px_rgba(15,23,42,0.05)] transition-colors dark:border-white/[0.07] dark:bg-[#101622]">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              Tren Arus Kas Harian
            </h3>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500 dark:bg-white/[0.06] dark:text-slate-400">
              {formatMonthIndo(selectedMonth)}
            </span>
          </div>
          {hovered ? (
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs tabular-nums">
              <span className="font-semibold text-slate-500 dark:text-slate-400">
                Tgl {hovered.day}:
              </span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                +{mask(hovered.income)}
              </span>
              <span className="font-bold text-rose-500 dark:text-rose-400">
                -{mask(hovered.expense)}
              </span>
            </div>
          ) : (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Arahkan kursor pada grafik untuk melihat detail per tanggal
            </p>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-3 text-xs font-medium sm:flex">
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: primaryHex }}
              />
              Masuk
            </span>
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
              Keluar
            </span>
          </div>

          <div className="flex rounded-xl bg-slate-100 p-0.5 dark:bg-white/[0.06]">
            <button
              type="button"
              onClick={() => setChartMode("area")}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                chartMode === "area"
                  ? "bg-white text-slate-900 shadow-2xs dark:bg-white/15 dark:text-white"
                  : "text-slate-500 hover:text-slate-800 dark:text-slate-400"
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" />
              Kurva
            </button>
            <button
              type="button"
              onClick={() => setChartMode("bar")}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                chartMode === "bar"
                  ? "bg-white text-slate-900 shadow-2xs dark:bg-white/15 dark:text-white"
                  : "text-slate-500 hover:text-slate-800 dark:text-slate-400"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Batang
            </button>
          </div>
        </div>
      </div>

      {/* Interactive SVG Canvas */}
      <div className="relative select-none">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-52 w-full overflow-visible"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="incomeGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={primaryHex} stopOpacity="0.32" />
              <stop offset="100%" stopColor={primaryHex} stopOpacity="0.0" />
            </linearGradient>
            <linearGradient id="expenseGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F43F5E" stopOpacity="0.26" />
              <stop offset="100%" stopColor="#F43F5E" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid Lines */}
          {[0, 0.33, 0.66, 1].map((step) => {
            const y = PAD_TOP + plotH * step;
            return (
              <line
                key={step}
                x1={PAD_X}
                x2={W - PAD_X}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeDasharray={step === 1 ? undefined : "4 4"}
                className="text-slate-200/80 dark:text-white/[0.06]"
              />
            );
          })}

          {chartMode === "area" ? (
            <>
              <path d={incomeArea} fill="url(#incomeGrad)" />
              <path
                d={incomeLine}
                fill="none"
                stroke={primaryHex}
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <path d={expenseArea} fill="url(#expenseGrad)" />
              <path
                d={expenseLine}
                fill="none"
                stroke="#F43F5E"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </>
          ) : (
            buckets.map((b, i) => {
              const cx = getX(i);
              const bw = Math.max(plotW / buckets.length / 2.8, 3);
              const incY = getY(b.income);
              const expY = getY(b.expense);
              return (
                <g key={b.day}>
                  {b.income > 0 && (
                    <rect
                      x={cx - bw - 1}
                      y={incY}
                      width={bw}
                      height={Math.max(baselineY - incY, 2)}
                      rx={2}
                      fill={primaryHex}
                      opacity={hoverIdx === i ? 1 : 0.82}
                    />
                  )}
                  {b.expense > 0 && (
                    <rect
                      x={cx + 1}
                      y={expY}
                      width={bw}
                      height={Math.max(baselineY - expY, 2)}
                      rx={2}
                      fill="#F43F5E"
                      opacity={hoverIdx === i ? 1 : 0.82}
                    />
                  )}
                </g>
              );
            })
          )}

          {/* Hover Guideline & Active Dots */}
          {hoverIdx !== null && (
            <g>
              <line
                x1={getX(hoverIdx)}
                x2={getX(hoverIdx)}
                y1={PAD_TOP}
                y2={baselineY}
                stroke="currentColor"
                strokeWidth="1.5"
                strokeDasharray="3 3"
                className="text-slate-400 dark:text-slate-500"
              />
              <circle
                cx={getX(hoverIdx)}
                cy={getY(buckets[hoverIdx].income)}
                r="5"
                fill={primaryHex}
                stroke="white"
                strokeWidth="2"
              />
              <circle
                cx={getX(hoverIdx)}
                cy={getY(buckets[hoverIdx].expense)}
                r="5"
                fill="#F43F5E"
                stroke="white"
                strokeWidth="2"
              />
            </g>
          )}

          {/* X-Axis Day Labels */}
          {buckets.map((b, i) => {
            if (b.day !== 1 && b.day % 5 !== 0 && b.day !== buckets.length) {
              return null;
            }
            return (
              <text
                key={b.day}
                x={getX(i)}
                y={H - 6}
                textAnchor="middle"
                className="fill-slate-400 text-[10px] font-medium tabular-nums dark:fill-slate-500"
              >
                {b.day}
              </text>
            );
          })}

          {/* Invisible Interactive Hover Columns */}
          {buckets.map((b, i) => {
            const colW = plotW / buckets.length;
            return (
              <rect
                key={b.day}
                x={getX(i) - colW / 2}
                y={0}
                width={colW}
                height={H}
                fill="transparent"
                className="cursor-crosshair"
                onMouseEnter={() => setHoverIdx(i)}
              />
            );
          })}
        </svg>

        {!hasAnyActivity && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-2 text-xs font-medium text-slate-500 shadow-sm backdrop-blur-xs dark:border-white/10 dark:bg-slate-900/90 dark:text-slate-400">
              Belum ada aktivitas di bulan ini — ketik di Smart Bar atas untuk mulai mencatat ✨
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
