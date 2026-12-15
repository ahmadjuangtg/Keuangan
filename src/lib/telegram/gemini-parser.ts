import {
  Category,
  TransactionType,
  Wallet,
  WalletType,
} from "@/types/finance";
import { OwnerContextData } from "@/lib/telegram/storage";

export interface ParsedAiTransaction {
  workspace_id: string;
  wallet_id: string;
  to_wallet_id?: string | null;
  category_id?: string | null;
  type: TransactionType;
  amount: number;
  description: string;
  items_detail?: string | null;
  transaction_date: string;
  usedAi: boolean;
}

export type TelegramAiIntent =
  | {
      intent: "transaction";
      transaction: ParsedAiTransaction;
    }
  | {
      intent: "add_category";
      workspace_id: string;
      category_name: string;
      category_type: "expense" | "income";
    }
  | {
      intent: "delete_category";
      workspace_id: string;
      category_id: string;
      category_name: string;
    }
  | {
      intent: "list_categories";
      workspace_id?: string | null;
    }
  | {
      intent: "add_wallet";
      workspace_id: string;
      wallet_name: string;
      wallet_type: WalletType;
      initial_balance: number;
    }
  | {
      intent: "update_wallet_balance";
      workspace_id: string;
      wallet_id: string;
      new_initial_balance: number;
    }
  | {
      intent: "check_summary";
      workspace_id?: string | null;
    }
  | {
      intent: "ask_clarification";
      reply_text: string;
    };

