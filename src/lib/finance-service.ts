import fs from "fs/promises";
import os from "os";
import path from "path";
import crypto from "crypto";
import {
  Category,
  CategoryGroupType,
  CategoryType,
  Transaction,
  TransactionType,
  Wallet,
  WalletType,
  Workspace,
  WorkspaceSnapshot,
  WorkspaceType,
} from "@/types/finance";
import {
  createSupabaseServerClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";
import {
  getDefaultCategoriesForType,
  getDefaultWalletsForType,
} from "@/lib/seed-defaults";
import { getCurrentMonthISO, getTodayISO } from "@/lib/format";

interface LocalDatabase {
  workspaces: Workspace[];
  wallets: Wallet[];
  categories: Category[];
  transactions: Transaction[];
}

const LOCAL_DB_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), "arusku-data")
  : path.join(process.cwd(), ".data");
const LOCAL_DB_FILE = path.join(LOCAL_DB_DIR, "db.json");
const LOCAL_OWNER_ID = "local-single-owner";

async function readLocalDb(): Promise<LocalDatabase> {
  try {
    const raw = await fs.readFile(LOCAL_DB_FILE, "utf-8");
    return JSON.parse(raw) as LocalDatabase;
  } catch {
    const seeded = createInitialLocalDb();
    await writeLocalDb(seeded);
    return seeded;
  }
}

async function writeLocalDb(db: LocalDatabase): Promise<void> {
  await fs.mkdir(LOCAL_DB_DIR, { recursive: true });
  await fs.writeFile(LOCAL_DB_FILE, JSON.stringify(db, null, 2), "utf-8");
}

function createInitialLocalDb(): LocalDatabase {
  const now = new Date().toISOString();
  const today = getTodayISO();

  const personalWs: Workspace = {
    id: crypto.randomUUID(),
    owner_id: LOCAL_OWNER_ID,
    name: "Keuangan Pribadi",
    type: "personal",
    description: "Catatan pemasukan, pengeluaran harian, dan tabungan pribadi",
    color: "emerald",
    created_at: now,
  };

  const businessWs: Workspace = {
    id: crypto.randomUUID(),
    owner_id: LOCAL_OWNER_ID,
    name: "Pembukuan Bisnis",
    type: "business",
    description: "Arus kas & laporan laba rugi operasional bisnis",
    color: "blue",
    created_at: now,
  };

  const wallets: Wallet[] = [];
  const categories: Category[] = [];

  for (const ws of [personalWs, businessWs]) {
    for (const w of getDefaultWalletsForType(ws.type)) {
      wallets.push({
        id: crypto.randomUUID(),
        workspace_id: ws.id,
        name: w.name,
        type: w.type,
        initial_balance: w.initial_balance,
        color: w.color,
        is_default: w.is_default,
        created_at: now,
      });
    }
    for (const c of getDefaultCategoriesForType(ws.type)) {
      categories.push({
        id: crypto.randomUUID(),
        workspace_id: ws.id,
        name: c.name,
        type: c.type,
        group_type: c.group_type,
        color: c.color,
        created_at: now,
      });
    }
  }

  // Tambahkan 2 contoh transaksi awal di Buku Pribadi agar tampilan langsung informatif
  const personalBank = wallets.find(
    (w) => w.workspace_id === personalWs.id && w.type === "bank"
  )!;
  const personalEwallet = wallets.find(
    (w) => w.workspace_id === personalWs.id && w.type === "ewallet"
  )!;
  const salaryCat = categories.find(
    (c) => c.workspace_id === personalWs.id && c.type === "income"
  )!;
  const foodCat = categories.find(
    (c) => c.workspace_id === personalWs.id && c.name.includes("Makan")
  )!;

  const transactions: Transaction[] = [
    {
      id: crypto.randomUUID(),
      workspace_id: personalWs.id,
      wallet_id: personalBank.id,
      category_id: salaryCat.id,
      type: "income",
      amount: 12500000,
      description: "Gaji Bulanan (Contoh - bisa dihapus)",
      items_detail: null,
      transaction_date: today,
      source: "web",
      created_at: now,
    },
    {
      id: crypto.randomUUID(),
      workspace_id: personalWs.id,
      wallet_id: personalBank.id,
      to_wallet_id: personalEwallet.id,
      category_id: null,
      type: "transfer",
      amount: 500000,
      description: "Top up GoPay dari BCA",
      items_detail: null,
      transaction_date: today,
      source: "web",
      created_at: now,
    },
    {
      id: crypto.randomUUID(),
      workspace_id: personalWs.id,
      wallet_id: personalEwallet.id,
      category_id: foodCat.id,
      type: "expense",
      amount: 45000,
      description: "Makan siang & kopi",
      items_detail: "1x Nasi Ayam Bakar Rp30.000\n1x Es Kopi Susu Rp15.000",
      transaction_date: today,
      source: "web",
      created_at: now,
    },
  ];

  return {
    workspaces: [personalWs, businessWs],
    wallets,
    categories,
    transactions,
  };
}

