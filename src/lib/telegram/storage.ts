import fs from "fs/promises";
import os from "os";
import path from "path";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import {
  Category,
  CategoryType,
  TelegramDraft,
  Transaction,
  Wallet,
  WalletType,
  Workspace,
} from "@/types/finance";
import { isSupabaseConfigured } from "@/lib/supabase/server";
import { getCurrentMonthISO } from "@/lib/format";

const DATA_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), "arusku-data")
  : path.join(process.cwd(), ".data");
const LOCAL_DB_FILE = path.join(DATA_DIR, "db.json");
const TELEGRAM_STATE_FILE = path.join(DATA_DIR, "telegram-state.json");
const TELEGRAM_SECRETS_FILE = path.join(DATA_DIR, "telegram-secrets.json");

interface LocalSecrets {
  telegramBotToken?: string;
  geminiApiKey?: string;
  webhookSecret?: string;
}

interface LocalTelegramState {
  pairingCode: string;
  linkedTelegramUserId?: number | null;
  linkedTelegramUsername?: string | null;
  botUsername?: string | null;
  botFirstName?: string | null;
  lastUpdateId?: number;
  lastUpdateAt?: string | null;
  drafts: TelegramDraft[];
}

interface LocalDbShape {
  workspaces: Workspace[];
  wallets: Wallet[];
  categories: Category[];
  transactions: Transaction[];
}

export interface OwnerContextData {
  ownerId: string;
  workspaces: Workspace[];
  wallets: Wallet[];
  categories: Category[];
}

function generatePairingCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export async function getRuntimeSecrets(): Promise<{
  telegramBotToken: string;
  geminiApiKey: string;
  webhookSecret: string;
}> {
  let local: LocalSecrets = {};
  try {
    const raw = await fs.readFile(TELEGRAM_SECRETS_FILE, "utf-8");
    local = JSON.parse(raw) as LocalSecrets;
  } catch {
    // ignore if file does not exist
  }

  return {
    telegramBotToken: (
      process.env.TELEGRAM_BOT_TOKEN ||
      local.telegramBotToken ||
      ""
    ).trim(),
    geminiApiKey: (
      process.env.GEMINI_API_KEY ||
      local.geminiApiKey ||
      ""
    ).trim(),
    webhookSecret: (
      process.env.TELEGRAM_WEBHOOK_SECRET ||
      local.webhookSecret ||
      "arusku-tg-secret"
    ).trim(),
  };
}

export async function saveLocalRuntimeSecrets(input: {
  telegramBotToken?: string;
  geminiApiKey?: string;
}): Promise<void> {
  let current: LocalSecrets = {};
  try {
    const raw = await fs.readFile(TELEGRAM_SECRETS_FILE, "utf-8");
    current = JSON.parse(raw) as LocalSecrets;
  } catch {
    // ignore
  }

  const updated: LocalSecrets = {
    ...current,
    ...(input.telegramBotToken !== undefined
      ? { telegramBotToken: input.telegramBotToken.trim() }
      : {}),
    ...(input.geminiApiKey !== undefined
      ? { geminiApiKey: input.geminiApiKey.trim() }
      : {}),
  };

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(
    TELEGRAM_SECRETS_FILE,
    JSON.stringify(updated, null, 2),
    "utf-8"
  );
}

export async function readLocalTelegramState(): Promise<LocalTelegramState> {
  try {
    const raw = await fs.readFile(TELEGRAM_STATE_FILE, "utf-8");
    const parsed = JSON.parse(raw) as LocalTelegramState;
    if (!parsed.pairingCode) parsed.pairingCode = generatePairingCode();
    if (!Array.isArray(parsed.drafts)) parsed.drafts = [];
    return parsed;
  } catch {
    const initial: LocalTelegramState = {
      pairingCode: generatePairingCode(),
      linkedTelegramUserId: null,
      linkedTelegramUsername: null,
      botUsername: null,
      botFirstName: null,
      lastUpdateId: 0,
      lastUpdateAt: null,
      drafts: [],
    };
    await writeLocalTelegramState(initial);
    return initial;
  }
}