function getJakartaTodayISO(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

function buildContextSummary(ctx: OwnerContextData): string {
  return ctx.workspaces
    .map((ws) => {
      const wsWallets = ctx.wallets
        .filter((w) => w.workspace_id === ws.id)
        .map(
          (w) =>
            `    - id="${w.id}" name="${w.name}" type="${w.type}" default=${w.is_default}`
        )
        .join("\n");
      const wsCats = ctx.categories
        .filter((c) => c.workspace_id === ws.id)
        .map((c) => `    - id="${c.id}" name="${c.name}" type="${c.type}"`)
        .join("\n");

      return `WORKSPACE id="${ws.id}" name="${ws.name}" type="${ws.type}":\n  Wallets:\n${wsWallets}\n  Categories:\n${wsCats}`;
    })
    .join("\n\n");
}

function sanitizeAiResult(
  raw: Record<string, unknown>,
  ctx: OwnerContextData,
  todayISO: string
): ParsedAiTransaction {
  const ws =
    ctx.workspaces.find((w) => w.id === raw.workspace_id) || ctx.workspaces[0];

  const wsWallets = ctx.wallets.filter((w) => w.workspace_id === ws.id);
  const defaultWallet = wsWallets.find((w) => w.is_default) || wsWallets[0];
  const wallet =
    wsWallets.find((w) => w.id === raw.wallet_id) || defaultWallet;

  let type: TransactionType =
    raw.type === "income" || raw.type === "transfer" ? raw.type : "expense";

  let toWallet: Wallet | undefined;
  if (type === "transfer") {
    toWallet =
      wsWallets.find(
        (w) => w.id === raw.to_wallet_id && w.id !== wallet?.id
      ) || wsWallets.find((w) => w.id !== wallet?.id);
    if (!toWallet) {
      type = "expense";
    }
  }

  const wsCats = ctx.categories.filter(
    (c) =>
      c.workspace_id === ws.id &&
      c.type === (type === "income" ? "income" : "expense")
  );
  const cat: Category | undefined =
    type === "transfer"
      ? undefined
      : wsCats.find((c) => c.id === raw.category_id) || wsCats[0];

  const amount = Math.max(Math.round(Number(raw.amount) || 0), 0);
  const description =
    String(raw.description || "").trim() ||
    (type === "income"
      ? "Pemasukan via Telegram"
      : type === "transfer"
      ? "Transfer Dompet"
      : "Pengeluaran via Telegram");

  const itemsDetail =
    typeof raw.items_detail === "string" && raw.items_detail.trim()
      ? raw.items_detail.trim()
      : null;

  const dateCandidate = String(raw.transaction_date || "").trim();
  const transaction_date = /^\d{4}-\d{2}-\d{2}$/.test(dateCandidate)
    ? dateCandidate
    : todayISO;

  return {
    workspace_id: ws.id,
    wallet_id: wallet.id,
    to_wallet_id: type === "transfer" ? toWallet?.id || null : null,
    category_id: type === "transfer" ? null : cat?.id || null,
    type,
    amount,
    description,
    items_detail: itemsDetail,
    transaction_date,
    usedAi: true,
  };
}

function parseIndoNominal(text: string): { amount: number; cleaned: string } {
  const regex =
    /(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)\b|(?:rp\.?\s*)?(\d{1,3}(?:\.\d{3})+|\d{4,})\b/i;
  const match = text.match(regex);
  let amount = 0;
  let cleaned = text.replace(/^[+-]\s*/, "");

  if (match) {
    if (match[1] && match[2]) {
      const base = parseFloat(match[1].replace(",", "."));
      const unit = match[2].toLowerCase();
      amount =
        unit === "jt" || unit === "juta"
          ? Math.round(base * 1_000_000)
          : Math.round(base * 1_000);
    } else if (match[3]) {
      amount = parseInt(match[3].replace(/\./g, ""), 10);
    }
    cleaned = cleaned.replace(match[0], " ").replace(/\s+/g, " ").trim();
  }
  return { amount, cleaned };
}

/**
 * Deteksi cepat perintah manajemen (tambah kategori, lihat kategori, tambah dompet, cek ringkasan)
 * agar tetap instan & akurat bahkan untuk kalimat percakapan sehari-hari.
 */
export function detectLocalManagementIntent(
  rawText: string,
  ctx: OwnerContextData
): TelegramAiIntent | null {
  const trimmed = rawText.trim();
  const lower = trimmed.toLowerCase();

  const findTargetWorkspace = (txt: string) => {
    for (const ws of ctx.workspaces) {
      if (txt.toLowerCase().includes(ws.name.toLowerCase())) return ws;
    }
    if (/\b(bisnis|usaha|kantor)\b/i.test(txt)) {
      return (
        ctx.workspaces.find((w) => w.type === "business") || ctx.workspaces[0]
      );
    }
    return (
      ctx.workspaces.find((w) => w.type === "personal") || ctx.workspaces[0]
    );
  };

  // 1. User hanya mengetik "+ Kategori" atau "/kategori" tanpa nama
  if (/^([+/]?\s*kategori|tambah(in)?\s+kategori)$/i.test(trimmed)) {
    return {
      intent: "ask_clarification",
      reply_text:
        'Mau tambah kategori apa? Ketik langsung dengan kalimat bebas, contoh:\n• "Tambahin kategori Tabungan di Keuangan Pribadi"\n• "Tambah kategori pemasukan Dividen di Pribadi"\n• "Tambah kategori Sewa Server di Pembukuan Bisnis"',
    };
  }

  // 2. Lihat daftar kategori
  if (
    /^\/listkategori\b/i.test(trimmed) ||
    /\b(lihat|cek|daftar|list)\s+kategori\b/i.test(lower)
  ) {
    const hasSpecificWs = ctx.workspaces.find((w) =>
      lower.includes(w.name.toLowerCase())
    );
    return {
      intent: "list_categories",
      workspace_id: hasSpecificWs?.id || null,
    };
  }

  // 3. Cek ringkasan / laporan / pengeluaran bulan ini
  if (
    /^\/ringkasan\b/i.test(trimmed) ||
    /\b(cek|lihat)\s+(ringkasan|saldo|laporan)\b/i.test(lower) ||
    /\b(berapa\s+(total\s+)?(pengeluaran|pemasukan|saldo))\b/i.test(lower)
  ) {
    return {
      intent: "check_summary",
      workspace_id: null,
    };
  }

  // 4. Perintah eksplisit "/kategori ..." atau "+ kategori ..." atau kalimat natural "tambahin ... kategori X"
  const slashCat = trimmed.match(/^(?:\/kategori|\+\s*kategori)\s+(.+)$/i);
  const naturalCat = trimmed.match(
    /\b(?:tambah(?:in|kan)?|buat(?:in|kan)?|bikin)\b.*?\bkategori\s+(.+)$/i
  );

  const rawCatCapture = slashCat?.[1] || naturalCat?.[1];
  if (rawCatCapture) {
    const ws = findTargetWorkspace(trimmed);
    const isIncome = /\b(pemasukan|pendapatan|income|masuk)\b/i.test(trimmed);

    // Bersihkan embel-embel seperti "(kategori Keuangan Pribadi)", "di keuangan pribadi", "dong", "ya"
    let cleanName = rawCatCapture
      .replace(/\(.*?\)/g, " ")
      .replace(/\bdi\s+(buku\s+)?keuangan\s+pribadi\b/gi, " ")
      .replace(/\bdi\s+(buku\s+)?pembukuan\s+bisnis\b/gi, " ")
      .replace(/\bdi\s+(buku\s+)?(pribadi|bisnis|usaha)\b/gi, " ")
      .replace(/\buntuk\s+(keuangan\s+pribadi|pembukuan\s+bisnis|pribadi|bisnis)\b/gi, " ")
      .replace(/\b(pemasukan|pengeluaran|masuk|keluar)\b/gi, " ")
      .replace(/\b(dong|ya|yaa|deh|aja|saja|tolong)\b$/gi, " ")
      .replace(/^["':\-\s]+|["'\s]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();

    for (const w of ctx.workspaces) {
      const escaped = w.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      cleanName = cleanName
        .replace(new RegExp(`\\b${escaped}\\b`, "gi"), " ")
        .replace(/\s+/g, " ")
        .trim();
    }

    if (!cleanName) {
      return {
        intent: "ask_clarification",
        reply_text:
          'Sebutkan nama kategorinya, contoh: "Tambahin kategori Tabungan di Keuangan Pribadi"',
      };
    }

    // Kapitalisasi huruf awal tiap kata
    const formattedName = cleanName
      .split(" ")
      .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
      .join(" ");

    return {
      intent: "add_category",
      workspace_id: ws.id,
      category_name: formattedName,
      category_type: isIncome ? "income" : "expense",
    };
  }

  return null;
}

export function parseTextLocallyFallback(
  text: string,
  ctx: OwnerContextData
): ParsedAiTransaction {
  const todayISO = getJakartaTodayISO();
  const lower = text.toLowerCase();

  const isBizHint = /\b(bisnis|usaha|kantor|klien|proyek|operasional)\b/i.test(
    lower
  );
  const ws =
    (isBizHint
      ? ctx.workspaces.find((w) => w.type === "business")
      : ctx.workspaces.find((w) => w.type === "personal")) || ctx.workspaces[0];

  const wsWallets = ctx.wallets.filter((w) => w.workspace_id === ws.id);
  const defaultWallet = wsWallets.find((w) => w.is_default) || wsWallets[0];

  let type: TransactionType = "expense";
  if (
    text.trim().startsWith("+") ||
    /\b(gaji|bonus|terima|masuk|pendapatan|cair|pelunasan|termin)\b/i.test(
      lower
    )
  ) {
    type = "income";
  } else if (/\b(transfer|top\s*up|topup|tarik tunai|pindah)\b/i.test(lower)) {
    type = "transfer";
  }

  const { amount, cleaned } = parseIndoNominal(text);

  let wallet = defaultWallet;
  for (const w of wsWallets) {
    const tokens = w.name
      .toLowerCase()
      .replace(/[()\/]/g, " ")
      .split(/\s+/)
      .filter(
        (t) =>
          t.length >= 3 &&
          t !== "rekening" &&
          t !== "dompet" &&
          t !== "utama"
      );
    if (w.type === "cash") tokens.push("tunai", "cash", "kas");
    if (w.type === "ewallet") tokens.push("gopay", "ovo", "dana", "qris");
    if (w.type === "bank") tokens.push("bca", "mandiri", "bri", "bni");

    if (tokens.some((tok) => lower.includes(tok))) {
      wallet = w;
      break;
    }
  }

  const toWallet =
    type === "transfer"
      ? wsWallets.find((w) => w.id !== wallet.id)
      : undefined;

  const wsCats = ctx.categories.filter(
    (c) =>
      c.workspace_id === ws.id &&
      c.type === (type === "income" ? "income" : "expense")
  );
  let cat = wsCats[0];
  for (const c of wsCats) {
    const firstWord = c.name.toLowerCase().split(/[\s,&]+/)[0];
    if (firstWord && lower.includes(firstWord)) {
      cat = c;
      break;
    }
  }

  return {
    workspace_id: ws.id,
    wallet_id: wallet.id,
    to_wallet_id: type === "transfer" ? toWallet?.id || null : null,
    category_id: type === "transfer" ? null : cat?.id || null,
    type,
    amount,
    description: cleaned || "Transaksi via Telegram",
    items_detail: null,
    transaction_date: todayISO,
    usedAi: false,
  };
}

async function callGeminiJson(
  geminiApiKey: string,
  systemInstruction: string,
  parts: Array<Record<string, unknown>>
): Promise<Record<string, unknown>> {
  // Prioritaskan model Flash-Lite generasi 3.x (rata-rata 1.4 - 2.1 detik & bebas antrean 503),
  // dengan fallback ke gemini-3.8-flash jika diperlukan.
  const modelsToTry = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3.8-flash",
  ];
  let lastError = "";

  for (const model of modelsToTry) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      geminiApiKey
    )}`;

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: "user", parts }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
        signal: AbortSignal.timeout(9500),
      });

      if (!res.ok) {
        const errText = await res.text();
        lastError = `${model} HTTP ${res.status}: ${errText.slice(0, 140)}`;
        continue;
      }

      const data = (await res.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ text?: string; thought?: boolean }>;
          };
        }>;
      };

      const candidateParts = data.candidates?.[0]?.content?.parts || [];
      const nonThoughtParts = candidateParts.filter(
        (p) => !p.thought && typeof p.text === "string" && p.text.trim()
      );
      const jsonText =
        nonThoughtParts[nonThoughtParts.length - 1]?.text?.trim() ||
        candidateParts[candidateParts.length - 1]?.text?.trim() ||
        "";

      if (!jsonText) {
        lastError = `${model}: Respons kosong`;
        continue;
      }

      const cleanedJson = jsonText
        .replace(/^```json\s*/i, "")
        .replace(/```$/i, "")
        .trim();
      const parsed = JSON.parse(cleanedJson) as unknown;
      const obj = Array.isArray(parsed) ? parsed[0] : parsed;
      if (obj && typeof obj === "object") {
        return obj as Record<string, unknown>;
      }
      lastError = `${model}: Format JSON tidak sesuai`;
    } catch (err) {
      lastError = `${model}: ${
        err instanceof Error ? err.message : "Timeout"
      }`;
      continue;
    }
  }

  throw new Error(lastError || "Gagal memanggil Gemini API.");
}

/**
 * Ekstraksi FOTO STRUK / BUKTI TRANSFER menggunakan Gemini Vision
 */
export async function parseReceiptPhotoWithGemini(params: {
  geminiApiKey: string;
  ctx: OwnerContextData;
  caption?: string;
  imageBase64: string;
  imageMimeType?: string;
}): Promise<ParsedAiTransaction> {
  const { geminiApiKey, ctx, caption, imageBase64, imageMimeType } = params;
  const todayISO = getJakartaTodayISO();

  if (!geminiApiKey) {
    throw new Error(
      "GEMINI_API_KEY belum diisi. Masukkan Gemini API Key gratis di menu Telegram AI pada Web App agar bot bisa membaca foto struk."
    );
  }

  const systemInstruction = `Kamu adalah asisten akuntansi & pembaca struk (OCR) berbahasa Indonesia.
Hari ini tanggal: ${todayISO}. Mata uang: Rupiah (IDR) bilangan bulat tanpa sen/desimal.

Data akun pengguna:
${buildContextSummary(ctx)}

ATURAN PENTING:
1. Perhatikan format sen/desimal pada struk & m-banking Indonesia (seperti "IDR 8,000.00" atau angka "00" kecil/superscript di belakang "8,000 00" seperti OCTO/BCA/Mandiri): dua angka "00" di akhir itu adalah SEN, jadi nominal Rupiah-nya adalah 8000 (BUKAN 800000!).
2. Jika foto berupa STRUK BELANJA banyak barang:
   - "amount" = TOTAL AKHIR yang dibayar (bilangan bulat Rupiah).
   - "items_detail" = daftar rincian item & harga, satu baris per barang (contoh: "• 2x Kopi Susu Rp36.000\\n• 1x Roti Rp15.000").
   - "description" = gabungkan catatan/caption user (jika ada) dengan nama merchant/toko singkat (contoh: "Beli Kopi - Jago Coffee").
3. Jika foto berupa BUKTI TRANSFER / QRIS / KARTU:
   - "amount" = nominal transaksi dalam bilangan bulat Rupiah.
   - "description" = gabungkan catatan user (jika ada) & nama penerima/merchant (contoh: "Beli Kopi - Jago Coffee").
4. Pilih "workspace_id", "wallet_id", dan "category_id" PERSIS dari daftar ID milik pengguna di atas.
5. Kembalikan JSON:
{
  "workspace_id": "string",
  "wallet_id": "string",
  "to_wallet_id": "string atau null",
  "category_id": "string atau null",
  "type": "expense" | "income" | "transfer",
  "amount": number,
  "description": "string",
  "items_detail": "string atau null",
  "transaction_date": "YYYY-MM-DD"
}`;

  const raw = await callGeminiJson(geminiApiKey, systemInstruction, [
    {
      inlineData: {
        mimeType: imageMimeType || "image/jpeg",
        data: imageBase64,
      },
    },
    {
      text: caption
        ? `Baca foto struk/bukti ini dengan catatan user: "${caption}".`
        : "Baca foto struk/bukti transaksi ini ke JSON.",
    },
  ]);

  return sanitizeAiResult(raw, ctx, todayISO);
}

/**
 * Router pintar untuk CHAT TEKS: memahami baik pencatatan transaksi MAUPUN perintah asisten
 * seperti "Tambahin di keuangan pribadi itu kategori tabungan dong", "tambah dompet SeaBank",
 * "ubah saldo awal BCA jadi 5jt", "lihat daftar kategori", atau "cek ringkasan".
 */
export async function parseChatIntentWithAI(params: {
  geminiApiKey: string;
  ctx: OwnerContextData;
  text: string;
}): Promise<TelegramAiIntent> {
  const { geminiApiKey, ctx, text } = params;
  const todayISO = getJakartaTodayISO();

  // 1. Cek pola perintah manajemen lokal terlebih dahulu (instan & deterministik)
  const localIntent = detectLocalManagementIntent(text, ctx);
  if (localIntent) {
    return localIntent;
  }

  // 2. Jika tidak ada Gemini API Key, gunakan parser transaksi lokal
  if (!geminiApiKey) {
    return {
      intent: "transaction",
      transaction: parseTextLocallyFallback(text, ctx),
    };
  }

  const systemInstruction = `Kamu adalah asisten keuangan pribadi & bisnis pintar bernama ArusKu di Telegram.
Hari ini tanggal: ${todayISO}.

Daftar Workspace (Buku), Wallet (Dompet), dan Category milik pengguna:
${buildContextSummary(ctx)}

TUGASMU: Klasifikasikan pesan chat pengguna ke salah satu "intent" berikut dan kembalikan JSON murni!

PILIHAN INTENT:
1. "transaction" -> Jika pengguna ingin mencatat pengeluaran, pemasukan, atau transfer uang (ada kegiatan beli/bayar/terima/transfer + nominal uang seperti 25rb, 1.5jt, 50000).
2. "add_category" -> Jika pengguna meminta menambah/membuat kategori baru (contoh: "tambahin di keuangan pribadi kategori tabungan dong", "bikin kategori pemasukan dividen"). Bersihkan nama kategori dari kata tambahan (contoh: hanya "Tabungan").
3. "delete_category" -> Jika pengguna meminta menghapus kategori yang sudah ada (cocokkan "category_id" dari daftar di atas).
4. "list_categories" -> Jika pengguna menanyakan daftar kategori apa saja yang ada.
5. "add_wallet" -> Jika pengguna meminta menambah rekening/dompet baru (contoh: "tambah dompet SeaBank saldo awal 2jt"). "wallet_type" pilih: "bank" | "cash" | "ewallet" | "credit_card".
6. "update_wallet_balance" -> Jika pengguna ingin mengatur/mengubah saldo awal dompet yang sudah ada (contoh: "atur saldo awal Rekening Utama jadi 5jt").
7. "check_summary" -> Jika pengguna menanyakan sisa saldo, total pengeluaran/pemasukan, atau ringkasan keuangan.
8. "ask_clarification" -> Jika pengguna mengobrol, bertanya cara pakai, atau perintahnya belum lengkap (misal mau catat transaksi tapi lupa menulis nominal uangnya, atau hanya mengetik "+ Kategori"). Isi "reply_text" dengan jawaban ramah & singkat dalam Bahasa Indonesia.

FORMAT JSON WAJIB:
{
  "intent": "transaction" | "add_category" | "delete_category" | "list_categories" | "add_wallet" | "update_wallet_balance" | "check_summary" | "ask_clarification",
  "workspace_id": "UUID workspace yang relevan dari daftar di atas",
  "wallet_id": "UUID wallet (untuk transaction / update_wallet_balance)",
  "to_wallet_id": "UUID wallet tujuan atau null",
  "category_id": "UUID category (untuk transaction / delete_category) atau null",
  "type": "expense" | "income" | "transfer",
  "amount": 0,
  "description": "string",
  "transaction_date": "${todayISO}",
  "category_name": "Nama Kategori Bersih (untuk add_category)",
  "category_type": "expense" | "income",
  "wallet_name": "Nama Dompet Baru (untuk add_wallet)",
  "wallet_type": "bank" | "cash" | "ewallet" | "credit_card",
  "initial_balance": 0,
  "reply_text": "Jawaban ramah jika intent = ask_clarification"
}`;

  try {
    const raw = await callGeminiJson(geminiApiKey, systemInstruction, [
      { text: `Pesan pengguna: "${text}"` },
    ]);

    const intent = String(raw.intent || "transaction");
    const ws =
      ctx.workspaces.find((w) => w.id === raw.workspace_id) ||
      ctx.workspaces[0];

    if (intent === "add_category") {
      const name = String(raw.category_name || "").trim();
      if (!name) {
        return {
          intent: "ask_clarification",
          reply_text:
            'Sebutkan nama kategori yang ingin ditambahkan, contoh: "Tambah kategori Tabungan di Keuangan Pribadi".',
        };
      }
      return {
        intent: "add_category",
        workspace_id: ws.id,
        category_name: name,
        category_type: raw.category_type === "income" ? "income" : "expense",
      };
    }

    if (intent === "delete_category") {
      const cat = ctx.categories.find(
        (c) =>
          c.id === raw.category_id ||
          (c.workspace_id === ws.id &&
            c.name.toLowerCase() ===
              String(raw.category_name || "").trim().toLowerCase())
      );
      if (cat) {
        return {
          intent: "delete_category",
          workspace_id: cat.workspace_id,
          category_id: cat.id,
          category_name: cat.name,
        };
      }
    }

    if (intent === "list_categories") {
      return {
        intent: "list_categories",
        workspace_id: raw.workspace_id ? ws.id : null,
      };
    }

    if (intent === "add_wallet") {
      const wName = String(raw.wallet_name || "").trim();
      if (wName) {
        const wType = (["bank", "cash", "ewallet", "credit_card"] as const).includes(
          raw.wallet_type as WalletType
        )
          ? (raw.wallet_type as WalletType)
          : "bank";
        return {
          intent: "add_wallet",
          workspace_id: ws.id,
          wallet_name: wName,
          wallet_type: wType,
          initial_balance: Math.max(
            Math.round(Number(raw.initial_balance || raw.amount || 0)),
            0
          ),
        };
      }
    }

    if (intent === "update_wallet_balance") {
      const targetWallet =
        ctx.wallets.find((w) => w.id === raw.wallet_id) ||
        ctx.wallets.find((w) => w.workspace_id === ws.id);
      if (targetWallet) {
        return {
          intent: "update_wallet_balance",
          workspace_id: targetWallet.workspace_id,
          wallet_id: targetWallet.id,
          new_initial_balance: Math.round(
            Number(raw.initial_balance ?? raw.amount ?? 0)
          ),
        };
      }
    }

    if (intent === "check_summary") {
      return {
        intent: "check_summary",
        workspace_id: null,
      };
    }

    if (intent === "ask_clarification") {
      return {
        intent: "ask_clarification",
        reply_text:
          String(raw.reply_text || "").trim() ||
          'Silakan kirim foto struk belanja, catat transaksi seperti "beli kopi 25rb gopay", atau perintah seperti "tambah kategori Tabungan di Keuangan Pribadi".',
      };
    }

    return {
      intent: "transaction",
      transaction: sanitizeAiResult(raw, ctx, todayISO),
    };
  } catch {
    return {
      intent: "transaction",
      transaction: parseTextLocallyFallback(text, ctx),
    };
  }
}