function enrichAndSummarize(params: {
  mode: "supabase" | "local";
  userEmail: string;
  workspaces: Workspace[];
  activeWorkspace: Workspace;
  wallets: Wallet[];
  categories: Category[];
  allTransactions: Transaction[];
  selectedMonth: string;
}): WorkspaceSnapshot {
  const {
    mode,
    userEmail,
    workspaces,
    activeWorkspace,
    wallets,
    categories,
    allTransactions,
    selectedMonth,
  } = params;

  const balanceDelta = new Map<string, number>();
  for (const w of wallets) {
    balanceDelta.set(w.id, w.initial_balance || 0);
  }

  for (const tx of allTransactions) {
    const amt = Number(tx.amount) || 0;
    if (tx.type === "income") {
      balanceDelta.set(tx.wallet_id, (balanceDelta.get(tx.wallet_id) || 0) + amt);
    } else if (tx.type === "expense") {
      balanceDelta.set(tx.wallet_id, (balanceDelta.get(tx.wallet_id) || 0) - amt);
    } else if (tx.type === "transfer") {
      balanceDelta.set(tx.wallet_id, (balanceDelta.get(tx.wallet_id) || 0) - amt);
      if (tx.to_wallet_id) {
        balanceDelta.set(
          tx.to_wallet_id,
          (balanceDelta.get(tx.to_wallet_id) || 0) + amt
        );
      }
    }
  }

  const enrichedWallets: Wallet[] = wallets.map((w) => ({
    ...w,
    initial_balance: Number(w.initial_balance) || 0,
    current_balance: balanceDelta.get(w.id) ?? Number(w.initial_balance) ?? 0,
  }));

  const walletMap = new Map(enrichedWallets.map((w) => [w.id, w]));
  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  const sortedTransactions = [...allTransactions]
    .sort((a, b) => {
      const dateCmp = b.transaction_date.localeCompare(a.transaction_date);
      if (dateCmp !== 0) return dateCmp;
      return b.created_at.localeCompare(a.created_at);
    })
    .map((tx) => {
      const cat = tx.category_id ? categoryMap.get(tx.category_id) : undefined;
      return {
        ...tx,
        amount: Number(tx.amount) || 0,
        wallet_name: walletMap.get(tx.wallet_id)?.name || "Dompet",
        to_wallet_name: tx.to_wallet_id
          ? walletMap.get(tx.to_wallet_id)?.name || "Dompet Tujuan"
          : undefined,
        category_name:
          tx.type === "transfer"
            ? "Transfer Antar-Dompet"
            : cat?.name || "Tanpa Kategori",
        category_color: tx.type === "transfer" ? "sky" : cat?.color || "slate",
      };
    });

  const totalBalance = enrichedWallets.reduce(
    (sum, w) => sum + (w.current_balance || 0),
    0
  );

  let monthlyIncome = 0;
  let monthlyExpense = 0;

  for (const tx of sortedTransactions) {
    if (!tx.transaction_date.startsWith(selectedMonth)) continue;
    if (tx.type === "income") monthlyIncome += tx.amount;
    if (tx.type === "expense") monthlyExpense += tx.amount;
  }

  return {
    mode,
    userEmail,
    workspaces,
    activeWorkspace,
    wallets: enrichedWallets,
    categories,
    transactions: sortedTransactions,
    summary: {
      totalBalance,
      monthlyIncome,
      monthlyExpense,
      monthlyNet: monthlyIncome - monthlyExpense,
      selectedMonth,
    },
  };
}

