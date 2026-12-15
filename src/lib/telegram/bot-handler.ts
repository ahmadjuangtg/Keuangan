import crypto from "crypto";
import { TelegramDraft } from "@/types/finance";
import { formatDateIndo, formatMonthIndo, formatRupiah } from "@/lib/format";
import {
  TelegramCallbackQuery,
  TelegramInlineButton,
  TelegramMessage,
  TelegramReplyMarkup,
  TelegramUpdate,
  tgAnswerCallbackQuery,
  tgDownloadPhotoAsBase64,
  tgEditMessageText,
  tgSendMessage,
} from "@/lib/telegram/api";
import {
  OwnerContextData,
  botCreateCategory,
  botCreateWallet,
  botDeleteCategory,
  botGetWorkspaceSummary,
  botUpdateWalletBalance,
  commitTelegramDraftToTransaction,
  deleteTelegramDraft,
  findDuplicateTransactionByImage,
  findSimilarTransactionsByContent,
  getOwnerContextByTelegramUser,
  getRuntimeSecrets,
  getTelegramDraft,
  saveTelegramDraft,
  tryPairTelegramUser,
  updateTelegramDraft,
} from "@/lib/telegram/storage";
import {
  parseChatIntentWithAI,
  parseReceiptPhotoWithGemini,
} from "@/lib/telegram/gemini-parser";

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function renderDraftPreviewHtml(
  draft: TelegramDraft,
  ctx: OwnerContextData,
  usedAi = true
): string {
  const ws = ctx.workspaces.find((w) => w.id === draft.workspace_id);
  const wallet = ctx.wallets.find((w) => w.id === draft.wallet_id);
  const toWallet = draft.to_wallet_id
    ? ctx.wallets.find((w) => w.id === draft.to_wallet_id)
    : undefined;
  const cat = draft.category_id
    ? ctx.categories.find((c) => c.id === draft.category_id)
    : undefined;

  const typeLabel =
    draft.type === "income"
      ? "📈 Pemasukan"
      : draft.type === "transfer"
      ? "⇄ Transfer Antar-Dompet"
      : "📉 Pengeluaran";

  const sourceLabel =
    draft.source === "telegram_photo"
      ? "📸 Foto Struk (Gemini Vision)"
      : usedAi
      ? "💬 Chat AI"
      : "💬 Smart Parser";

  const lines = [
    `<b>🧾 Konfirmasi Pencatatan</b> <i>(${sourceLabel})</i>`,
    `━━━━━━━━━━━━━━━━━━`,
  ];

  if (draft.duplicate_warning) {
    lines.push(
      `⚠️ <b>PERINGATAN KEMUNGKINAN DOUBLE UPLOAD!</b>`,
      `<i>Sudah ada transaksi serupa di tanggal &amp; nominal yang sama:</i>`,
      `<code>${escapeHtml(draft.duplicate_warning)}</code>`,
      `━━━━━━━━━━━━━━━━━━`
    );
  }

  lines.push(
    `📂 <b>Buku:</b> ${escapeHtml(ws?.name || "-")}`,
    `📌 <b>Jenis:</b> ${typeLabel}`,
    `💰 <b>Nominal:</b> <code>${formatRupiah(draft.amount)}</code>`
  );

  if (draft.type === "transfer") {
    lines.push(
      `💳 <b>Alur:</b> ${escapeHtml(wallet?.name || "-")} → ${escapeHtml(
        toWallet?.name || "-"
      )}`
    );
  } else {
    lines.push(`💳 <b>Dompet:</b> ${escapeHtml(wallet?.name || "-")}`);
    lines.push(
      `🏷️ <b>Kategori:</b> ${escapeHtml(cat?.name || "Tanpa Kategori")}`
    );
  }

  lines.push(`📅 <b>Tanggal:</b> ${formatDateIndo(draft.transaction_date)}`);
  lines.push(`📝 <b>Ket:</b> ${escapeHtml(draft.description)}`);

  if (draft.items_detail) {
    const truncatedItems =
      draft.items_detail.length > 500
        ? `${draft.items_detail.slice(0, 500)}...`
        : draft.items_detail;
    lines.push(
      `\n📋 <b>Rincian Struk:</b>\n<pre>${escapeHtml(truncatedItems)}</pre>`
    );
  }

  lines.push(`\n<i>Klik tombol di bawah untuk koreksi atau simpan:</i>`);
  return lines.join("\n");
}

