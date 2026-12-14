import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import {
  Category,
  TelegramDraft,
  Transaction,
  Wallet,
  Workspace,
} from "@/types/finance";
import { isSupabaseConfigured } from "@/lib/supabase/server";

const DATA_DIR = path.join(process.cwd(), ".data");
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
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(
    TELEGRAM_STATE_FILE,
    JSON.stringify(state, null, 2),
    "utf-8"
  );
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