export async function getAuthStatus(): Promise<{
  mode: "supabase" | "local";
  authenticated: boolean;
  email?: string;
  forbidden?: boolean;
}> {
  if (!isSupabaseConfigured()) {
    return {
      mode: "local",
      authenticated: true,
      email: "Pemilik Akun (Mode Lokal)",
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { mode: "local", authenticated: true };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { mode: "supabase", authenticated: false };
  }

  const ownerEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (ownerEmail && user.email?.toLowerCase() !== ownerEmail) {
    return {
      mode: "supabase",
      authenticated: false,
      email: user.email,
      forbidden: true,
    };
  }

  return {
    mode: "supabase",
    authenticated: true,
    email: user.email || "Pemilik Akun",
  };
}

async function seedWorkspaceDefaultsSupabase(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  workspaceId: string,
  workspaceType: WorkspaceType
) {
  const walletRows = getDefaultWalletsForType(workspaceType).map((w) => ({
    workspace_id: workspaceId,
    ...w,
  }));
  const categoryRows = getDefaultCategoriesForType(workspaceType).map((c) => ({
    workspace_id: workspaceId,
    ...c,
  }));

  await supabase.from("wallets").insert(walletRows);
  await supabase.from("categories").insert(categoryRows);
}

export async function getWorkspaceSnapshot(
  requestedWorkspaceId?: string,
  requestedMonth?: string
): Promise<WorkspaceSnapshot | null> {
  const selectedMonth = requestedMonth || getCurrentMonthISO();

  if (!isSupabaseConfigured()) {
    const db = await readLocalDb();
    const activeWorkspace =
      db.workspaces.find((w) => w.id === requestedWorkspaceId) ||
      db.workspaces[0];

    const wallets = db.wallets.filter(
      (w) => w.workspace_id === activeWorkspace.id
    );
    const categories = db.categories.filter(
      (c) => c.workspace_id === activeWorkspace.id
    );
    const allTransactions = db.transactions.filter(
      (t) => t.workspace_id === activeWorkspace.id
    );

    return enrichAndSummarize({
      mode: "local",
      userEmail: "Pemilik Akun (Mode Lokal)",
      workspaces: db.workspaces,
      activeWorkspace,
      wallets,
      categories,
      allTransactions,
      selectedMonth,
    });
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const ownerEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (ownerEmail && user.email?.toLowerCase() !== ownerEmail) {
    return null;
  }

  let { data: workspaces } = await supabase
    .from("workspaces")
    .select("*")
    .order("created_at", { ascending: true });

  // Auto-seed Buku Pribadi & Buku Bisnis saat user pertama kali masuk
  if (!workspaces || workspaces.length === 0) {
    const { data: createdWorkspaces, error: wsErr } = await supabase
      .from("workspaces")
      .insert([
        {
          owner_id: user.id,
          name: "Keuangan Pribadi",
          type: "personal",
          description: "Catatan pemasukan, pengeluaran harian, dan tabungan pribadi",
          color: "emerald",
        },
        {
          owner_id: user.id,
          name: "Pembukuan Bisnis",
          type: "business",
          description: "Arus kas & laporan laba rugi operasional bisnis",
          color: "blue",
        },
      ])
      .select("*");

    if (wsErr || !createdWorkspaces) {
      throw new Error(
        `Gagal menyiapkan workspace awal di Supabase. Pastikan supabase/schema.sql sudah dijalankan. Detail: ${wsErr?.message}`
      );
    }

    for (const ws of createdWorkspaces) {
      await seedWorkspaceDefaultsSupabase(
        supabase,
        ws.id,
        ws.type as WorkspaceType
      );
    }
    workspaces = createdWorkspaces;
  }

  const typedWorkspaces = workspaces as Workspace[];
  const activeWorkspace =
    typedWorkspaces.find((w) => w.id === requestedWorkspaceId) ||
    typedWorkspaces[0];

  const [walletsRes, categoriesRes, txRes] = await Promise.all([
    supabase
      .from("wallets")
      .select("*")
      .eq("workspace_id", activeWorkspace.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("categories")
      .select("*")
      .eq("workspace_id", activeWorkspace.id)
      .order("type", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("transactions")
      .select("*")
      .eq("workspace_id", activeWorkspace.id)
      .order("transaction_date", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);

  return enrichAndSummarize({
    mode: "supabase",
    userEmail: user.email || "Pemilik Akun",
    workspaces: typedWorkspaces,
    activeWorkspace,
    wallets: (walletsRes.data || []) as Wallet[],
    categories: (categoriesRes.data || []) as Category[],
    allTransactions: (txRes.data || []) as Transaction[],
    selectedMonth,
  });
}

// ============================================================================
// MUTATIONS (Create / Update / Delete) - Mendukung Supabase & Mode Lokal
// ============================================================================

export async function createWorkspaceRecord(input: {
  name: string;
  type: WorkspaceType;
  description?: string;
  color?: string;
}): Promise<Workspace> {
  const name = input.name.trim();
  if (!name) throw new Error("Nama buku/workspace wajib diisi.");

  if (!isSupabaseConfigured()) {
    const db = await readLocalDb();
    const now = new Date().toISOString();
    const ws: Workspace = {
      id: crypto.randomUUID(),
      owner_id: LOCAL_OWNER_ID,
      name,
      type: input.type,
      description: input.description?.trim() || null,
      color: input.color || (input.type === "business" ? "blue" : "emerald"),
      created_at: now,
    };
    db.workspaces.push(ws);

    for (const w of getDefaultWalletsForType(ws.type)) {
      db.wallets.push({
        id: crypto.randomUUID(),
        workspace_id: ws.id,
        ...w,
        created_at: now,
      });
    }
    for (const c of getDefaultCategoriesForType(ws.type)) {
      db.categories.push({
        id: crypto.randomUUID(),
        workspace_id: ws.id,
        ...c,
        created_at: now,
      });
    }

    await writeLocalDb(db);
    return ws;
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase client tidak tersedia.");
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Sesi login berakhir. Silakan login kembali.");

  const { data: ws, error } = await supabase
    .from("workspaces")
    .insert({
      owner_id: user.id,
      name,
      type: input.type,
      description: input.description?.trim() || null,
      color: input.color || (input.type === "business" ? "blue" : "emerald"),
    })
    .select("*")
    .single();

  if (error || !ws) throw new Error(error?.message || "Gagal membuat workspace.");

  await seedWorkspaceDefaultsSupabase(supabase, ws.id, input.type);
  return ws as Workspace;
}

export async function createWalletRecord(input: {
  workspace_id: string;
  name: string;
  type: WalletType;
  initial_balance: number;
  color?: string;
}): Promise<Wallet> {
  const name = input.name.trim();
  if (!name) throw new Error("Nama dompet/rekening wajib diisi.");
  const initialBalance = Math.round(Number(input.initial_balance) || 0);

  if (!isSupabaseConfigured()) {
    const db = await readLocalDb();
    const wallet: Wallet = {
      id: crypto.randomUUID(),
      workspace_id: input.workspace_id,
      name,
      type: input.type,
      initial_balance: initialBalance,
      color: input.color || "blue",
      is_default: false,
      created_at: new Date().toISOString(),
    };
    db.wallets.push(wallet);
    await writeLocalDb(db);
    return wallet;
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase client tidak tersedia.");
  const { data, error } = await supabase
    .from("wallets")
    .insert({
      workspace_id: input.workspace_id,
      name,
      type: input.type,
      initial_balance: initialBalance,
      color: input.color || "blue",
      is_default: false,
    })
    .select("*")
    .single();

  if (error || !data) throw new Error(error?.message || "Gagal menambah dompet.");
  return data as Wallet;
}

export async function deleteWalletRecord(walletId: string): Promise<void> {
  if (!isSupabaseConfigured()) {
    const db = await readLocalDb();
    const used = db.transactions.some(
      (t) => t.wallet_id === walletId || t.to_wallet_id === walletId
    );
    if (used) {
      throw new Error(
        "Dompet ini sudah memiliki riwayat transaksi. Hapus atau pindahkan transaksinya terlebih dahulu."
      );
    }
    db.wallets = db.wallets.filter((w) => w.id !== walletId);
    await writeLocalDb(db);
    return;
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase client tidak tersedia.");
  const { error } = await supabase.from("wallets").delete().eq("id", walletId);
  if (error) {
    throw new Error(
      "Dompet tidak bisa dihapus karena masih terhubung dengan transaksi."
    );
  }
}

export async function createCategoryRecord(input: {
  workspace_id: string;
  name: string;
  type: CategoryType;
  group_type?: CategoryGroupType;
  color?: string;
}): Promise<Category> {
  const name = input.name.trim();
  if (!name) throw new Error("Nama kategori wajib diisi.");

  const defaultGroup: CategoryGroupType =
    input.group_type ||
    (input.type === "income" ? "revenue" : "operational");

  if (!isSupabaseConfigured()) {
    const db = await readLocalDb();
    const cat: Category = {
      id: crypto.randomUUID(),
      workspace_id: input.workspace_id,
      name,
      type: input.type,
      group_type: defaultGroup,
      color: input.color || (input.type === "income" ? "emerald" : "amber"),
      created_at: new Date().toISOString(),
    };
    db.categories.push(cat);
    await writeLocalDb(db);
    return cat;
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase client tidak tersedia.");
  const { data, error } = await supabase
    .from("categories")
    .insert({
      workspace_id: input.workspace_id,
      name,
      type: input.type,
      group_type: defaultGroup,
      color: input.color || (input.type === "income" ? "emerald" : "amber"),
    })
    .select("*")
    .single();

  if (error || !data)
    throw new Error(error?.message || "Gagal menambah kategori.");
  return data as Category;
}

export async function deleteCategoryRecord(categoryId: string): Promise<void> {
  if (!isSupabaseConfigured()) {
    const db = await readLocalDb();
    db.transactions = db.transactions.map((t) =>
      t.category_id === categoryId ? { ...t, category_id: null } : t
    );
    db.categories = db.categories.filter((c) => c.id !== categoryId);
    await writeLocalDb(db);
    return;
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase client tidak tersedia.");
  const { error } = await supabase
    .from("categories")
    .delete()
    .eq("id", categoryId);
  if (error) throw new Error(error.message);
}

export async function createTransactionRecord(input: {
  workspace_id: string;
  type: TransactionType;
  wallet_id: string;
  to_wallet_id?: string | null;
  category_id?: string | null;
  amount: number;
  description: string;
  items_detail?: string | null;
  transaction_date: string;
}): Promise<Transaction> {
  const amount = Math.round(Number(input.amount) || 0);
  if (amount <= 0) throw new Error("Nominal transaksi harus lebih dari Rp0.");
  if (!input.wallet_id) throw new Error("Pilih dompet/rekening terlebih dahulu.");

  if (input.type === "transfer") {
    if (!input.to_wallet_id) {
      throw new Error("Pilih dompet tujuan transfer.");
    }
    if (input.to_wallet_id === input.wallet_id) {
      throw new Error("Dompet asal dan dompet tujuan tidak boleh sama.");
    }
  }

  const description =
    input.description.trim() ||
    (input.type === "transfer" ? "Transfer antar-dompet" : "Transaksi");

  if (!isSupabaseConfigured()) {
    const db = await readLocalDb();
    const tx: Transaction = {
      id: crypto.randomUUID(),
      workspace_id: input.workspace_id,
      wallet_id: input.wallet_id,
      to_wallet_id: input.type === "transfer" ? input.to_wallet_id : null,
      category_id:
        input.type === "transfer" ? null : input.category_id || null,
      type: input.type,
      amount,
      description,
      items_detail: input.items_detail?.trim() || null,
      transaction_date: input.transaction_date || getTodayISO(),
      source: "web",
      created_at: new Date().toISOString(),
    };
    db.transactions.push(tx);
    await writeLocalDb(db);
    return tx;
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase client tidak tersedia.");
  const { data, error } = await supabase
    .from("transactions")
    .insert({
      workspace_id: input.workspace_id,
      wallet_id: input.wallet_id,
      to_wallet_id: input.type === "transfer" ? input.to_wallet_id : null,
      category_id:
        input.type === "transfer" ? null : input.category_id || null,
      type: input.type,
      amount,
      description,
      items_detail: input.items_detail?.trim() || null,
      transaction_date: input.transaction_date || getTodayISO(),
      source: "web",
    })
    .select("*")
    .single();

  if (error || !data)
    throw new Error(error?.message || "Gagal menyimpan transaksi.");
  return data as Transaction;
}

export async function updateTransactionRecord(
  txId: string,
  input: {
    type: TransactionType;
    wallet_id: string;
    to_wallet_id?: string | null;
    category_id?: string | null;
    amount: number;
    description: string;
    items_detail?: string | null;
    transaction_date: string;
  }
): Promise<void> {
  const amount = Math.round(Number(input.amount) || 0);
  if (amount <= 0) throw new Error("Nominal transaksi harus lebih dari Rp0.");
  if (input.type === "transfer") {
    if (!input.to_wallet_id || input.to_wallet_id === input.wallet_id) {
      throw new Error("Dompet asal dan tujuan transfer harus berbeda.");
    }
  }

  const payload = {
    type: input.type,
    wallet_id: input.wallet_id,
    to_wallet_id: input.type === "transfer" ? input.to_wallet_id : null,
    category_id: input.type === "transfer" ? null : input.category_id || null,
    amount,
    description: input.description.trim() || "Transaksi",
    items_detail: input.items_detail?.trim() || null,
    transaction_date: input.transaction_date || getTodayISO(),
  };

  if (!isSupabaseConfigured()) {
    const db = await readLocalDb();
    db.transactions = db.transactions.map((t) =>
      t.id === txId ? { ...t, ...payload } : t
    );
    await writeLocalDb(db);
    return;
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase client tidak tersedia.");
  const { error } = await supabase
    .from("transactions")
    .update(payload)
    .eq("id", txId);
  if (error) throw new Error(error.message);
}

export async function deleteTransactionRecord(txId: string): Promise<void> {
  if (!isSupabaseConfigured()) {
    const db = await readLocalDb();
    db.transactions = db.transactions.filter((t) => t.id !== txId);
    await writeLocalDb(db);
    return;
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase client tidak tersedia.");
  const { error } = await supabase
    .from("transactions")
    .delete()
    .eq("id", txId);
  if (error) throw new Error(error.message);
}

export async function updateWalletRecord(
  walletId: string,
  input: {
    name: string;
    type: WalletType;
    initial_balance: number;
  }
): Promise<void> {
  const name = input.name.trim();
  if (!name) throw new Error("Nama dompet wajib diisi.");
  const initial_balance = Math.round(Number(input.initial_balance) || 0);

  if (!isSupabaseConfigured()) {
    const db = await readLocalDb();
    db.wallets = db.wallets.map((w) =>
      w.id === walletId ? { ...w, name, type: input.type, initial_balance } : w
    );
    await writeLocalDb(db);
    return;
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase client tidak tersedia.");
  const { error } = await supabase
    .from("wallets")
    .update({ name, type: input.type, initial_balance })
    .eq("id", walletId);
  if (error) throw new Error(error.message);
}

export async function setDefaultWalletRecord(
  workspaceId: string,
  walletId: string
): Promise<void> {
  if (!isSupabaseConfigured()) {
    const db = await readLocalDb();
    db.wallets = db.wallets.map((w) =>
      w.workspace_id === workspaceId
        ? { ...w, is_default: w.id === walletId }
        : w
    );
    await writeLocalDb(db);
    return;
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new Error("Supabase client tidak tersedia.");
  await supabase
    .from("wallets")
    .update({ is_default: false })
    .eq("workspace_id", workspaceId);
  const { error } = await supabase
    .from("wallets")
    .update({ is_default: true })
    .eq("id", walletId)
    .eq("workspace_id", workspaceId);
  if (error) throw new Error(error.message);
}

export async function seedSampleTransactionsRecord(
  workspaceId: string,
  selectedMonth: string
): Promise<void> {
  const snapshot = await getWorkspaceSnapshot(workspaceId, selectedMonth);
  if (!snapshot) throw new Error("Workspace tidak ditemukan.");

  const { activeWorkspace, wallets, categories } = snapshot;
  if (wallets.length === 0) throw new Error("Tambahkan minimal 1 dompet terlebih dahulu.");

  const bank = wallets.find((w) => w.type === "bank") || wallets[0];
  const cash = wallets.find((w) => w.type === "cash") || wallets[0];
  const ewallet = wallets.find((w) => w.type === "ewallet") || wallets[0];

  const incCats = categories.filter((c) => c.type === "income");
  const expCats = categories.filter((c) => c.type === "expense");

  const ym = selectedMonth || getCurrentMonthISO();
  const pickExp = (keyword: string) =>
    expCats.find((c) => c.name.toLowerCase().includes(keyword))?.id ||
    expCats[0]?.id ||
    null;

  const isBiz = activeWorkspace.type === "business";

  const samples: Array<{
    type: TransactionType;
    wallet_id: string;
    to_wallet_id?: string | null;
    category_id?: string | null;
    amount: number;
    description: string;
    items_detail?: string | null;
    transaction_date: string;
  }> = isBiz
    ? [
        {
          type: "income",
          wallet_id: bank.id,
          category_id: incCats[0]?.id || null,
          amount: 18500000,
          description: "Pembayaran Termin Klien PT Maju Jaya",
          items_detail: "Invoice #INV-2026-014 • Jasa Konsultasi & Implementasi",
          transaction_date: `${ym}-03`,
        },
        {
          type: "expense",
          wallet_id: bank.id,
          category_id: pickExp("listrik"),
          amount: 1450000,
          description: "Internet Dedicated & Listrik Kantor",
          items_detail: "Biznet Fiber Rp950.000\nToken Listrik PLN Rp500.000",
          transaction_date: `${ym}-05`,
        },
        {
          type: "expense",
          wallet_id: bank.id,
          category_id: pickExp("iklan"),
          amount: 2200000,
          description: "Meta Ads & Google Ads Campaign",
          transaction_date: `${ym}-08`,
        },
        {
          type: "income",
          wallet_id: ewallet.id,
          category_id: incCats[0]?.id || null,
          amount: 6750000,
          description: "Pelunasan Proyek Retainer Bulanan",
          transaction_date: `${ym}-11`,
        },
        {
          type: "expense",
          wallet_id: cash.id,
          category_id: pickExp("transport"),
          amount: 385000,
          description: "Meeting Klien & Jamuan Kopi",
          items_detail: "2x Americano, 2x Croissant, Parkir & Tol",
          transaction_date: `${ym}-13`,
        },
      ]
    : [
        {
          type: "income",
          wallet_id: bank.id,
          category_id: incCats[0]?.id || null,
          amount: 15000000,
          description: "Gaji Bulanan",
          transaction_date: `${ym}-01`,
        },
        {
          type: "transfer",
          wallet_id: bank.id,
          to_wallet_id: ewallet.id !== bank.id ? ewallet.id : null,
          amount: 1500000,
          description: "Top up saldo GoPay bulanan",
          transaction_date: `${ym}-02`,
        },
        {
          type: "expense",
          wallet_id: bank.id,
          category_id: pickExp("tagihan"),
          amount: 780000,
          description: "Tagihan WiFi Rumah & Listrik PLN",
          items_detail: "IndiHome Rp430.000\nToken PLN Rp350.000",
          transaction_date: `${ym}-04`,
        },
        {
          type: "expense",
          wallet_id: bank.id,
          category_id: pickExp("belanja"),
          amount: 1125000,
          description: "Belanja Bulanan Superindo",
          items_detail:
            "Beras 5kg Rp74.500\nMinyak Goreng 2L Rp36.000\nDaging & Ayam Rp285.000\nSayur, Buah & Susu Rp729.500",
          transaction_date: `${ym}-07`,
        },
        {
          type: "expense",
          wallet_id: ewallet.id,
          category_id: pickExp("makan"),
          amount: 165000,
          description: "Makan Siang & Kopi Kenangan",
          transaction_date: `${ym}-10`,
        },
        {
          type: "expense",
          wallet_id: cash.id,
          category_id: pickExp("transport"),
          amount: 320000,
          description: "Isi BBM Pertamax Full Tank",
          transaction_date: `${ym}-12`,
        },
        {
          type: "income",
          wallet_id: bank.id,
          category_id: incCats[1]?.id || incCats[0]?.id || null,
          amount: 2500000,
          description: "Bonus Freelance Akhir Pekan",
          transaction_date: `${ym}-14`,
        },
      ];

  for (const s of samples) {
    if (s.type === "transfer" && !s.to_wallet_id) continue;
    await createTransactionRecord({
      workspace_id: workspaceId,
      ...s,
    });
  }
}
