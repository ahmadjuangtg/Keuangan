"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  ArrowUpRight,
  ArrowDownRight,
  Bot,
  Briefcase,
  Camera,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CreditCard,
  Database,
  Eye,
  EyeOff,
  LayoutGrid,
  ListFilter,
  LogOut,
  Moon,
  Pencil,
  PieChart,
  Plus,
  ReceiptText,
  Search,
  Sparkles,
  Sun,
  Tags,
  Trash2,
  User,
  Wallet as WalletIcon,
  Wifi,
  X,
} from "lucide-react";
import {
  TelegramLinkInfo,
  Transaction,
  TransactionType,
  Wallet,
  WalletType,
  WorkspaceSnapshot,
} from "@/types/finance";
import {
  formatDateIndo,
  formatMonthIndo,
  formatRupiah,
  getTodayISO,
} from "@/lib/format";
import {
  removeTransactionAction,
  seedSampleDataAction,
  signOutAction,
} from "@/app/actions";
import TransactionModal, {
  TransactionPrefill,
} from "@/components/TransactionModal";
import WalletManagerModal, {
  WALLET_TYPE_LABELS,
  WalletTypeIcon,
} from "@/components/WalletManagerModal";
import CategoryManagerModal from "@/components/CategoryManagerModal";
import WorkspaceModal from "@/components/WorkspaceModal";
import CashflowChart from "@/components/CashflowChart";
import CategoryDonut, { CategorySlice } from "@/components/CategoryDonut";
import SmartQuickBar, { FloatingToast } from "@/components/SmartQuickBar";
import TelegramHubModal from "@/components/TelegramHubModal";

type NavSection = "overview" | "transactions" | "wallets" | "analytics";

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function getWalletCardGradient(type: WalletType, index: number): string {
  if (type === "bank") {
    return index % 2 === 0
      ? "from-blue-600 via-indigo-600 to-slate-900"
      : "from-sky-600 via-blue-700 to-indigo-950";
  }
  if (type === "cash") {
    return "from-emerald-500 via-teal-600 to-emerald-950";
  }
  if (type === "ewallet") {
    return "from-violet-600 via-fuchsia-600 to-indigo-950";
  }
  return "from-slate-800 via-slate-900 to-black";
}

