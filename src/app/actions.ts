"use server";

import { revalidatePath } from "next/cache";
import {
  CategoryGroupType,
  CategoryType,
  TransactionType,
  WalletType,
  WorkspaceType,
} from "@/types/finance";
import {
  createCategoryRecord,
  createTransactionRecord,
  createWalletRecord,
  createWorkspaceRecord,
  deleteCategoryRecord,
  deleteTransactionRecord,
  deleteWalletRecord,
  seedSampleTransactionsRecord,
  setDefaultWalletRecord,
  updateTransactionRecord,
  updateWalletRecord,
} from "@/lib/finance-service";
import {
  createSupabaseServerClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";
import {
  getOrCreatePairingCodeForOwner,
  getRuntimeSecrets,
  saveLocalRuntimeSecrets,
  unlinkTelegramAccount,
} from "@/lib/telegram/storage";
import { tgGetMe, tgSendMessage, tgSetWebhook } from "@/lib/telegram/api";
import {
  startOrRestartLocalPoller,
  stopLocalPoller,
} from "@/lib/telegram/local-poller";

export type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

export async function signInAction(
  email: string,
  password: string
): Promise<ActionResult> {
  try {
    const ownerEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();
    if (ownerEmail && email.trim().toLowerCase() !== ownerEmail) {
      return {
        ok: false,
        error: "Email ini tidak terdaftar sebagai pemilik akun aplikasi.",
      };
    }

    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return { ok: false, error: "Supabase belum dikonfigurasi di .env.local." };
    }

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      return { ok: false, error: error.message };
    }

    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal masuk ke akun.",
    };
  }
}

export async function signUpAction(
  email: string,
  password: string
): Promise<ActionResult<{ needsConfirmation: boolean }>> {
  try {
    const ownerEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();
    if (ownerEmail && email.trim().toLowerCase() !== ownerEmail) {
      return {
        ok: false,
        error:
          "Pendaftaran dibatasi hanya untuk email OWNER_EMAIL yang diatur di .env.local.",
      };
    }

    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return { ok: false, error: "Supabase belum dikonfigurasi di .env.local." };
    }

    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    });
    if (error) {
      return { ok: false, error: error.message };
    }

    revalidatePath("/");
    return {
      ok: true,
      data: { needsConfirmation: !data.session },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal mendaftarkan akun.",
    };
  }
}

export async function signOutAction(): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
  revalidatePath("/");
  return { ok: true };
}

export async function addWorkspaceAction(input: {
  name: string;
  type: WorkspaceType;
  description?: string;
  color?: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const ws = await createWorkspaceRecord(input);
    revalidatePath("/");
    return { ok: true, data: { id: ws.id } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal membuat buku baru.",
    };
  }
}

export async function addWalletAction(input: {
  workspace_id: string;
  name: string;
  type: WalletType;
  initial_balance: number;
  color?: string;
}): Promise<ActionResult> {
  try {
    await createWalletRecord(input);
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menambah dompet.",
    };
  }
}

export async function removeWalletAction(walletId: string): Promise<ActionResult> {
  try {
    await deleteWalletRecord(walletId);
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menghapus dompet.",
    };
  }
}

export async function addCategoryAction(input: {
  workspace_id: string;
  name: string;
  type: CategoryType;
  group_type?: CategoryGroupType;
  color?: string;
}): Promise<ActionResult> {
  try {
    await createCategoryRecord(input);
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menambah kategori.",
    };
  }
}

export async function removeCategoryAction(
  categoryId: string
): Promise<ActionResult> {
  try {
    await deleteCategoryRecord(categoryId);
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menghapus kategori.",
    };
  }
}

export async function addTransactionAction(input: {
  workspace_id: string;
  type: TransactionType;
  wallet_id: string;
  to_wallet_id?: string | null;
  category_id?: string | null;
  amount: number;
  description: string;
  items_detail?: string | null;
  transaction_date: string;
}): Promise<ActionResult> {
  try {
    await createTransactionRecord(input);
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menyimpan transaksi.",
    };
  }
}

export async function editTransactionAction(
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
): Promise<ActionResult> {
  try {
    await updateTransactionRecord(txId, input);
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal memperbarui transaksi.",
    };
  }
}