function buildMainDraftKeyboard(
  draft: TelegramDraft,
  ctx: OwnerContextData
): TelegramReplyMarkup {
  const ws = ctx.workspaces.find((w) => w.id === draft.workspace_id);
  const wallet = ctx.wallets.find((w) => w.id === draft.wallet_id);
  const cat = draft.category_id
    ? ctx.categories.find((c) => c.id === draft.category_id)
    : undefined;

  const rows: TelegramInlineButton[][] = draft.duplicate_warning
    ? [
        [{ text: "❌ Batalkan (Hindari Double)", callback_data: `no:${draft.id}` }],
        [{ text: "⚠️ Tetap Simpan (Bukan Double)", callback_data: `ok:${draft.id}` }],
      ]
    : [
        [
          { text: "✅ Simpan", callback_data: `ok:${draft.id}` },
          { text: "❌ Batal", callback_data: `no:${draft.id}` },
        ],
      ];

  if (ctx.workspaces.length > 1) {
    rows.push([
      {
        text: `🔄 Buku: ${ws?.name || "Pribadi"}`,
        callback_data: `ws:${draft.id}`,
      },
    ]);
  }

  const editRow: TelegramInlineButton[] = [
    {
      text: `💳 ${wallet?.name?.slice(0, 16) || "Dompet"}`,
      callback_data: `wl:${draft.id}`,
    },
  ];

  if (draft.type !== "transfer") {
    editRow.push({
      text: `🏷️ ${cat?.name?.slice(0, 16) || "Kategori"}`,
      callback_data: `ct:${draft.id}`,
    });
  }

  rows.push(editRow);

  rows.push([
    {
      text:
        draft.type === "expense"
          ? "↕️ Ubah ke Pemasukan"
          : "↕️ Ubah ke Pengeluaran",
      callback_data: `tp:${draft.id}`,
    },
  ]);

  return { inline_keyboard: rows };
}

async function renderSummaryHtml(ctx: OwnerContextData): Promise<string> {
  const sections: string[] = [`<b>💳 Ringkasan Saldo &amp; Arus Kas ArusKu</b>`];
  for (const ws of ctx.workspaces) {
    const snap = await botGetWorkspaceSummary(ws.id);
    sections.push(
      `\n${ws.type === "business" ? "💼" : "👤"} <b>${escapeHtml(
        ws.name
      )}</b> — Total Saldo: <code>${formatRupiah(snap.totalBalance)}</code>`
    );
    sections.push(
      `  📈 Masuk (${formatMonthIndo(
        snap.selectedMonth
      )}): <code>+${formatRupiah(snap.monthlyIncome)}</code>`
    );
    sections.push(
      `  📉 Keluar (${formatMonthIndo(
        snap.selectedMonth
      )}): <code>-${formatRupiah(snap.monthlyExpense)}</code>`
    );
    for (const w of snap.wallets) {
      sections.push(
        `  • ${escapeHtml(w.name)}: <code>${formatRupiah(
          w.current_balance
        )}</code>`
      );
    }
  }
  return sections.join("\n");
}

function renderCategoriesListHtml(
  ctx: OwnerContextData,
  filterWorkspaceId?: string | null
): string {
  const targets = filterWorkspaceId
    ? ctx.workspaces.filter((w) => w.id === filterWorkspaceId)
    : ctx.workspaces;

  const lines: string[] = [`<b>🏷️ Daftar Kategori Saat Ini</b>`];
  for (const ws of targets) {
    const wsCats = ctx.categories.filter((c) => c.workspace_id === ws.id);
    const exp = wsCats.filter((c) => c.type === "expense").map((c) => c.name);
    const inc = wsCats.filter((c) => c.type === "income").map((c) => c.name);
    lines.push(
      `\n${ws.type === "business" ? "💼" : "👤"} <b>${escapeHtml(ws.name)}</b>`
    );
    lines.push(
      `  📉 <b>Pengeluaran:</b> ${
        exp.length ? escapeHtml(exp.join(", ")) : "-"
      }`
    );
    lines.push(
      `  📈 <b>Pemasukan:</b> ${inc.length ? escapeHtml(inc.join(", ")) : "-"}`
    );
  }
  lines.push(
    `\n💡 <i>Untuk menambah, cukup chat bebas seperti:</i>\n<code>Tambahin kategori Tabungan di Keuangan Pribadi</code>`
  );
  return lines.join("\n");
}