export async function writeLocalTelegramState(
  state: LocalTelegramState
): Promise<void> {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(
      TELEGRAM_STATE_FILE,
      JSON.stringify(state, null, 2),
      "utf-8"
    );
  } catch {
    // ignore read-only serverless environment
  }
}

function getSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// ============================================================================
// PAIRING & OWNER LOOKUP
// ============================================================================

export async function getOrCreatePairingCodeForOwner(
  ownerId?: string
): Promise<{
  pairingCode: string;
  linkedTelegramUserId: number | null;
  linkedTelegramUsername: string | null;
}> {
  if (!isSupabaseConfigured() || !ownerId || ownerId === "local-single-owner") {
    const state = await readLocalTelegramState();
    return {
      pairingCode: state.pairingCode,
      linkedTelegramUserId: state.linkedTelegramUserId ?? null,
      linkedTelegramUsername: state.linkedTelegramUsername ?? null,
    };
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    const state = await readLocalTelegramState();
    return {
      pairingCode: state.pairingCode,
      linkedTelegramUserId: state.linkedTelegramUserId ?? null,
      linkedTelegramUsername: state.linkedTelegramUsername ?? null,
    };
  }

  const { data: profile } = await admin
    .from("profiles")
    .select("telegram_user_id, telegram_username, telegram_pairing_code")
    .eq("id", ownerId)
    .single();

  let code = profile?.telegram_pairing_code;
  if (!code) {
    code = generatePairingCode();
    await admin
      .from("profiles")
      .upsert({ id: ownerId, telegram_pairing_code: code });
  }

  return {
    pairingCode: code,
    linkedTelegramUserId: profile?.telegram_user_id ?? null,
    linkedTelegramUsername: profile?.telegram_username ?? null,
  };
}

export async function unlinkTelegramAccount(ownerId?: string): Promise<void> {
  if (!isSupabaseConfigured() || !ownerId || ownerId === "local-single-owner") {
    const state = await readLocalTelegramState();
    state.linkedTelegramUserId = null;
    state.linkedTelegramUsername = null;
    state.pairingCode = generatePairingCode();
    await writeLocalTelegramState(state);
    return;
  }

  const admin = getSupabaseAdminClient();
  if (!admin) return;
  await admin
    .from("profiles")
    .update({
      telegram_user_id: null,
      telegram_username: null,
      telegram_pairing_code: generatePairingCode(),
    })
    .eq("id", ownerId);
}