function formatDayGroupLabel(dateStr: string): string {
  const today = getTodayISO();
  if (dateStr === today) return "Hari Ini";
  const [y, m, d] = today.split("-").map(Number);
  const yest = new Date(y, m - 1, d - 1);
  const yestISO = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(yest.getDate()).padStart(2, "0")}`;
  if (dateStr === yestISO) return "Kemarin";
  return formatDateIndo(dateStr);
}

export default function FinanceDashboard({
  snapshot,
}: {
  snapshot: WorkspaceSnapshot;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const {
    mode,
    userEmail,
    workspaces,
    activeWorkspace,
    wallets,
    categories,
    transactions,
    summary,
  } = snapshot;

  const isBusiness = activeWorkspace.type === "business";

  // UI Preferences (Theme & Privacy Balance Mask)
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [hideNumbers, setHideNumbers] = useState<boolean>(false);
  const [activeNav, setActiveNav] = useState<NavSection>("overview");
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedTxId, setExpandedTxId] = useState<string | null>(null);

  // Modals / Slide-Over Drawers
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalInitialType, setTxModalInitialType] =
    useState<TransactionType>("expense");
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [txPrefill, setTxPrefill] = useState<TransactionPrefill | null>(null);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [workspaceModalOpen, setWorkspaceModalOpen] = useState(false);
  const [telegramModalOpen, setTelegramModalOpen] = useState(false);
  const [viewingReceiptTx, setViewingReceiptTx] = useState<Transaction | null>(
    null
  );
  const [tgInfo, setTgInfo] = useState<TelegramLinkInfo | null>(null);
  const [showCloudPopover, setShowCloudPopover] = useState(false);

  // Filters
  const [filterType, setFilterType] = useState<"all" | TransactionType>("all");
  const [filterWalletId, setFilterWalletId] = useState<string>("all");
  const [filterCategoryId, setFilterCategoryId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const triggerToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("arusku-theme");
    const preferDark = savedTheme ? savedTheme === "dark" : true;
    setDarkMode(preferDark);
    document.documentElement.classList.toggle("dark", preferDark);

    const savedPrivacy = window.localStorage.getItem("arusku-privacy") === "1";
    setHideNumbers(savedPrivacy);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 3200);
    return () => clearTimeout(t);
  }, [toastMsg]);

  // Background Telegram status & real-time transaction sync
  useEffect(() => {
    let prevUpdateAt: string | null = null;
    let active = true;

    const checkTg = async () => {
      try {
        const res = await fetch("/api/telegram/status", { cache: "no-store" });
        if (!res.ok || !active) return;
        const info = (await res.json()) as TelegramLinkInfo;
        setTgInfo(info);
        if (
          prevUpdateAt !== null &&
          info.lastUpdateAt &&
          info.lastUpdateAt !== prevUpdateAt
        ) {
          router.refresh();
        }
        prevUpdateAt = info.lastUpdateAt || "";
      } catch {
        // ignore offline check
      }
    };

    void checkTg();
    const interval = setInterval(() => {
      void checkTg();
    }, 4500);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [router]);

  // Keyboard shortcut 'N' to open new transaction drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key.toLowerCase() === "n" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setEditingTx(null);
        setTxPrefill(null);
        setTxModalInitialType("expense");
        setTxModalOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const toggleTheme = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle("dark", next);
    window.localStorage.setItem("arusku-theme", next ? "dark" : "light");
  };

  const togglePrivacy = () => {
    const next = !hideNumbers;
    setHideNumbers(next);
    window.localStorage.setItem("arusku-privacy", next ? "1" : "0");
  };

  const mask = (amount: number) =>
    hideNumbers ? "Rp •••••••" : formatRupiah(amount);

  const navigateWorkspaceOrMonth = (wsId: string, month: string) => {
    setFilterWalletId("all");
    setFilterCategoryId("all");
    router.push(`/?ws=${wsId}&month=${month}`);
  };

  const openNewTransaction = (
    type: TransactionType = "expense",
    prefill?: TransactionPrefill
  ) => {
    setEditingTx(null);
    setTxPrefill(prefill || null);
    setTxModalInitialType(prefill?.type || type);
    setTxModalOpen(true);
  };

  const openEditTransaction = (tx: Transaction) => {
    setTxPrefill(null);
    setEditingTx(tx);
    setTxModalInitialType(tx.type);
    setTxModalOpen(true);
  };

  const handleConfirmDelete = (txId: string) => {
    startTransition(async () => {
      const res = await removeTransactionAction(txId);
      setConfirmDeleteId(null);
      if (res.ok) {
        triggerToast("Transaksi dihapus & saldo disesuaikan");
      }
    });
  };

  const handleSeedDemo = () => {
    startTransition(async () => {
      const res = await seedSampleDataAction(
        activeWorkspace.id,
        summary.selectedMonth
      );
      if (res.ok) {
        triggerToast("Data simulasi interaktif berhasil dimuat ✨");
      }
    });
  };

  const handleSignOut = () => {
    startTransition(async () => {
      await signOutAction();
      router.push("/login");
    });
  };

  // Filtered Transactions
  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (!tx.transaction_date.startsWith(summary.selectedMonth)) {
        return false;
      }
      if (filterType !== "all" && tx.type !== filterType) return false;
      if (
        filterWalletId !== "all" &&
        tx.wallet_id !== filterWalletId &&
        tx.to_wallet_id !== filterWalletId
      ) {
        return false;
      }
      if (
        filterCategoryId !== "all" &&
        (tx.category_id || "uncategorized") !== filterCategoryId
      ) {
        return false;
      }
      if (q) {
        const hay = `${tx.description} ${tx.category_name || ""} ${
          tx.items_detail || ""
        } ${tx.wallet_name || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    transactions,
    summary.selectedMonth,
    filterType,
    filterWalletId,
    filterCategoryId,
    searchQuery,
  ]);

  // Group filtered transactions chronologically by Date
  const groupedTransactions = useMemo(() => {
    const groups: Array<{
      date: string;
      label: string;
      netDay: number;
      items: Transaction[];
    }> = [];
    const map = new Map<string, (typeof groups)[number]>();

    for (const tx of filteredTransactions) {
      let grp = map.get(tx.transaction_date);
      if (!grp) {
        grp = {
          date: tx.transaction_date,
          label: formatDayGroupLabel(tx.transaction_date),
          netDay: 0,
          items: [],
        };
        map.set(tx.transaction_date, grp);
        groups.push(grp);
      }
      grp.items.push(tx);
      if (tx.type === "income") grp.netDay += tx.amount;
      if (tx.type === "expense") grp.netDay -= tx.amount;
    }
    return groups;
  }, [filteredTransactions]);

  // Category Slices for Donut Chart
  const categorySlices = useMemo<CategorySlice[]>(() => {
    const map = new Map<string, { id: string; name: string; total: number }>();
    let grandTotal = 0;

    for (const tx of transactions) {
      if (!tx.transaction_date.startsWith(summary.selectedMonth)) continue;
      if (tx.type !== "expense") continue;
      const key = tx.category_id || "uncategorized";
      const name = tx.category_name || "Tanpa Kategori";
      const prev = map.get(key) || { id: key, name, total: 0 };
      prev.total += tx.amount;
      map.set(key, prev);
      grandTotal += tx.amount;
    }

    return Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .map((item) => ({
        ...item,
        percent:
          grandTotal > 0 ? Math.round((item.total / grandTotal) * 100) : 0,
      }));
  }, [transactions, summary.selectedMonth]);

  // Business Profit & Loss
  const businessPnl = useMemo(() => {
    const catGroupMap = new Map(categories.map((c) => [c.id, c.group_type]));
    let revenue = 0;
    let otherIncome = 0;
    let operationalExpense = 0;
    let nonOperationalExpense = 0;

    for (const tx of transactions) {
      if (!tx.transaction_date.startsWith(summary.selectedMonth)) continue;
      const grp = tx.category_id ? catGroupMap.get(tx.category_id) : undefined;
      if (tx.type === "income") {
        if (grp === "non_operational") otherIncome += tx.amount;
        else revenue += tx.amount;
      } else if (tx.type === "expense") {
        if (grp === "non_operational") nonOperationalExpense += tx.amount;
        else operationalExpense += tx.amount;
      }
    }

    const operatingProfit = revenue - operationalExpense;
    const netProfit = operatingProfit + otherIncome - nonOperationalExpense;

    return {
      revenue,
      otherIncome,
      operationalExpense,
      nonOperationalExpense,
      operatingProfit,
      netProfit,
    };
  }, [categories, transactions, summary.selectedMonth]);

  const savingsRate =
    summary.monthlyIncome > 0
      ? Math.round(
          ((summary.monthlyIncome - summary.monthlyExpense) /
            summary.monthlyIncome) *
            100
        )
      : 0;

  const isEmptyMonth =
    transactions.filter((t) =>
      t.transaction_date.startsWith(summary.selectedMonth)
    ).length === 0 && summary.totalBalance === 0;

  return (
    <div className="relative flex min-h-screen flex-col lg:flex-row">
      {/* Subtle Ambient Aurora Glow in Dark Mode */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className={`absolute -left-32 -top-32 h-96 w-96 rounded-full blur-[130px] transition-colors duration-700 ${
            isBusiness
              ? "bg-blue-500/10 dark:bg-blue-600/15"
              : "bg-emerald-500/10 dark:bg-emerald-500/15"
          }`}
        />
        <div className="absolute right-0 top-1/3 h-80 w-80 rounded-full bg-indigo-500/5 blur-[130px] dark:bg-indigo-500/10" />
      </div>

      {/* =================================================================== */}
      {/* LEFT SLEEK SIDEBAR (Desktop)                                        */}
      {/* =================================================================== */}
      <aside className="z-20 hidden w-68 shrink-0 flex-col justify-between border-r border-slate-200/80 bg-white/80 p-5 backdrop-blur-xl lg:flex dark:border-white/[0.07] dark:bg-[#0B0F18]/90">
        <div className="space-y-6">
          {/* Brand + Quick Icons */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div
                className={`flex h-9 w-9 items-center justify-center rounded-2xl text-white shadow-lg transition-colors ${
                  isBusiness
                    ? "bg-gradient-to-br from-blue-500 to-indigo-600 shadow-blue-500/25"
                    : "bg-gradient-to-br from-emerald-400 to-teal-600 shadow-emerald-500/25"
                }`}
              >
                <WalletIcon className="h-4.5 w-4.5" />
              </div>
              <div>
                <p className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                  ArusKu
                </p>
                <p className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                  Smart Finance
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={togglePrivacy}
                title={hideNumbers ? "Tampilkan nominal" : "Sembunyikan nominal"}
                className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.07] dark:hover:text-white"
              >
                {hideNumbers ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                title="Ubah tema Dark / Light"
                className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.07] dark:hover:text-white"
              >
                {darkMode ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {/* Multi-Workspace Switcher Card */}
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-2 dark:border-white/[0.07] dark:bg-white/[0.03]">
            <div className="mb-1.5 flex items-center justify-between px-2 pt-0.5">
              <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                Workspace / Buku
              </span>
              <button
                type="button"
                onClick={() => setWorkspaceModalOpen(true)}
                className="flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-bold text-emerald-600 hover:bg-emerald-500/10 dark:text-emerald-400"
              >
                <Plus className="h-3 w-3" /> Baru
              </button>
            </div>
            <div className="space-y-1">
              {workspaces.map((ws) => {
                const active = ws.id === activeWorkspace.id;
                const biz = ws.type === "business";
                return (
                  <button
                    key={ws.id}
                    type="button"
                    onClick={() =>
                      navigateWorkspaceOrMonth(ws.id, summary.selectedMonth)
                    }
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-bold transition ${
                      active
                        ? biz
                          ? "bg-blue-600 text-white shadow-md shadow-blue-600/25"
                          : "bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20"
                        : "text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-white/[0.06]"
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      {biz ? (
                        <Briefcase className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <User className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span className="truncate">{ws.name}</span>
                    </span>
                    {active && (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary Navigation Menu */}
          <nav className="space-y-1">
            <p className="mb-2 px-3 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
              Menu Utama
            </p>
            {(
              [
                ["overview", "Dashboard Overview", LayoutGrid],
                ["transactions", "Riwayat Transaksi", ListFilter],
                ["wallets", "Kartu & Dompet", CreditCard],
                [
                  "analytics",
                  isBusiness ? "Laba Rugi & Analitik" : "Analitik & Rasio",
                  PieChart,
                ],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = activeNav === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveNav(id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-bold transition ${
                    active
                      ? "bg-slate-900 text-white dark:bg-white/12 dark:text-white"
                      : "text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.05] dark:hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setCategoryModalOpen(true)}
              className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.05] dark:hover:text-white"
            >
              <Tags className="h-4 w-4" />
              <span>Kategori Buku</span>
            </button>
          </nav>
        </div>

        {/* Bottom Sidebar Footer: Interactive Telegram AI Card + Compact Storage Mode */}
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setTelegramModalOpen(true)}
            className="group w-full rounded-2xl border border-sky-500/25 bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950 p-3.5 text-left text-white shadow-md transition hover:-translate-y-0.5 hover:border-sky-400/50 dark:border-sky-400/20 dark:from-sky-500/10 dark:to-blue-600/5"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400">
                  <Bot className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-bold">Telegram AI Bot</p>
                  <p className="text-[10px] text-slate-300">
                    {tgInfo?.linkedTelegramUserId
                      ? `🟢 Aktif • @${tgInfo.botUsername || "Terhubung"}`
                      : tgInfo?.hasBotToken
                      ? "🟡 Klik untuk Pair Akun"
                      : "Klik untuk Hubungkan"}
                  </p>
                </div>
              </div>
              <span className="text-xs text-sky-400 transition group-hover:translate-x-0.5">
                →
              </span>
            </div>
          </button>

          <div className="relative">
            {mode === "local" ? (
              <button
                type="button"
                onClick={() => setShowCloudPopover((v) => !v)}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-slate-300"
              >
                <span className="flex items-center gap-2">
                  <Database className="h-3.5 w-3.5 text-amber-500" />
                  Penyimpanan Lokal
                </span>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
                  Cloud →
                </span>
              </button>
            ) : (
              <div className="flex items-center justify-between rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-xs">
                <span className="flex items-center gap-2 truncate font-semibold text-emerald-700 dark:text-emerald-300">
                  <Cloud className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{userEmail}</span>
                </span>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleSignOut}
                  title="Keluar"
                  className="text-slate-400 hover:text-rose-500"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {showCloudPopover && mode === "local" && (
              <div className="animate-scale-in absolute bottom-12 left-0 z-40 w-72 rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-2xl dark:border-white/10 dark:bg-[#151C2C]">
                <p className="font-bold text-slate-900 dark:text-white">
                  Aktifkan Supabase Cloud Gratis
                </p>
                <p className="mt-1 leading-relaxed text-slate-500 dark:text-slate-400">
                  Saat ini data tersimpan aman di{" "}
                  <code className="rounded bg-slate-100 px-1 dark:bg-white/10">
                    .data/db.json
                  </code>
                  . Jalankan{" "}
                  <code className="rounded bg-slate-100 px-1 dark:bg-white/10">
                    supabase/schema.sql
                  </code>{" "}
                  di Supabase lalu isi URL & Key pada{" "}
                  <code className="rounded bg-slate-100 px-1 dark:bg-white/10">
                    .env.local
                  </code>
                  .
                </p>
                <button
                  type="button"
                  onClick={() => setShowCloudPopover(false)}
                  className="mt-2.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400"
                >
                  Mengerti
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* =================================================================== */}
      {/* MAIN CONTENT AREA                                                   */}
      {/* =================================================================== */}
      <div className="z-10 flex-1 pb-24 lg:pb-12">
        {/* Top Floating Glass Header */}
        <header className="sticky top-0 z-20 border-b border-slate-200/60 bg-[#F3F5F9]/85 px-4 py-3.5 backdrop-blur-xl sm:px-8 dark:border-white/[0.06] dark:bg-[#080B12]/85">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            {/* Mobile Workspace Switcher + Title */}
            <div className="flex items-center gap-3">
              <div className="lg:hidden">
                <select
                  value={activeWorkspace.id}
                  onChange={(e) => {
                    if (e.target.value === "__new__") {
                      setWorkspaceModalOpen(true);
                    } else {
                      navigateWorkspaceOrMonth(
                        e.target.value,
                        summary.selectedMonth
                      );
                    }
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 dark:border-white/10 dark:bg-[#121826] dark:text-white"
                >
                  {workspaces.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.type === "business" ? "💼 " : "👤 "}
                      {ws.name}
                    </option>
                  ))}
                  <option value="__new__">+ Buat Buku Baru...</option>
                </select>
              </div>

              <div className="hidden lg:block">
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                    {activeWorkspace.name}
                  </h1>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                      isBusiness
                        ? "bg-blue-500/15 text-blue-600 dark:text-blue-400"
                        : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                    }`}
                  >
                    {isBusiness ? "Bisnis" : "Pribadi"}
                  </span>
                </div>
              </div>
            </div>

            {/* Right Actions: Month Selector, Mobile Theme/Privacy, Quick CTA */}
            <div className="flex items-center gap-2">
              {/* Sleek Month Pill */}
              <div className="flex items-center rounded-2xl border border-slate-200/80 bg-white p-1 text-xs font-bold text-slate-700 shadow-2xs dark:border-white/[0.08] dark:bg-[#111826] dark:text-slate-200">
                <button
                  type="button"
                  onClick={() =>
                    navigateWorkspaceOrMonth(
                      activeWorkspace.id,
                      shiftMonth(summary.selectedMonth, -1)
                    )
                  }
                  className="rounded-xl p-1.5 transition hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-28 px-2 text-center">
                  {formatMonthIndo(summary.selectedMonth)}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    navigateWorkspaceOrMonth(
                      activeWorkspace.id,
                      shiftMonth(summary.selectedMonth, 1)
                    )
                  }
                  className="rounded-xl p-1.5 transition hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Mobile Theme & Privacy Buttons */}
              <button
                type="button"
                onClick={togglePrivacy}
                className="rounded-xl border border-slate-200/80 bg-white p-2 text-slate-500 lg:hidden dark:border-white/10 dark:bg-[#111826] dark:text-slate-300"
              >
                {hideNumbers ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                className="rounded-xl border border-slate-200/80 bg-white p-2 text-slate-500 lg:hidden dark:border-white/10 dark:bg-[#111826] dark:text-slate-300"
              >
                {darkMode ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>

              {/* Telegram AI Quick Header Button */}
              <button
                type="button"
                onClick={() => setTelegramModalOpen(true)}
                title="Pengaturan Bot Telegram & Gemini AI"
                className="flex items-center gap-1.5 rounded-2xl border border-sky-500/25 bg-sky-500/10 px-3 py-2 text-xs font-bold text-sky-700 transition hover:bg-sky-500/20 dark:text-sky-300"
              >
                <Bot className="h-4 w-4" />
                <span className="hidden md:inline">
                  {tgInfo?.linkedTelegramUserId ? "Telegram Aktif" : "Telegram AI"}
                </span>
                {tgInfo?.linkedTelegramUserId && (
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                )}
              </button>

              {/* Primary Add Button */}
              <button
                type="button"
                onClick={() => openNewTransaction("expense")}
                className={`hidden items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-bold shadow-lg transition sm:flex ${
                  isBusiness
                    ? "bg-blue-600 text-white shadow-blue-600/25 hover:bg-blue-500"
                    : "bg-emerald-500 text-slate-950 shadow-emerald-500/25 hover:bg-emerald-400"
                }`}
              >
                <Plus className="h-4 w-4 stroke-[2.5]" />
                <span>Transaksi</span>
              </button>
            </div>
          </div>
        </header>

        {/* Page Container */}
        <main className="mx-auto max-w-6xl space-y-6 px-4 pt-5 sm:px-8">
          {/* Top Search & Quick Bar */}
          <SmartQuickBar
            workspaceId={activeWorkspace.id}
            wallets={wallets}
            categories={categories}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onOpenDetailed={(prefill) =>
              openNewTransaction(prefill?.type || "expense", prefill)
            }
            onSuccessToast={triggerToast}
          />

          {/* Interactive Empty-State Onboarding Banner (if balance & tx are 0) */}
          {isEmptyMonth && (
            <div className="animate-fade-in-up flex flex-col justify-between gap-4 rounded-3xl border border-emerald-500/25 bg-gradient-to-r from-emerald-500/10 via-teal-500/5 to-transparent p-5 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-500">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Buku ini masih kosong di {formatMonthIndo(summary.selectedMonth)}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    Ingin melihat grafik interaktif, kartu dompet, dan donut kategori langsung hidup? Muat contoh transaksi simulasi (bisa dihapus kapan saja).
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setWalletModalOpen(true)}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.06] dark:text-white"
                >
                  Atur Saldo Awal
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleSeedDemo}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-md shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {isPending ? "Memuat..." : "Isi Data Simulasi"}
                </button>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW 1: BENTO OVERVIEW                                          */}
          {/* =============================================================== */}
          {activeNav === "overview" && (
            <div className="animate-fade-in-up space-y-6">
              {/* Top Bento Row: Net Worth Hero Card + 3 Metric Bento Tiles */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Net Worth Hero Card (5 cols) */}
                <div
                  className={`relative overflow-hidden rounded-3xl p-6 text-white shadow-xl lg:col-span-5 ${
                    isBusiness
                      ? "bg-gradient-to-br from-blue-600 via-indigo-700 to-slate-950 shadow-blue-900/20"
                      : "bg-gradient-to-br from-emerald-500 via-teal-700 to-slate-950 shadow-emerald-900/20"
                  }`}
                >
                  <div className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-white/10 blur-2xl" />
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold tracking-wider text-white/75 uppercase">
                      Total Saldo Aktif
                    </span>
                    <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-xs">
                      {wallets.length} Kartu / Dompet
                    </span>
                  </div>

                  <p className="mt-3 font-mono text-3xl font-extrabold tracking-tight tabular-nums sm:text-4xl">
                    {mask(summary.totalBalance)}
                  </p>

                  <div className="mt-6 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openNewTransaction("income")}
                      className="flex items-center gap-1.5 rounded-xl bg-white/20 px-3.5 py-2 text-xs font-bold text-white backdrop-blur-xs transition hover:bg-white/30"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                      Pemasukan
                    </button>
                    <button
                      type="button"
                      onClick={() => openNewTransaction("transfer")}
                      className="flex items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-bold text-white backdrop-blur-xs transition hover:bg-white/25"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      Transfer
                    </button>
                    <button
                      type="button"
                      onClick={() => setWalletModalOpen(true)}
                      className="ml-auto text-xs font-semibold text-white/80 underline-offset-4 hover:text-white hover:underline"
                    >
                      Kelola →
                    </button>
                  </div>
                </div>

                {/* 3 Crisp Metric Bento Cards (7 cols) */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-7">
                  {/* Income Tile */}
                  <div className="flex flex-col justify-between rounded-3xl border border-slate-200/70 bg-white p-5 shadow-[0_2px_20px_-4px_rgba(15,23,42,0.05)] dark:border-white/[0.07] dark:bg-[#101622]">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Pemasukan
                      </span>
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500">
                        <ArrowUpRight className="h-4 w-4" />
                      </span>
                    </div>
                    <div className="mt-4">
                      <p className="font-mono text-xl font-extrabold text-emerald-600 tabular-nums dark:text-emerald-400">
                        +{mask(summary.monthlyIncome)}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        Periode {formatMonthIndo(summary.selectedMonth)}
                      </p>
                    </div>
                  </div>

                  {/* Expense Tile */}
                  <div className="flex flex-col justify-between rounded-3xl border border-slate-200/70 bg-white p-5 shadow-[0_2px_20px_-4px_rgba(15,23,42,0.05)] dark:border-white/[0.07] dark:bg-[#101622]">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Pengeluaran
                      </span>
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/15 text-rose-500">
                        <ArrowDownRight className="h-4 w-4" />
                      </span>
                    </div>
                    <div className="mt-4">
                      <p className="font-mono text-xl font-extrabold text-rose-600 tabular-nums dark:text-rose-400">
                        -{mask(summary.monthlyExpense)}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {categorySlices.length} kategori aktif
                      </p>
                    </div>
                  </div>

                  {/* Net Cashflow / Profit Tile */}
                  <div className="flex flex-col justify-between rounded-3xl border border-slate-200/70 bg-white p-5 shadow-[0_2px_20px_-4px_rgba(15,23,42,0.05)] dark:border-white/[0.07] dark:bg-[#101622]">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {isBusiness ? "Laba Bersih" : "Arus Kas Bersih"}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          savingsRate >= 20
                            ? "bg-emerald-500/15 text-emerald-500"
                            : savingsRate >= 0
                            ? "bg-amber-500/15 text-amber-500"
                            : "bg-rose-500/15 text-rose-500"
                        }`}
                      >
                        {summary.monthlyIncome > 0
                          ? `${savingsRate}% margin`
                          : "0%"}
                      </span>
                    </div>
                    <div className="mt-4">
                      <p
                        className={`font-mono text-xl font-extrabold tabular-nums ${
                          summary.monthlyNet >= 0
                            ? "text-slate-900 dark:text-white"
                            : "text-rose-500"
                        }`}
                      >
                        {summary.monthlyNet >= 0 ? "+" : ""}
                        {mask(summary.monthlyNet)}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {summary.monthlyNet >= 0
                          ? "Surplus bulan ini"
                          : "Defisit bulan ini"}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Apple-Wallet Style Interactive Virtual Cards Strip */}
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-xs font-bold tracking-wider text-slate-400 uppercase">
                    Kartu & Dompet Sumber Dana
                  </h2>
                  <div className="flex items-center gap-3">
                    {filterWalletId !== "all" && (
                      <button
                        type="button"
                        onClick={() => setFilterWalletId("all")}
                        className="text-xs font-bold text-emerald-500 hover:underline"
                      >
                        Tampilkan Semua Dompet
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setCategoryModalOpen(true)}
                      className="text-xs font-bold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    >
                      + Kategori
                    </button>
                    <button
                      type="button"
                      onClick={() => setWalletModalOpen(true)}
                      className="text-xs font-bold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    >
                      + Tambah / Atur Saldo
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {wallets.map((w, idx) => {
                    const selected = filterWalletId === w.id;
                    const grad = getWalletCardGradient(w.type, idx);
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() =>
                          setFilterWalletId(selected ? "all" : w.id)
                        }
                        className={`group relative overflow-hidden rounded-3xl bg-gradient-to-br ${grad} p-5 text-left text-white shadow-lg transition-all duration-200 hover:-translate-y-1 hover:shadow-xl ${
                          selected
                            ? "ring-4 ring-emerald-400 ring-offset-2 ring-offset-[#F3F5F9] dark:ring-offset-[#080B12]"
                            : ""
                        }`}
                      >
                        <div className="pointer-events-none absolute -right-6 -bottom-8 h-28 w-28 rounded-full bg-white/10 blur-xl transition group-hover:scale-125" />
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15 backdrop-blur-xs">
                              <WalletTypeIcon type={w.type} />
                            </span>
                            <div>
                              <div className="flex items-center gap-1.5">
                                <p className="text-xs font-bold text-white">
                                  {w.name}
                                </p>
                                {w.is_default && (
                                  <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[9px] font-bold tracking-wide uppercase">
                                    Utama
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-white/65">
                                {WALLET_TYPE_LABELS[w.type]}
                              </p>
                            </div>
                          </div>
                          <Wifi className="h-4 w-4 rotate-90 text-white/40" />
                        </div>

                        <div className="mt-5 flex items-end justify-between">
                          <div>
                            <p className="text-[10px] tracking-wider text-white/60 uppercase">
                              Saldo Tersedia
                            </p>
                            <p className="mt-0.5 font-mono text-xl font-extrabold tracking-tight tabular-nums">
                              {mask(w.current_balance ?? w.initial_balance)}
                            </p>
                          </div>
                          {selected && (
                            <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-extrabold text-slate-900">
                              Difilter
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Interactive Charts Row: Daily Cashflow Area/Bar (8 cols) + Category Donut (4 cols) */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="lg:col-span-8">
                  <CashflowChart
                    transactions={transactions}
                    selectedMonth={summary.selectedMonth}
                    isBusiness={isBusiness}
                    hideNumbers={hideNumbers}
                  />
                </div>
                <div className="lg:col-span-4">
                  <CategoryDonut
                    slices={categorySlices}
                    totalExpense={summary.monthlyExpense}
                    selectedCategoryId={filterCategoryId}
                    onSelectCategory={setFilterCategoryId}
                    onManageCategories={() => setCategoryModalOpen(true)}
                    hideNumbers={hideNumbers}
                  />
                </div>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW 3: DEDICATED WALLETS & VIRTUAL CARDS                       */}
          {/* =============================================================== */}
          {activeNav === "wallets" && (
            <div className="animate-fade-in-up space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    Portofolio Dompet & Rekening
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Kelola saldo awal, rekening bank, kas tunai, dan transfer antar-kartu
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => openNewTransaction("transfer")}
                    className="flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 dark:border-white/10 dark:bg-[#111826] dark:text-white"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5 text-sky-500" />
                    Transfer Saldo
                  </button>
                  <button
                    type="button"
                    onClick={() => setWalletModalOpen(true)}
                    className="flex items-center gap-1.5 rounded-2xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950"
                  >
                    <Plus className="h-4 w-4" />
                    Tambah / Edit Dompet
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {wallets.map((w, idx) => {
                  const bal = w.current_balance ?? w.initial_balance;
                  const share =
                    summary.totalBalance > 0 && bal > 0
                      ? Math.min(
                          Math.round((bal / summary.totalBalance) * 100),
                          100
                        )
                      : 0;
                  return (
                    <div
                      key={w.id}
                      className="overflow-hidden rounded-3xl border border-slate-200/70 bg-white p-1.5 shadow-xs dark:border-white/[0.07] dark:bg-[#101622]"
                    >
                      <div
                        className={`rounded-2xl bg-gradient-to-br ${getWalletCardGradient(
                          w.type,
                          idx
                        )} p-5 text-white`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="rounded-lg bg-white/15 px-2.5 py-1 text-[10px] font-bold uppercase">
                            {WALLET_TYPE_LABELS[w.type]}
                          </span>
                          <Wifi className="h-4 w-4 rotate-90 text-white/50" />
                        </div>
                        <p className="mt-4 text-sm font-bold text-white/90">
                          {w.name}
                        </p>
                        <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums">
                          {mask(bal)}
                        </p>
                      </div>
                      <div className="flex items-center justify-between px-4 py-3 text-xs">
                        <span className="text-slate-500 dark:text-slate-400">
                          Porsi Saldo: <strong>{share}%</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setFilterWalletId(w.id);
                            setActiveNav("transactions");
                          }}
                          className="font-bold text-emerald-600 hover:underline dark:text-emerald-400"
                        >
                          Lihat Mutasi →
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW 4: ANALYTICS & BUSINESS INCOME STATEMENT (LABA RUGI)       */}
          {/* =============================================================== */}
          {activeNav === "analytics" && (
            <div className="animate-fade-in-up grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-5 lg:col-span-7">
                <CashflowChart
                  transactions={transactions}
                  selectedMonth={summary.selectedMonth}
                  isBusiness={isBusiness}
                  hideNumbers={hideNumbers}
                />

                {/* Income Statement / Laba Rugi Waterfall Card */}
                <div className="rounded-3xl border border-slate-200/70 bg-white p-6 shadow-xs dark:border-white/[0.07] dark:bg-[#101622]">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                        {isBusiness
                          ? "Laporan Laba Rugi (Income Statement)"
                          : "Ringkasan Rasio Keuangan"}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Periode {formatMonthIndo(summary.selectedMonth)}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${
                        businessPnl.netProfit >= 0
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : "bg-rose-500/15 text-rose-500"
                      }`}
                    >
                      {businessPnl.netProfit >= 0 ? "Profit / Surplus" : "Rugi / Defisit"}
                    </span>
                  </div>

                  <div className="space-y-3 text-sm tabular-nums">
                    <div className="flex justify-between rounded-2xl bg-slate-50 px-4 py-3 dark:bg-white/[0.03]">
                      <span className="font-medium text-slate-600 dark:text-slate-300">
                        {isBusiness ? "Pendapatan Usaha Utama" : "Total Pemasukan"}
                      </span>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        +{mask(businessPnl.revenue)}
                      </span>
                    </div>

                    <div className="flex justify-between rounded-2xl bg-slate-50 px-4 py-3 dark:bg-white/[0.03]">
                      <span className="font-medium text-slate-600 dark:text-slate-300">
                        {isBusiness ? "Beban Operasional" : "Pengeluaran Rutin"}
                      </span>
                      <span className="font-mono font-bold text-rose-500">
                        -{mask(businessPnl.operationalExpense)}
                      </span>
                    </div>

                    {isBusiness && (
                      <>
                        <div className="flex justify-between px-4 py-1 text-xs text-slate-500">
                          <span>Laba Operasional</span>
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            {mask(businessPnl.operatingProfit)}
                          </span>
                        </div>
                        <div className="flex justify-between px-4 py-1 text-xs text-slate-500">
                          <span>Pendapatan / (Beban) Non-Operasional & Pajak</span>
                          <span className="font-mono">
                            {mask(
                              businessPnl.otherIncome -
                                businessPnl.nonOperationalExpense
                            )}
                          </span>
                        </div>
                      </>
                    )}

                    <div
                      className={`flex items-center justify-between rounded-2xl p-4 text-white ${
                        isBusiness
                          ? "bg-gradient-to-r from-blue-600 to-indigo-600"
                          : "bg-gradient-to-r from-emerald-500 to-teal-600"
                      }`}
                    >
                      <span className="font-bold">
                        {isBusiness ? "Laba Bersih Akhir" : "Tabungan Bersih"}
                      </span>
                      <span className="font-mono text-lg font-extrabold">
                        {mask(businessPnl.netProfit)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5">
                <CategoryDonut
                  slices={categorySlices}
                  totalExpense={summary.monthlyExpense}
                  selectedCategoryId={filterCategoryId}
                  onSelectCategory={setFilterCategoryId}
                  hideNumbers={hideNumbers}
                />
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* INTERACTIVE GROUPED TRANSACTION LEDGER (Overview & Transactions)*/}
          {/* =============================================================== */}
          {(activeNav === "overview" || activeNav === "transactions") && (
            <section className="rounded-3xl border border-slate-200/70 bg-white p-5 shadow-[0_2px_20px_-4px_rgba(15,23,42,0.05)] sm:p-6 dark:border-white/[0.07] dark:bg-[#101622]">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                    Aktivitas & Mutasi Transaksi
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {filteredTransactions.length} transaksi di{" "}
                    {formatMonthIndo(summary.selectedMonth)}
                  </p>
                </div>

                {/* Active Filter Chips (mudah dilihat & dihapus 1 klik) */}
                {(filterWalletId !== "all" || filterCategoryId !== "all") && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {filterWalletId !== "all" && (
                      <button
                        type="button"
                        onClick={() => setFilterWalletId("all")}
                        className="flex items-center gap-1 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300"
                      >
                        <span>
                          Dompet:{" "}
                          {wallets.find((w) => w.id === filterWalletId)?.name ||
                            "Terpilih"}
                        </span>
                        <X className="h-3 w-3" />
                      </button>
                    )}
                    {filterCategoryId !== "all" && (
                      <button
                        type="button"
                        onClick={() => setFilterCategoryId("all")}
                        className="flex items-center gap-1 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300"
                      >
                        <span>
                          Kategori:{" "}
                          {categories.find((c) => c.id === filterCategoryId)
                            ?.name || "Terpilih"}
                        </span>
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Filter Chips & Instant Search */}
              <div className="mb-5 flex flex-col gap-3 sm:flex-row">
                <div className="flex rounded-2xl bg-slate-100 p-1 text-xs font-bold dark:bg-white/[0.05]">
                  {(
                    [
                      ["all", "Semua"],
                      ["expense", "Keluar"],
                      ["income", "Masuk"],
                      ["transfer", "Transfer"],
                    ] as const
                  ).map(([val, label]) => {
                    const isTabActive =
                      val === "all"
                        ? filterType === "all" &&
                          filterCategoryId === "all" &&
                          filterWalletId === "all"
                        : filterType === val;

                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          setFilterType(val);
                          if (val === "all") {
                            setFilterCategoryId("all");
                            setFilterWalletId("all");
                            setSearchQuery("");
                          }
                        }}
                        className={`rounded-xl px-3.5 py-1.5 transition ${
                          isTabActive
                            ? "bg-white text-slate-900 shadow-2xs dark:bg-white/15 dark:text-white"
                            : "text-slate-500 hover:text-slate-800 dark:text-slate-400"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Pencarian"
                    className="w-full rounded-2xl border border-slate-200/80 bg-slate-50/60 py-2 pl-10 pr-4 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-white"
                  />
                </div>
              </div>

              {/* Grouped Chronological List */}
              {groupedTransactions.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 py-14 text-center dark:border-white/10">
                  <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
                    Belum ada catatan transaksi
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-slate-400">
                    Gunakan Smart Quick-Input di bagian atas atau tekan tombol{" "}
                    <kbd className="rounded border px-1.5 py-0.5 font-mono text-[10px]">
                      N
                    </kbd>{" "}
                    di keyboard untuk mulai mencatat.
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  {groupedTransactions.map((group) => (
                    <div key={group.date}>
                      {/* Date Header with Daily Subtotal */}
                      <div className="mb-2 flex items-center justify-between px-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                        <span>{group.label}</span>
                        {group.netDay !== 0 && (
                          <span className="font-mono tabular-nums">
                            {group.netDay > 0 ? "+" : ""}
                            {mask(group.netDay)}
                          </span>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        {group.items.map((tx) => {
                          const isIncome = tx.type === "income";
                          const isTransfer = tx.type === "transfer";
                          const isExpanded = expandedTxId === tx.id;
                          const confirmingDelete = confirmDeleteId === tx.id;

                          return (
                            <div
                              key={tx.id}
                              className="group rounded-2xl border border-transparent bg-slate-50/70 px-3.5 py-3 transition hover:border-slate-200 hover:bg-white dark:bg-white/[0.025] dark:hover:border-white/10 dark:hover:bg-white/[0.05]"
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div
                                  onClick={() =>
                                    tx.items_detail &&
                                    setExpandedTxId(isExpanded ? null : tx.id)
                                  }
                                  className={`flex min-w-0 flex-1 items-center gap-3.5 ${
                                    tx.items_detail ? "cursor-pointer" : ""
                                  }`}
                                >
                                  <div
                                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl transition-transform group-hover:scale-105 ${
                                      isIncome
                                        ? "bg-emerald-500/15 text-emerald-500"
                                        : isTransfer
                                        ? "bg-sky-500/15 text-sky-500"
                                        : "bg-rose-500/15 text-rose-500"
                                    }`}
                                  >
                                    {isIncome ? (
                                      <ArrowUpRight className="h-5 w-5" />
                                    ) : isTransfer ? (
                                      <ArrowLeftRight className="h-4.5 w-4.5" />
                                    ) : (
                                      <ArrowDownRight className="h-5 w-5" />
                                    )}
                                  </div>

                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                                        {tx.description}
                                      </p>
                                      {tx.source !== "web" && (
                                        <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-600 dark:text-sky-400">
                                          <Bot className="h-2.5 w-2.5" />
                                          {tx.source === "telegram_photo"
                                            ? "Struk AI"
                                            : "Telegram"}
                                        </span>
                                      )}
                                      {tx.telegram_file_id && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setViewingReceiptTx(tx);
                                          }}
                                          className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 transition hover:bg-emerald-500/25 dark:text-emerald-300"
                                        >
                                          <Camera className="h-3 w-3" />
                                          Foto Struk
                                        </button>
                                      )}
                                      {tx.items_detail && !tx.telegram_file_id && (
                                        <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                                          <ReceiptText className="h-3 w-3" />
                                          Rincian
                                        </span>
                                      )}
                                    </div>
                                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                                      <span className="font-medium">
                                        {tx.category_name}
                                      </span>
                                      <span>•</span>
                                      <span>
                                        {isTransfer
                                          ? `${tx.wallet_name} → ${tx.to_wallet_name}`
                                          : tx.wallet_name}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                {/* Amount & Interactive Action Pills */}
                                <div className="flex shrink-0 items-center gap-2">
                                  <span
                                    className={`font-mono text-sm font-extrabold tabular-nums ${
                                      isIncome
                                        ? "text-emerald-600 dark:text-emerald-400"
                                        : isTransfer
                                        ? "text-sky-600 dark:text-sky-400"
                                        : "text-slate-900 dark:text-white"
                                    }`}
                                  >
                                    {isIncome ? "+" : isTransfer ? "⇄ " : "-"}
                                    {mask(tx.amount)}
                                  </span>

                                  {confirmingDelete ? (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={isPending}
                                        onClick={() =>
                                          handleConfirmDelete(tx.id)
                                        }
                                        className="rounded-lg bg-rose-500 px-2 py-1 text-[11px] font-bold text-white"
                                      >
                                        Hapus?
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="rounded-lg px-1.5 py-1 text-[11px] text-slate-400 hover:text-slate-700"
                                      >
                                        Batal
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="flex items-center opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
                                      <button
                                        type="button"
                                        onClick={() => openEditTransaction(tx)}
                                        title="Edit"
                                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-white/10 dark:hover:text-white"
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfirmDeleteId(tx.id)
                                        }
                                        title="Hapus"
                                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Expandable Receipt Items Detail */}
                              {tx.items_detail && (
                                <div
                                  className={`mt-2.5 ml-13.5 rounded-xl border border-slate-200/70 bg-white px-3.5 py-2.5 text-xs text-slate-600 dark:border-white/[0.07] dark:bg-black/25 dark:text-slate-300 ${
                                    isExpanded ? "block" : "hidden sm:block"
                                  }`}
                                >
                                  <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">
                                    {tx.items_detail}
                                  </pre>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </main>
      </div>

      {/* =================================================================== */}
      {/* MOBILE GLASS BOTTOM TAB BAR                                         */}
      {/* =================================================================== */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-slate-200/80 bg-white/90 px-2 py-2 backdrop-blur-xl lg:hidden dark:border-white/10 dark:bg-[#0B0F18]/90">
        {(
          [
            ["overview", "Home", LayoutGrid],
            ["transactions", "Mutasi", ListFilter],
            ["wallets", "Dompet", CreditCard],
            ["analytics", "Analitik", PieChart],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = activeNav === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveNav(id)}
              className={`flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[10px] font-bold transition ${
                active
                  ? "text-emerald-500"
                  : "text-slate-400 hover:text-slate-700 dark:hover:text-white"
              }`}
            >
              <Icon className="h-4.5 w-4.5" />
              <span>{label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => openNewTransaction("expense")}
          className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30"
        >
          <Plus className="h-5 w-5 stroke-[2.5]" />
        </button>
      </nav>

      {/* Slide-Over Drawers & Modals */}
      <TransactionModal
        open={txModalOpen}
        onClose={() => setTxModalOpen(false)}
        workspaceId={activeWorkspace.id}
        wallets={wallets}
        categories={categories}
        initialType={txModalInitialType}
        editingTx={editingTx}
        prefill={txPrefill}
        onManageCategories={() => setCategoryModalOpen(true)}
        onSuccessToast={triggerToast}
      />

      <WalletManagerModal
        open={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        workspaceId={activeWorkspace.id}
        wallets={wallets}
        onSuccessToast={triggerToast}
      />

      <CategoryManagerModal
        open={categoryModalOpen}
        onClose={() => setCategoryModalOpen(false)}
        workspaceId={activeWorkspace.id}
        workspaceType={activeWorkspace.type}
        categories={categories}
        onSuccessToast={triggerToast}
      />

      <WorkspaceModal
        open={workspaceModalOpen}
        onClose={() => setWorkspaceModalOpen(false)}
        onSuccessToast={triggerToast}
      />

      <TelegramHubModal
        open={telegramModalOpen}
        onClose={() => setTelegramModalOpen(false)}
        onSuccessToast={triggerToast}
      />

      {/* Lightbox Modal untuk Melihat Foto Struk dari Server Telegram */}
      {viewingReceiptTx && viewingReceiptTx.telegram_file_id && (
        <div
          onClick={() => setViewingReceiptTx(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-scale-in flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0F141F] text-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div>
                <p className="text-sm font-bold">{viewingReceiptTx.description}</p>
                <p className="text-xs text-slate-400">
                  {formatDateIndo(viewingReceiptTx.transaction_date)} •{" "}
                  {formatRupiah(viewingReceiptTx.amount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingReceiptTx(null)}
                className="rounded-xl bg-white/10 p-2 text-slate-300 hover:bg-white/20 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 md:grid-cols-2">
              <div className="flex items-center justify-center overflow-hidden rounded-2xl bg-black/50 p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/telegram/photo/${encodeURIComponent(
                    viewingReceiptTx.telegram_file_id
                  )}`}
                  alt={viewingReceiptTx.description}
                  className="max-h-[65vh] w-auto rounded-xl object-contain"
                />
              </div>

              <div className="flex flex-col justify-between space-y-4">
                <div>
                  <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                    Rincian Hasil Ekstraksi Gemini AI
                  </span>
                  <div className="mt-2 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 text-xs leading-relaxed text-slate-200">
                    {viewingReceiptTx.items_detail ? (
                      <pre className="whitespace-pre-wrap font-sans">
                        {viewingReceiptTx.items_detail}
                      </pre>
                    ) : (
                      <p className="text-slate-400">
                        Tidak ada rincian barang tambahan pada struk ini.
                      </p>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl bg-emerald-500/10 p-3 text-[11px] text-emerald-300">
                  💡 Foto struk ini di-stream langsung lewat{" "}
                  <code>telegram_file_id</code> tanpa memakan kuota penyimpanan
                  database Anda.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <FloatingToast message={toastMsg} />
    </div>
  );
}