async function handleTextOrPhotoMessage(
  token: string,
  geminiApiKey: string,
  msg: TelegramMessage
): Promise<void> {
  const chatId = msg.chat.id;
  const fromId = msg.from?.id;
  if (!fromId) return;

  const rawText = (msg.text || msg.caption || "").trim();

  // 1. Pairing commands
  if (rawText.startsWith("/start") || rawText.startsWith("/pair")) {
    const parts = rawText.split(/\s+/);
    const codeArg = parts[1]?.trim();

    if (codeArg && /^\d{6}$/.test(codeArg)) {
      const pairRes = await tryPairTelegramUser({
        code: codeArg,
        telegramUserId: fromId,
        telegramUsername: msg.from?.username || msg.from?.first_name,
      });

      if (pairRes.ok) {
        await tgSendMessage(token, {
          chat_id: chatId,
          parse_mode: "HTML",
          text: [
            `🎉 <b>Berhasil Terhubung ke Aplikasi ArusKu!</b>`,
            ``,
            `Sekarang Anda bisa mengobrol bebas dengan AI maupun kirim foto struk:`,
            `• 📸 <b>Foto struk belanja / bukti transfer QRIS</b>`,
            `• 💬 <b>Catat cepat:</b> <code>kopi susu 28rb gopay</code>`,
            `• 🏷️ <b>Kelola kategori:</b> <code>tambahin kategori Tabungan di Keuangan Pribadi</code>`,
            `• 💳 <b>Kelola dompet:</b> <code>tambah dompet SeaBank saldo 2jt</code>`,
            `• 📊 <b>Cek ringkasan &amp; saldo:</b> ketik /saldo`,
          ].join("\n"),
        });
        return;
      } else {
        await tgSendMessage(token, {
          chat_id: chatId,
          parse_mode: "HTML",
          text: `⚠️ <b>Gagal Menghubungkan:</b> ${escapeHtml(
            pairRes.error || "Kode tidak cocok."
          )}\n\nBuka menu <b>Telegram AI</b> di Web App untuk melihat kode 6 digit terbaru.`,
        });
        return;
      }
    }
  }

  // 2. Verify owner is paired
  const ctx = await getOwnerContextByTelegramUser(fromId);
  if (!ctx) {
    await tgSendMessage(token, {
      chat_id: chatId,
      parse_mode: "HTML",
      text: [
        `👋 Halo! Akun Telegram Anda (ID: <code>${fromId}</code>) belum terhubung dengan Web App <b>ArusKu</b>.`,
        ``,
        `<b>Cara menghubungkan (10 detik):</b>`,
        `1. Buka Web App ArusKu → klik menu <b>Telegram AI</b>`,
        `2. Klik tombol <b>Hubungkan Otomatis</b> atau ketik:`,
        `<code>/pair KODE_6_DIGIT</code>`,
      ].join("\n"),
    });
    return;
  }

  // 3. Help / Start
  if (rawText === "/start" || rawText === "/help") {
    await tgSendMessage(token, {
      chat_id: chatId,
      parse_mode: "HTML",
      text: [
        `✅ <b>Asisten Keuangan AI ArusKu Aktif!</b>`,
        ``,
        `Anda bisa langsung ngobrol pakai bahasa sehari-hari:`,
        `📸 <b>Kirim Foto Struk / QRIS</b>`,
        `💬 <b>Catat Transaksi:</b> <code>makan siang 35rb gopay</code>`,
        `🏷️ <b>Tambah Kategori:</b> <code>tambahin kategori Tabungan di Keuangan Pribadi</code>`,
        `📋 <b>Lihat Kategori:</b> <code>lihat daftar kategori</code>`,
        `💳 <b>Tambah/Atur Dompet:</b> <code>atur saldo awal Rekening Utama jadi 5jt</code>`,
        `📊 <b>Cek Saldo &amp; Ringkasan:</b> /saldo`,
      ].join("\n"),
    });
    return;
  }

  // 4. Quick /saldo
  if (rawText === "/saldo") {
    const html = await renderSummaryHtml(ctx);
    await tgSendMessage(token, {
      chat_id: chatId,
      parse_mode: "HTML",
      text: html,
    });
    return;
  }

  const hasPhoto = Array.isArray(msg.photo) && msg.photo.length > 0;
  if (!hasPhoto && !rawText) return;

  const loadingMsg = await tgSendMessage(token, {
    chat_id: chatId,
    text: hasPhoto
      ? "⏳ Sedang membaca foto struk dengan Gemini AI..."
      : "⏳ Memproses pesan Anda...",
  });

  try {
    // CASE A: PHOTO RECEIPT / TRANSFER SCREENSHOT
    if (hasPhoto && msg.photo) {
      // Simpan file_id resolusi tertinggi untuk preview Web App,
      // namun gunakan ukuran menengah (~800px) untuk dikirim ke Gemini agar 3x lebih cepat!
      const largest = msg.photo[msg.photo.length - 1];
      const ocrSize = msg.photo[Math.max(msg.photo.length - 2, 0)];
      const bestPhotoFileId = largest.file_id;
      const downloaded = await tgDownloadPhotoAsBase64(token, ocrSize.file_id);

      // LAPIS 1: Cek sidik jari SHA-256 file gambar SEBELUM panggil Gemini AI (hemat kuota & cegah double upload file yang sama!)
      const imageHash = crypto
        .createHash("sha256")
        .update(Buffer.from(downloaded.base64, "base64"))
        .digest("hex");

      const workspaceIds = ctx.workspaces.map((w) => w.id);
      const exactDup = await findDuplicateTransactionByImage(
        workspaceIds,
        imageHash,
        bestPhotoFileId
      );

      if (exactDup) {
        const dupWs = ctx.workspaces.find((w) => w.id === exactDup.workspace_id);
        await tgEditMessageText(token, {
          chat_id: chatId,
          message_id: loadingMsg.message_id,
          parse_mode: "HTML",
          text: [
            `🚫 <b>Gambar Struk Duplikat Terdeteksi!</b>`,
            `━━━━━━━━━━━━━━━━━━`,
            `Gambar yang persis sama sudah pernah Anda simpan sebelumnya:`,
            `• 📝 <b>${escapeHtml(exactDup.description)}</b>`,
            `• 💰 Nominal: <code>${formatRupiah(exactDup.amount)}</code>`,
            `• 📅 Tanggal: ${formatDateIndo(exactDup.transaction_date)}`,
            `• 📂 Buku: ${escapeHtml(dupWs?.name || "-")}`,
            ``,
            `<i>Otomatis ditahan agar tidak tercatat ganda (dan tidak memotong kuota AI).</i>`,
          ].join("\n"),
        });
        return;
      }

      const parsed = await parseReceiptPhotoWithGemini({
        geminiApiKey,
        ctx,
        caption: rawText || undefined,
        imageBase64: downloaded.base64,
        imageMimeType: downloaded.mimeType,
      });

      if (parsed.amount <= 0) {
        await tgEditMessageText(token, {
          chat_id: chatId,
          message_id: loadingMsg.message_id,
          parse_mode: "HTML",
          text: `🤔 Nominal total pada foto belum terbaca jelas. Coba kirim foto struk yang lebih terang atau tambahkan nominal di caption foto.`,
        });
        return;
      }

      // LAPIS 2: Cek apakah struk fisik yang sama difoto ulang dari sudut berbeda (Tanggal + Nominal sama persis)
      const similarList = await findSimilarTransactionsByContent(
        workspaceIds,
        parsed.amount,
        parsed.transaction_date
      );
      const duplicateWarning =
        similarList.length > 0
          ? similarList
              .map(
                (t) =>
                  `• ${t.description} (${formatRupiah(t.amount)} • ${formatDateIndo(
                    t.transaction_date
                  )})`
              )
              .join("\n")
          : null;

      const draft = await saveTelegramDraft({
        owner_id: ctx.ownerId,
        telegram_chat_id: chatId,
        telegram_message_id: loadingMsg.message_id,
        workspace_id: parsed.workspace_id,
        wallet_id: parsed.wallet_id,
        to_wallet_id: parsed.to_wallet_id || null,
        category_id: parsed.category_id || null,
        type: parsed.type,
        amount: parsed.amount,
        description: parsed.description,
        items_detail: parsed.items_detail || null,
        transaction_date: parsed.transaction_date,
        source: "telegram_photo",
        telegram_file_id: bestPhotoFileId,
        image_hash: imageHash,
        duplicate_warning: duplicateWarning,
      });

      await tgEditMessageText(token, {
        chat_id: chatId,
        message_id: loadingMsg.message_id,
        parse_mode: "HTML",
        text: renderDraftPreviewHtml(draft, ctx, true),
        reply_markup: buildMainDraftKeyboard(draft, ctx),
      });
      return;
    }

    // CASE B: CONVERSATIONAL TEXT CHAT (Transactions + Management Intents!)
    const aiIntent = await parseChatIntentWithAI({
      geminiApiKey,
      ctx,
      text: rawText,
    });

    if (aiIntent.intent === "add_category") {
      const ws =
        ctx.workspaces.find((w) => w.id === aiIntent.workspace_id) ||
        ctx.workspaces[0];

      const existing = ctx.categories.find(
        (c) =>
          c.workspace_id === ws.id &&
          c.type === aiIntent.category_type &&
          c.name.toLowerCase() === aiIntent.category_name.toLowerCase()
      );

      if (existing) {
        await tgEditMessageText(token, {
          chat_id: chatId,
          message_id: loadingMsg.message_id,
          parse_mode: "HTML",
          text: `ℹ️ Kategori <b>${escapeHtml(
            existing.name
          )}</b> sudah tersedia di buku <b>${escapeHtml(ws.name)}</b>.`,
        });
        return;
      }

      const created = await botCreateCategory({
        workspace_id: ws.id,
        name: aiIntent.category_name,
        type: aiIntent.category_type,
      });

      await tgEditMessageText(token, {
        chat_id: chatId,
        message_id: loadingMsg.message_id,
        parse_mode: "HTML",
        text: [
          `✅ <b>Kategori Baru Berhasil Ditambahkan!</b>`,
          `━━━━━━━━━━━━━━━━━━`,
          `🏷️ <b>Kategori:</b> ${escapeHtml(created.name)}`,
          `📌 <b>Jenis:</b> ${
            created.type === "income" ? "📈 Pemasukan" : "📉 Pengeluaran"
          }`,
          `📂 <b>Buku:</b> ${escapeHtml(ws.name)}`,
          ``,
          `<i>Kategori ini sudah langsung muncul di Web App maupun saat Anda mencatat transaksi berikutnya!</i>`,
        ].join("\n"),
      });
      return;
    }

    if (aiIntent.intent === "delete_category") {
      const ws = ctx.workspaces.find((w) => w.id === aiIntent.workspace_id);
      await botDeleteCategory(aiIntent.category_id);
      await tgEditMessageText(token, {
        chat_id: chatId,
        message_id: loadingMsg.message_id,
        parse_mode: "HTML",
        text: `🗑️ Kategori <b>${escapeHtml(
          aiIntent.category_name
        )}</b> telah dihapus dari buku <b>${escapeHtml(
          ws?.name || "Buku"
        )}</b>.`,
      });
      return;
    }

    if (aiIntent.intent === "list_categories") {
      await tgEditMessageText(token, {
        chat_id: chatId,
        message_id: loadingMsg.message_id,
        parse_mode: "HTML",
        text: renderCategoriesListHtml(ctx, aiIntent.workspace_id),
      });
      return;
    }

    if (aiIntent.intent === "add_wallet") {
      const ws =
        ctx.workspaces.find((w) => w.id === aiIntent.workspace_id) ||
        ctx.workspaces[0];
      const created = await botCreateWallet({
        workspace_id: ws.id,
        name: aiIntent.wallet_name,
        type: aiIntent.wallet_type,
        initial_balance: aiIntent.initial_balance,
      });
      await tgEditMessageText(token, {
        chat_id: chatId,
        message_id: loadingMsg.message_id,
        parse_mode: "HTML",
        text: [
          `✅ <b>Dompet / Rekening Baru Ditambahkan!</b>`,
          `━━━━━━━━━━━━━━━━━━`,
          `💳 <b>Nama:</b> ${escapeHtml(created.name)}`,
          `📂 <b>Buku:</b> ${escapeHtml(ws.name)}`,
          `💰 <b>Saldo Awal:</b> <code>${formatRupiah(
            created.initial_balance
          )}</code>`,
        ].join("\n"),
      });
      return;
    }

    if (aiIntent.intent === "update_wallet_balance") {
      const targetWallet = ctx.wallets.find(
        (w) => w.id === aiIntent.wallet_id
      );
      if (targetWallet) {
        await botUpdateWalletBalance(
          targetWallet.id,
          aiIntent.new_initial_balance
        );
        await tgEditMessageText(token, {
          chat_id: chatId,
          message_id: loadingMsg.message_id,
          parse_mode: "HTML",
          text: `✅ Saldo awal <b>${escapeHtml(
            targetWallet.name
          )}</b> berhasil diatur menjadi <code>${formatRupiah(
            aiIntent.new_initial_balance
          )}</code>!`,
        });
      }
      return;
    }

    if (aiIntent.intent === "check_summary") {
      const html = await renderSummaryHtml(ctx);
      await tgEditMessageText(token, {
        chat_id: chatId,
        message_id: loadingMsg.message_id,
        parse_mode: "HTML",
        text: html,
      });
      return;
    }

    if (aiIntent.intent === "ask_clarification") {
      await tgEditMessageText(token, {
        chat_id: chatId,
        message_id: loadingMsg.message_id,
        parse_mode: "HTML",
        text: `💡 ${escapeHtml(aiIntent.reply_text)}`,
      });
      return;
    }

    // Default: Transaction Intent
    const parsed = aiIntent.transaction;
    if (parsed.amount <= 0) {
      await tgEditMessageText(token, {
        chat_id: chatId,
        message_id: loadingMsg.message_id,
        parse_mode: "HTML",
        text: [
          `🤔 Nominal transaksinya belum disebutkan.`,
          ``,
          `• Untuk <b>catat transaksi</b>, sertakan angkanya: <code>beli bensin 50rb bca</code>`,
          `• Untuk <b>tambah kategori</b>: <code>tambahin kategori Tabungan di Keuangan Pribadi</code>`,
          `• Untuk <b>cek saldo</b>: ketik /saldo`,
        ].join("\n"),
      });
      return;
    }

    const draft = await saveTelegramDraft({
      owner_id: ctx.ownerId,
      telegram_chat_id: chatId,
      telegram_message_id: loadingMsg.message_id,
      workspace_id: parsed.workspace_id,
      wallet_id: parsed.wallet_id,
      to_wallet_id: parsed.to_wallet_id || null,
      category_id: parsed.category_id || null,
      type: parsed.type,
      amount: parsed.amount,
      description: parsed.description,
      items_detail: parsed.items_detail || null,
      transaction_date: parsed.transaction_date,
      source: "telegram_chat",
      telegram_file_id: null,
    });

    await tgEditMessageText(token, {
      chat_id: chatId,
      message_id: loadingMsg.message_id,
      parse_mode: "HTML",
      text: renderDraftPreviewHtml(draft, ctx, parsed.usedAi),
      reply_markup: buildMainDraftKeyboard(draft, ctx),
    });
  } catch (err) {
    const errMsg =
      err instanceof Error
        ? err.message
        : "Terjadi kendala saat memproses pesan.";
    await tgEditMessageText(token, {
      chat_id: chatId,
      message_id: loadingMsg.message_id,
      parse_mode: "HTML",
      text: `⚠️ <b>Gagal Memproses:</b>\n${escapeHtml(errMsg)}`,
    });
  }
}