export async function removeTransactionAction(
  txId: string
): Promise<ActionResult> {
  try {
    await deleteTransactionRecord(txId);
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menghapus transaksi.",
    };
  }
}

export async function editWalletAction(
  walletId: string,
  input: {
    name: string;
    type: WalletType;
    initial_balance: number;
  }
): Promise<ActionResult> {
  try {
    await updateWalletRecord(walletId, input);
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal memperbarui dompet.",
    };
  }
}

export async function setDefaultWalletAction(
  workspaceId: string,
  walletId: string
): Promise<ActionResult> {
  try {
    await setDefaultWalletRecord(workspaceId, walletId);
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Gagal mengatur dompet utama.",
    };
  }
}

export async function seedSampleDataAction(
  workspaceId: string,
  selectedMonth: string
): Promise<ActionResult> {
  try {
    await seedSampleTransactionsRecord(workspaceId, selectedMonth);
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Gagal memuat data simulasi.",
    };
  }
}

export async function saveTelegramCredentialsAction(input: {
  telegramBotToken?: string;
  geminiApiKey?: string;
}): Promise<ActionResult<{ botUsername?: string; botFirstName?: string }>> {
  try {
    const cleanToken = input.telegramBotToken?.trim();
    let botUsername: string | undefined;
    let botFirstName: string | undefined;

    if (cleanToken) {
      const profile = await tgGetMe(cleanToken);
      botUsername = profile.username;
      botFirstName = profile.first_name;
      stopLocalPoller();
    }

    await saveLocalRuntimeSecrets({
      ...(cleanToken !== undefined ? { telegramBotToken: cleanToken } : {}),
      ...(input.geminiApiKey !== undefined
        ? { geminiApiKey: input.geminiApiKey.trim() }
        : {}),
    });

    const poller = await startOrRestartLocalPoller();
    revalidatePath("/");

    return {
      ok: true,
      data: {
        botUsername: botUsername || poller.botUsername,
        botFirstName: botFirstName || poller.botFirstName,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Gagal memverifikasi Token Bot Telegram.",
    };
  }
}

export async function unlinkTelegramAccountAction(): Promise<ActionResult> {
  try {
    let ownerId = "local-single-owner";
    if (isSupabaseConfigured()) {
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) ownerId = user.id;
      }
    }
    await unlinkTelegramAccount(ownerId);
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Gagal memutuskan tautan Telegram.",
    };
  }
}

export async function registerCloudWebhookAction(
  publicBaseUrl: string
): Promise<ActionResult> {
  try {
    const { telegramBotToken, webhookSecret } = await getRuntimeSecrets();
    if (!telegramBotToken) {
      return { ok: false, error: "Token Bot Telegram belum diisi." };
    }
    const cleanBase = publicBaseUrl.trim().replace(/\/+$/, "");
    if (!cleanBase.startsWith("https://")) {
      return {
        ok: false,
        error: "Webhook Telegram membutuhkan URL publik berawalan https://",
      };
    }
    stopLocalPoller();
    await tgSetWebhook(
      telegramBotToken,
      `${cleanBase}/api/telegram/webhook`,
      webhookSecret
    );
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Gagal mendaftarkan Webhook.",
    };
  }
}

export async function sendTelegramTestMessageAction(): Promise<ActionResult> {
  try {
    const { telegramBotToken } = await getRuntimeSecrets();
    if (!telegramBotToken) {
      return { ok: false, error: "Token Bot Telegram belum diisi." };
    }

    let ownerId = "local-single-owner";
    if (isSupabaseConfigured()) {
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) ownerId = user.id;
      }
    }

    const pairing = await getOrCreatePairingCodeForOwner(ownerId);
    if (!pairing.linkedTelegramUserId) {
      return {
        ok: false,
        error: "Akun Telegram Anda belum di-pair dengan kode 6 digit.",
      };
    }

    await tgSendMessage(telegramBotToken, {
      chat_id: pairing.linkedTelegramUserId,
      parse_mode: "HTML",
      text: [
        `🔔 <b>Tes Koneksi ArusKu Berhasil!</b>`,
        ``,
        `Bot sudah siap menerima foto struk belanja maupun chat transaksi seperti:`,
        `<code>kopi susu 28rb gopay</code>`,
      ].join("\n"),
    });

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Gagal mengirim pesan tes ke Telegram.",
    };
  }
}