export async function tryPairTelegramUser(params: {
  code: string;
  telegramUserId: number;
  telegramUsername?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const cleanCode = params.code.trim();

  if (!isSupabaseConfigured()) {
    const state = await readLocalTelegramState();
    if (state.pairingCode !== cleanCode) {
      return { ok: false, error: "Kode pairing tidak cocok atau sudah kedaluwarsa." };
    }
    state.linkedTelegramUserId = params.telegramUserId;
    state.linkedTelegramUsername = params.telegramUsername || null;
    await writeLocalTelegramState(state);
    return { ok: true };
  }

  const admin = getSupabaseAdminClient();
  if (!admin) return { ok: false, error: "Database admin belum siap." };

  const { data: profile } = await admin
    .from("profiles")
    .select("id")
    .eq("telegram_pairing_code", cleanCode)
    .single();

  if (!profile) {
    return { ok: false, error: "Kode pairing tidak ditemukan." };
  }

  const { error } = await admin
    .from("profiles")
    .update({
      telegram_user_id: params.telegramUserId,
      telegram_username: params.telegramUsername || null,
    })
    .eq("id", profile.id);

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function getOwnerContextByTelegramUser(
  telegramUserId: number
): Promise<OwnerContextData | null> {
  if (!isSupabaseConfigured()) {
    const state = await readLocalTelegramState();
    if (state.linkedTelegramUserId !== telegramUserId) {
      return null;
    }
    const raw = await fs.readFile(LOCAL_DB_FILE, "utf-8");
    const db = JSON.parse(raw) as LocalDbShape;
    return {
      ownerId: "local-single-owner",
      workspaces: db.workspaces,
      wallets: db.wallets,
      categories: db.categories,
    };
  }

  const admin = getSupabaseAdminClient();
  if (!admin) return null;

  const { data: profile } = await admin
    .from("profiles")
    .select("id")
    .eq("telegram_user_id", telegramUserId)
    .single();

  if (!profile) return null;

  const { data: workspaces } = await admin
    .from("workspaces")
    .select("*")
    .eq("owner_id", profile.id)
    .order("created_at", { ascending: true });

  const wsList = (workspaces || []) as Workspace[];
  const wsIds = wsList.map((w) => w.id);
  if (wsIds.length === 0) return null;

  const [walletsRes, catsRes] = await Promise.all([
    admin.from("wallets").select("*").in("workspace_id", wsIds),
    admin.from("categories").select("*").in("workspace_id", wsIds),
  ]);

  return {
    ownerId: profile.id,
    workspaces: wsList,
    wallets: (walletsRes.data || []) as Wallet[],
    categories: (catsRes.data || []) as Category[],
  };
}

// ============================================================================
// DRAFT TRANSACTIONS (Before user clicks Confirm in Telegram)
// ============================================================================

export async function saveTelegramDraft(
  draft: Omit<TelegramDraft, "id" | "created_at">
): Promise<TelegramDraft> {
  const id = crypto.randomBytes(4).toString("hex"); // 8 chars
  const created_at = new Date().toISOString();
  const record: TelegramDraft = { id, created_at, ...draft };

  if (!isSupabaseConfigured()) {
    const state = await readLocalTelegramState();
    // Keep last 40 drafts cleanly
    state.drafts = [record, ...state.drafts.slice(0, 39)];
    await writeLocalTelegramState(state);
    return record;
  }

  const admin = getSupabaseAdminClient();
  if (!admin) throw new Error("Supabase admin client tidak tersedia.");
  const { error } = await admin.from("telegram_drafts").insert(record);
  if (error) throw new Error(error.message);
  return record;
}

export async function getTelegramDraft(
  draftId: string
): Promise<TelegramDraft | null> {
  if (!isSupabaseConfigured()) {
    const state = await readLocalTelegramState();
    return state.drafts.find((d) => d.id === draftId) || null;
  }

  const admin = getSupabaseAdminClient();
  if (!admin) return null;
  const { data } = await admin
    .from("telegram_drafts")
    .select("*")
    .eq("id", draftId)
    .single();
  return (data as TelegramDraft) || null;
}

export async function updateTelegramDraft(
  draftId: string,
  patch: Partial<TelegramDraft>
): Promise<TelegramDraft | null> {
  if (!isSupabaseConfigured()) {
    const state = await readLocalTelegramState();
    let updated: TelegramDraft | null = null;
    state.drafts = state.drafts.map((d) => {
      if (d.id === draftId) {
        updated = { ...d, ...patch };
        return updated;
      }
      return d;
    });
    await writeLocalTelegramState(state);
    return updated;
  }

  const admin = getSupabaseAdminClient();
  if (!admin) return null;
  const { data } = await admin
    .from("telegram_drafts")
    .update(patch)
    .eq("id", draftId)
    .select("*")
    .single();
  return (data as TelegramDraft) || null;
}

export async function deleteTelegramDraft(draftId: string): Promise<void> {
  if (!isSupabaseConfigured()) {
    const state = await readLocalTelegramState();
    state.drafts = state.drafts.filter((d) => d.id !== draftId);
    await writeLocalTelegramState(state);
    return;
  }

  const admin = getSupabaseAdminClient();
  if (!admin) return;
  await admin.from("telegram_drafts").delete().eq("id", draftId);
}

export async function commitTelegramDraftToTransaction(
  draft: TelegramDraft
): Promise<{ transaction: Transaction; newWalletBalance: number }> {
  if (!isSupabaseConfigured()) {
    const raw = await fs.readFile(LOCAL_DB_FILE, "utf-8");
    const db = JSON.parse(raw) as LocalDbShape;

    const tx: Transaction = {
      id: crypto.randomUUID(),
      workspace_id: draft.workspace_id,
      wallet_id: draft.wallet_id,
      to_wallet_id: draft.type === "transfer" ? draft.to_wallet_id || null : null,
      category_id: draft.type === "transfer" ? null : draft.category_id || null,
      type: draft.type,
      amount: Number(draft.amount),
      description: draft.description,
      items_detail: draft.items_detail || null,
      transaction_date: draft.transaction_date,
      source: draft.source,
      telegram_file_id: draft.telegram_file_id || null,
      image_hash: draft.image_hash || null,
      created_at: new Date().toISOString(),
    };

    db.transactions.push(tx);
    await fs.writeFile(LOCAL_DB_FILE, JSON.stringify(db, null, 2), "utf-8");
    await deleteTelegramDraft(draft.id);

    // Compute live wallet balance
    const wallet = db.wallets.find((w) => w.id === draft.wallet_id);
    let bal = Number(wallet?.initial_balance || 0);
    for (const t of db.transactions) {
      if (t.workspace_id !== draft.workspace_id) continue;
      if (t.type === "income" && t.wallet_id === draft.wallet_id) bal += t.amount;
      if (t.type === "expense" && t.wallet_id === draft.wallet_id) bal -= t.amount;
      if (t.type === "transfer") {
        if (t.wallet_id === draft.wallet_id) bal -= t.amount;
        if (t.to_wallet_id === draft.wallet_id) bal += t.amount;
      }
    }

    return { transaction: tx, newWalletBalance: bal };
  }

  const admin = getSupabaseAdminClient();
  if (!admin) throw new Error("Supabase admin client tidak tersedia.");

  const { data: inserted, error } = await admin
    .from("transactions")
    .insert({
      workspace_id: draft.workspace_id,
      wallet_id: draft.wallet_id,
      to_wallet_id: draft.type === "transfer" ? draft.to_wallet_id || null : null,
      category_id: draft.type === "transfer" ? null : draft.category_id || null,
      type: draft.type,
      amount: Number(draft.amount),
      description: draft.description,
      items_detail: draft.items_detail || null,
      transaction_date: draft.transaction_date,
      source: draft.source,
      telegram_file_id: draft.telegram_file_id || null,
      image_hash: draft.image_hash || null,
    })
    .select("*")
    .single();

  if (error || !inserted) {
    throw new Error(error?.message || "Gagal menyimpan transaksi ke Supabase.");
  }

  await deleteTelegramDraft(draft.id);

  // Compute live wallet balance
  const [{ data: wallet }, { data: allTx }] = await Promise.all([
    admin
      .from("wallets")
      .select("initial_balance")
      .eq("id", draft.wallet_id)
      .single(),
    admin
      .from("transactions")
      .select("type, amount, wallet_id, to_wallet_id")
      .eq("workspace_id", draft.workspace_id),
  ]);

  let bal = Number(wallet?.initial_balance || 0);
  for (const t of allTx || []) {
    const amt = Number(t.amount) || 0;
    if (t.type === "income" && t.wallet_id === draft.wallet_id) bal += amt;
    if (t.type === "expense" && t.wallet_id === draft.wallet_id) bal -= amt;
    if (t.type === "transfer") {
      if (t.wallet_id === draft.wallet_id) bal -= amt;
      if (t.to_wallet_id === draft.wallet_id) bal += amt;
    }
  }

  return { transaction: inserted as Transaction, newWalletBalance: bal };
}

// ============================================================================
// ANTI-DOUBLE UPLOAD VALIDATION HELPERS
// ============================================================================

export async function findDuplicateTransactionByImage(
  workspaceIds: string[],
  imageHash: string,
  telegramFileId?: string | null
): Promise<Transaction | null> {
  if (!isSupabaseConfigured()) {
    try {
      const raw = await fs.readFile(LOCAL_DB_FILE, "utf-8");
      const db = JSON.parse(raw) as LocalDbShape;
      return (
        db.transactions.find(
          (t) =>
            workspaceIds.includes(t.workspace_id) &&
            ((t.image_hash && t.image_hash === imageHash) ||
              (telegramFileId && t.telegram_file_id === telegramFileId))
        ) || null
      );
    } catch {
      return null;
    }
  }

  const admin = getSupabaseAdminClient();
  if (!admin || workspaceIds.length === 0) return null;
  const { data } = await admin
    .from("transactions")
    .select("*")
    .in("workspace_id", workspaceIds)
    .eq("image_hash", imageHash)
    .limit(1);

  return (data?.[0] as Transaction) || null;
}

export async function findSimilarTransactionsByContent(
  workspaceIds: string[],
  amount: number,
  transactionDate: string
): Promise<Transaction[]> {
  if (!isSupabaseConfigured()) {
    try {
      const raw = await fs.readFile(LOCAL_DB_FILE, "utf-8");
      const db = JSON.parse(raw) as LocalDbShape;
      return db.transactions.filter(
        (t) =>
          workspaceIds.includes(t.workspace_id) &&
          Number(t.amount) === Number(amount) &&
          t.transaction_date === transactionDate
      );
    } catch {
      return [];
    }
  }

  const admin = getSupabaseAdminClient();
  if (!admin || workspaceIds.length === 0) return [];
  const { data } = await admin
    .from("transactions")
    .select("*")
    .in("workspace_id", workspaceIds)
    .eq("amount", amount)
    .eq("transaction_date", transactionDate)
    .limit(3);

  return (data as Transaction[]) || [];
}

// ============================================================================
// SERVER-TO-SERVER BOT HELPERS (Works both Locally & on Vercel Webhook!)
// ============================================================================

export async function botCreateCategory(input: {
  workspace_id: string;
  name: string;
  type: CategoryType;
}): Promise<Category> {
  if (!isSupabaseConfigured()) {
    const raw = await fs.readFile(LOCAL_DB_FILE, "utf-8");
    const db = JSON.parse(raw) as LocalDbShape;
    const cat: Category = {
      id: crypto.randomUUID(),
      workspace_id: input.workspace_id,
      name: input.name.trim(),
      type: input.type,
      group_type: input.type === "income" ? "revenue" : "operational",
      color: input.type === "income" ? "emerald" : "amber",
      created_at: new Date().toISOString(),
    };
    db.categories.push(cat);
    await fs.writeFile(LOCAL_DB_FILE, JSON.stringify(db, null, 2), "utf-8");
    return cat;
  }

  const admin = getSupabaseAdminClient();
  if (!admin) throw new Error("Supabase admin client tidak tersedia.");
  const { data, error } = await admin
    .from("categories")
    .insert({
      workspace_id: input.workspace_id,
      name: input.name.trim(),
      type: input.type,
      group_type: input.type === "income" ? "revenue" : "operational",
      color: input.type === "income" ? "emerald" : "amber",
    })
    .select("*")
    .single();
  if (error || !data) throw new Error(error?.message || "Gagal menambah kategori.");
  return data as Category;
}

export async function botDeleteCategory(categoryId: string): Promise<void> {
  if (!isSupabaseConfigured()) {
    const raw = await fs.readFile(LOCAL_DB_FILE, "utf-8");
    const db = JSON.parse(raw) as LocalDbShape;
    db.transactions = db.transactions.map((t) =>
      t.category_id === categoryId ? { ...t, category_id: null } : t
    );
    db.categories = db.categories.filter((c) => c.id !== categoryId);
    await fs.writeFile(LOCAL_DB_FILE, JSON.stringify(db, null, 2), "utf-8");
    return;
  }

  const admin = getSupabaseAdminClient();
  if (!admin) throw new Error("Supabase admin client tidak tersedia.");
  const { error } = await admin.from("categories").delete().eq("id", categoryId);
  if (error) throw new Error(error.message);
}

export async function botCreateWallet(input: {
  workspace_id: string;
  name: string;
  type: WalletType;
  initial_balance: number;
}): Promise<Wallet> {
  if (!isSupabaseConfigured()) {
    const raw = await fs.readFile(LOCAL_DB_FILE, "utf-8");
    const db = JSON.parse(raw) as LocalDbShape;
    const wallet: Wallet = {
      id: crypto.randomUUID(),
      workspace_id: input.workspace_id,
      name: input.name.trim(),
      type: input.type,
      initial_balance: Math.round(Number(input.initial_balance) || 0),
      color: "blue",
      is_default: false,
      created_at: new Date().toISOString(),
    };
    db.wallets.push(wallet);
    await fs.writeFile(LOCAL_DB_FILE, JSON.stringify(db, null, 2), "utf-8");
    return wallet;
  }

  const admin = getSupabaseAdminClient();
  if (!admin) throw new Error("Supabase admin client tidak tersedia.");
  const { data, error } = await admin
    .from("wallets")
    .insert({
      workspace_id: input.workspace_id,
      name: input.name.trim(),
      type: input.type,
      initial_balance: Math.round(Number(input.initial_balance) || 0),
      color: "blue",
      is_default: false,
    })
    .select("*")
    .single();
  if (error || !data) throw new Error(error?.message || "Gagal menambah dompet.");
  return data as Wallet;
}

export async function botUpdateWalletBalance(
  walletId: string,
  newInitialBalance: number
): Promise<void> {
  const initial_balance = Math.round(Number(newInitialBalance) || 0);
  if (!isSupabaseConfigured()) {
    const raw = await fs.readFile(LOCAL_DB_FILE, "utf-8");
    const db = JSON.parse(raw) as LocalDbShape;
    db.wallets = db.wallets.map((w) =>
      w.id === walletId ? { ...w, initial_balance } : w
    );
    await fs.writeFile(LOCAL_DB_FILE, JSON.stringify(db, null, 2), "utf-8");
    return;
  }

  const admin = getSupabaseAdminClient();
  if (!admin) throw new Error("Supabase admin client tidak tersedia.");
  const { error } = await admin
    .from("wallets")
    .update({ initial_balance })
    .eq("id", walletId);
  if (error) throw new Error(error.message);
}

export async function botGetWorkspaceSummary(workspaceId: string): Promise<{
  selectedMonth: string;
  totalBalance: number;
  monthlyIncome: number;
  monthlyExpense: number;
  wallets: Array<{ name: string; current_balance: number }>;
}> {
  const selectedMonth = getCurrentMonthISO();
  let wallets: Wallet[] = [];
  let transactions: Transaction[] = [];

  if (!isSupabaseConfigured()) {
    const raw = await fs.readFile(LOCAL_DB_FILE, "utf-8");
    const db = JSON.parse(raw) as LocalDbShape;
    wallets = db.wallets.filter((w) => w.workspace_id === workspaceId);
    transactions = db.transactions.filter((t) => t.workspace_id === workspaceId);
  } else {
    const admin = getSupabaseAdminClient();
    if (admin) {
      const [wRes, tRes] = await Promise.all([
        admin
          .from("wallets")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: true }),
        admin
          .from("transactions")
          .select("*")
          .eq("workspace_id", workspaceId),
      ]);
      wallets = (wRes.data || []) as Wallet[];
      transactions = (tRes.data || []) as Transaction[];
    }
  }

  const balMap = new Map<string, number>();
  for (const w of wallets) balMap.set(w.id, Number(w.initial_balance) || 0);

  let monthlyIncome = 0;
  let monthlyExpense = 0;

  for (const tx of transactions) {
    const amt = Number(tx.amount) || 0;
    if (tx.type === "income") {
      balMap.set(tx.wallet_id, (balMap.get(tx.wallet_id) || 0) + amt);
      if (tx.transaction_date.startsWith(selectedMonth)) monthlyIncome += amt;
    } else if (tx.type === "expense") {
      balMap.set(tx.wallet_id, (balMap.get(tx.wallet_id) || 0) - amt);
      if (tx.transaction_date.startsWith(selectedMonth)) monthlyExpense += amt;
    } else if (tx.type === "transfer") {
      balMap.set(tx.wallet_id, (balMap.get(tx.wallet_id) || 0) - amt);
      if (tx.to_wallet_id) {
        balMap.set(tx.to_wallet_id, (balMap.get(tx.to_wallet_id) || 0) + amt);
      }
    }
  }

  const walletSummaries = wallets.map((w) => ({
    name: w.name,
    current_balance: balMap.get(w.id) || 0,
  }));
  const totalBalance = walletSummaries.reduce(
    (acc, w) => acc + w.current_balance,
    0
  );

  return {
    selectedMonth,
    totalBalance,
    monthlyIncome,
    monthlyExpense,
    wallets: walletSummaries,
  };
}