const inFlightCommits = new Set<string>();

async function handleCallbackAction(
  token: string,
  cb: TelegramCallbackQuery
): Promise<void> {
  const data = cb.data || "";
  const chatId = cb.message?.chat.id;
  const messageId = cb.message?.message_id;
  if (!chatId || !messageId || !data.includes(":")) {
    await tgAnswerCallbackQuery(token, { callback_query_id: cb.id });
    return;
  }

  const ctx = await getOwnerContextByTelegramUser(cb.from.id);
  if (!ctx) {
    await tgAnswerCallbackQuery(token, {
      callback_query_id: cb.id,
      text: "Akun belum terhubung.",
      show_alert: true,
    });
    return;
  }

  const [action, draftId, arg] = data.split(":");
  const draft = await getTelegramDraft(draftId);

  if (!draft) {
    await tgAnswerCallbackQuery(token, {
      callback_query_id: cb.id,
      text: "Draft ini sudah disimpan atau kedaluwarsa.",
      show_alert: true,
    });
    return;
  }

  if (action === "no") {
    await deleteTelegramDraft(draftId);
    await tgAnswerCallbackQuery(token, {
      callback_query_id: cb.id,
      text: "Dibatalkan",
    });
    await tgEditMessageText(token, {
      chat_id: chatId,
      message_id: messageId,
      parse_mode: "HTML",
      text: `🗑️ <i>Pencatatan "${escapeHtml(
        draft.description
      )}" (${formatRupiah(draft.amount)}) dibatalkan.</i>`,
    });
    return;
  }

  if (action === "ok") {
    // LAPIS 3: Cegah double-click tombol Simpan saat sinyal lambat
    if (inFlightCommits.has(draft.id)) {
      await tgAnswerCallbackQuery(token, {
        callback_query_id: cb.id,
        text: "Sedang menyimpan...",
      });
      return;
    }
    inFlightCommits.add(draft.id);

    try {
      const { newWalletBalance } = await commitTelegramDraftToTransaction(draft);
      const ws = ctx.workspaces.find((w) => w.id === draft.workspace_id);
      const wallet = ctx.wallets.find((w) => w.id === draft.wallet_id);
      const cat = draft.category_id
        ? ctx.categories.find((c) => c.id === draft.category_id)
        : undefined;

      await tgAnswerCallbackQuery(token, {
        callback_query_id: cb.id,
        text: "Transaksi berhasil disimpan!",
      });

      const sign =
        draft.type === "income" ? "+" : draft.type === "transfer" ? "⇄ " : "-";

      await tgEditMessageText(token, {
        chat_id: chatId,
        message_id: messageId,
        parse_mode: "HTML",
        text: [
          `✅ <b>Tersimpan ke ${escapeHtml(ws?.name || "Aplikasi")}!</b>`,
          `━━━━━━━━━━━━━━━━━━`,
          `📝 <b>${escapeHtml(draft.description)}</b>`,
          `💰 Nominal: <b>${sign}${formatRupiah(draft.amount)}</b>`,
          `🏷️ Kategori: ${escapeHtml(
            draft.type === "transfer"
              ? "Transfer Antar-Dompet"
              : cat?.name || "Tanpa Kategori"
          )}`,
          `💳 Dompet: ${escapeHtml(wallet?.name || "-")}`,
          `📊 Sisa Saldo ${escapeHtml(
            wallet?.name || "Dompet"
          )}: <code>${formatRupiah(newWalletBalance)}</code>`,
          draft.telegram_file_id
            ? `🖼️ <i>Foto struk tersimpan &amp; bisa dibuka di Web App</i>`
            : ``,
        ]
          .filter(Boolean)
          .join("\n"),
      });
    } catch (err) {
      await tgAnswerCallbackQuery(token, {
        callback_query_id: cb.id,
        text:
          err instanceof Error ? err.message : "Gagal menyimpan ke database.",
        show_alert: true,
      });
    } finally {
      inFlightCommits.delete(draft.id);
    }
    return;
  }

  if (action === "ws") {
    const idx = ctx.workspaces.findIndex((w) => w.id === draft.workspace_id);
    const nextWs = ctx.workspaces[(idx + 1) % ctx.workspaces.length];
    const nextWallets = ctx.wallets.filter((w) => w.workspace_id === nextWs.id);
    const nextDefaultWallet =
      nextWallets.find((w) => w.is_default) || nextWallets[0];
    const nextCats = ctx.categories.filter(
      (c) =>
        c.workspace_id === nextWs.id &&
        c.type === (draft.type === "income" ? "income" : "expense")
    );

    const updated = await updateTelegramDraft(draftId, {
      workspace_id: nextWs.id,
      wallet_id: nextDefaultWallet?.id || draft.wallet_id,
      category_id: draft.type === "transfer" ? null : nextCats[0]?.id || null,
    });

    await tgAnswerCallbackQuery(token, {
      callback_query_id: cb.id,
      text: `Dipindah ke ${nextWs.name}`,
    });

    if (updated) {
      await tgEditMessageText(token, {
        chat_id: chatId,
        message_id: messageId,
        parse_mode: "HTML",
        text: renderDraftPreviewHtml(updated, ctx),
        reply_markup: buildMainDraftKeyboard(updated, ctx),
      });
    }
    return;
  }

  if (action === "tp") {
    const nextType = draft.type === "expense" ? "income" : "expense";
    const nextCats = ctx.categories.filter(
      (c) => c.workspace_id === draft.workspace_id && c.type === nextType
    );
    const updated = await updateTelegramDraft(draftId, {
      type: nextType,
      to_wallet_id: null,
      category_id: nextCats[0]?.id || null,
    });

    await tgAnswerCallbackQuery(token, {
      callback_query_id: cb.id,
      text:
        nextType === "income" ? "Diubah ke Pemasukan" : "Diubah ke Pengeluaran",
    });

    if (updated) {
      await tgEditMessageText(token, {
        chat_id: chatId,
        message_id: messageId,
        parse_mode: "HTML",
        text: renderDraftPreviewHtml(updated, ctx),
        reply_markup: buildMainDraftKeyboard(updated, ctx),
      });
    }
    return;
  }

  if (action === "wl") {
    const wsWallets = ctx.wallets.filter(
      (w) => w.workspace_id === draft.workspace_id
    );
    const rows: TelegramInlineButton[][] = wsWallets.map((w, i) => [
      {
        text: `${w.id === draft.wallet_id ? "✅ " : ""}${w.name}`,
        callback_data: `sw:${draft.id}:${i}`,
      },
    ]);
    rows.push([{ text: "⬅️ Kembali", callback_data: `bk:${draft.id}` }]);

    await tgAnswerCallbackQuery(token, { callback_query_id: cb.id });
    await tgEditMessageText(token, {
      chat_id: chatId,
      message_id: messageId,
      parse_mode: "HTML",
      text: renderDraftPreviewHtml(draft, ctx),
      reply_markup: { inline_keyboard: rows },
    });
    return;
  }

  if (action === "sw") {
    const wsWallets = ctx.wallets.filter(
      (w) => w.workspace_id === draft.workspace_id
    );
    const chosen = wsWallets[Number(arg)];
    const updated = chosen
      ? await updateTelegramDraft(draftId, { wallet_id: chosen.id })
      : draft;

    await tgAnswerCallbackQuery(token, {
      callback_query_id: cb.id,
      text: chosen ? `Dompet: ${chosen.name}` : undefined,
    });

    if (updated) {
      await tgEditMessageText(token, {
        chat_id: chatId,
        message_id: messageId,
        parse_mode: "HTML",
        text: renderDraftPreviewHtml(updated, ctx),
        reply_markup: buildMainDraftKeyboard(updated, ctx),
      });
    }
    return;
  }

  if (action === "ct") {
    const wsCats = ctx.categories.filter(
      (c) =>
        c.workspace_id === draft.workspace_id &&
        c.type === (draft.type === "income" ? "income" : "expense")
    );
    const rows: TelegramInlineButton[][] = [];
    for (let i = 0; i < wsCats.length; i += 2) {
      const pair: TelegramInlineButton[] = [
        {
          text: `${wsCats[i].id === draft.category_id ? "✅ " : ""}${
            wsCats[i].name
          }`,
          callback_data: `sc:${draft.id}:${i}`,
        },
      ];
      if (wsCats[i + 1]) {
        pair.push({
          text: `${wsCats[i + 1].id === draft.category_id ? "✅ " : ""}${
            wsCats[i + 1].name
          }`,
          callback_data: `sc:${draft.id}:${i + 1}`,
        });
      }
      rows.push(pair);
    }
    rows.push([
      { text: "➕ Kategori Baru", callback_data: `nc:${draft.id}` },
      { text: "⬅️ Kembali", callback_data: `bk:${draft.id}` },
    ]);

    await tgAnswerCallbackQuery(token, { callback_query_id: cb.id });
    await tgEditMessageText(token, {
      chat_id: chatId,
      message_id: messageId,
      parse_mode: "HTML",
      text: renderDraftPreviewHtml(draft, ctx),
      reply_markup: { inline_keyboard: rows },
    });
    return;
  }

  if (action === "nc") {
    const ws = ctx.workspaces.find((w) => w.id === draft.workspace_id);
    await tgAnswerCallbackQuery(token, {
      callback_query_id: cb.id,
      text: "Ketik perintah tambah kategori di chat",
    });
    await tgSendMessage(token, {
      chat_id: chatId,
      parse_mode: "HTML",
      text: `➕ Ketik di chat untuk menambah kategori baru ke <b>${escapeHtml(
        ws?.name || "Buku"
      )}</b>:\n<code>Tambahin kategori NamaKategori di ${escapeHtml(
        ws?.name || "Pribadi"
      )}</code>\n\n<i>Setelah dibuat, klik kembali tombol 🏷️ Kategori pada draft di atas.</i>`,
    });
    return;
  }

  if (action === "sc") {
    const wsCats = ctx.categories.filter(
      (c) =>
        c.workspace_id === draft.workspace_id &&
        c.type === (draft.type === "income" ? "income" : "expense")
    );
    const chosen = wsCats[Number(arg)];
    const updated = chosen
      ? await updateTelegramDraft(draftId, { category_id: chosen.id })
      : draft;

    await tgAnswerCallbackQuery(token, {
      callback_query_id: cb.id,
      text: chosen ? `Kategori: ${chosen.name}` : undefined,
    });

    if (updated) {
      await tgEditMessageText(token, {
        chat_id: chatId,
        message_id: messageId,
        parse_mode: "HTML",
        text: renderDraftPreviewHtml(updated, ctx),
        reply_markup: buildMainDraftKeyboard(updated, ctx),
      });
    }
    return;
  }

  if (action === "bk") {
    await tgAnswerCallbackQuery(token, { callback_query_id: cb.id });
    await tgEditMessageText(token, {
      chat_id: chatId,
      message_id: messageId,
      parse_mode: "HTML",
      text: renderDraftPreviewHtml(draft, ctx),
      reply_markup: buildMainDraftKeyboard(draft, ctx),
    });
  }
}

export async function processTelegramUpdate(
  update: TelegramUpdate
): Promise<void> {
  const { telegramBotToken, geminiApiKey } = await getRuntimeSecrets();
  if (!telegramBotToken) return;

  if (update.callback_query) {
    await handleCallbackAction(telegramBotToken, update.callback_query);
    return;
  }

  if (update.message) {
    await handleTextOrPhotoMessage(
      telegramBotToken,
      geminiApiKey,
      update.message
    );
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __aruskuLatestTelegramHandler:
    | ((update: TelegramUpdate) => Promise<void>)
    | undefined;
}

globalThis.__aruskuLatestTelegramHandler = processTelegramUpdate;
