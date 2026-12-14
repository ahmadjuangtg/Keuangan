"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import {
  Bot,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  KeyRound,
  Link2,
  Link2Off,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { TelegramLinkInfo } from "@/types/finance";
import {
  registerCloudWebhookAction,
  saveTelegramCredentialsAction,
  sendTelegramTestMessageAction,
  unlinkTelegramAccountAction,
} from "@/app/actions";

interface TelegramHubModalProps {
  open: boolean;
  onClose: () => void;
  onSuccessToast?: (msg: string) => void;
}

export default function TelegramHubModal({
  open,
  onClose,
  onSuccessToast,
}: TelegramHubModalProps) {
  const [status, setStatus] = useState<TelegramLinkInfo | null>(null);
  const [botTokenInput, setBotTokenInput] = useState("");
  const [geminiKeyInput, setGeminiKeyInput] = useState("");
  const [webhookUrlInput, setWebhookUrlInput] = useState("");
  const [showWebhookBox, setShowWebhookBox] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/telegram/status", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as TelegramLinkInfo;
        setStatus(json);
      }
    } catch {
      // ignore transient network error
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setError(null);
    void fetchStatus();
    const timer = setInterval(() => {
      void fetchStatus();
    }, 3000);
    return () => clearInterval(timer);
  }, [open, fetchStatus]);

  if (!open) return null;

  const handleSaveKeys = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    startTransition(async () => {
      const payload: { telegramBotToken?: string; geminiApiKey?: string } = {};
      if (botTokenInput.trim()) payload.telegramBotToken = botTokenInput.trim();
      if (geminiKeyInput.trim()) payload.geminiApiKey = geminiKeyInput.trim();

      if (!payload.telegramBotToken && !payload.geminiApiKey) {
        setError("Masukkan minimal Token Bot Telegram atau Gemini API Key.");
        return;
      }

      const res = await saveTelegramCredentialsAction(payload);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setBotTokenInput("");
      setGeminiKeyInput("");
      await fetchStatus();
      onSuccessToast?.(
        res.data?.botUsername
          ? `Bot @${res.data.botUsername} aktif & siap dihubungkan!`
          : "Konfigurasi AI berhasil disimpan!"
      );
    });
  };

  const handleUnlink = () => {
    setError(null);
    startTransition(async () => {
      const res = await unlinkTelegramAccountAction();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      await fetchStatus();
      onSuccessToast?.("Tautan akun Telegram diputuskan");
    });
  };

  const handleTestPing = () => {
    setError(null);
    startTransition(async () => {
      const res = await sendTelegramTestMessageAction();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onSuccessToast?.("Pesan tes terkirim ke Telegram Anda!");
    });
  };

  const handleSetWebhook = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await registerCloudWebhookAction(webhookUrlInput);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onSuccessToast?.("Webhook HTTPS berhasil didaftarkan ke Telegram!");
      setShowWebhookBox(false);
    });
  };

  const copyCommand = () => {
    if (!status) return;
    navigator.clipboard.writeText(`/pair ${status.pairingCode}`);
    onSuccessToast?.(`Disalin: /pair ${status.pairingCode}`);
  };

  const deepLink =
    status?.botUsername && status?.pairingCode
      ? `https://t.me/${status.botUsername}?start=${status.pairingCode}`
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-slide-in-right flex h-full w-full max-w-lg flex-col border-l border-slate-200/80 bg-white shadow-2xl dark:border-white/10 dark:bg-[#0E131E]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5 dark:border-white/[0.07]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-lg shadow-sky-500/25">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Telegram AI Hub
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Foto struk & chat Telegram otomatis masuk ke buku Anda
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {/* Live Connection Status Banner */}
          <div className="rounded-3xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-white/[0.08] dark:bg-white/[0.03]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    status?.hasBotToken
                      ? "animate-pulse bg-emerald-500"
                      : "bg-slate-400"
                  }`}
                />
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  {status?.botUsername
                    ? `Bot Aktif: @${status.botUsername}`
                    : status?.hasBotToken
                    ? "Token Bot Terpasang"
                    : "Bot Belum Dihubungkan"}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    status?.hasGeminiKey
                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                      : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {status?.hasGeminiKey ? "✨ Gemini Vision ON" : "OCR Foto: Butuh Gemini Key"}
                </span>
              </div>
            </div>

            {status?.pollerRunning && (
              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                ⚡ <strong>Local Real-Time Sync aktif</strong> — Anda bisa langsung kirim chat & foto struk dari HP tanpa perlu <code>ngrok</code>!
              </p>
            )}
          </div>

          {error && (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* STEP 1: API KEYS CONFIGURATION */}
          <form
            onSubmit={handleSaveKeys}
            className="space-y-4 rounded-3xl border border-slate-200/80 p-5 dark:border-white/[0.08]"
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-slate-700 uppercase dark:text-slate-200">
                <KeyRound className="h-3.5 w-3.5 text-sky-500" />
                1. Token Bot & Gemini AI Key
              </h3>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 text-[11px] font-bold text-sky-600 hover:underline dark:text-sky-400"
              >
                Ambil Gemini Key Gratis
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            <div>
              <label className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
                <span>Telegram Bot Token (dari @BotFather)</span>
                {status?.hasBotToken && (
                  <span className="text-[11px] font-bold text-emerald-500">
                    ✓ Tersimpan
                  </span>
                )}
              </label>
              <input
                type="password"
                value={botTokenInput}
                onChange={(e) => setBotTokenInput(e.target.value)}
                placeholder={
                  status?.hasBotToken
                    ? "•••••••••••••••••••••••••• (isi untuk mengganti)"
                    : "Contoh: 7123456789:AAHxyz..."
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
                <span>Gemini API Key (untuk Baca Foto Struk & AI Chat)</span>
                {status?.hasGeminiKey && (
                  <span className="text-[11px] font-bold text-emerald-500">
                    ✓ Tersimpan
                  </span>
                )}
              </label>
              <input
                type="password"
                value={geminiKeyInput}
                onChange={(e) => setGeminiKeyInput(e.target.value)}
                placeholder={
                  status?.hasGeminiKey
                    ? "•••••••••••••••••••••••••• (isi untuk mengganti)"
                    : "Contoh: AIzaSy..."
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 py-2.5 text-xs font-bold text-white shadow-md shadow-sky-500/20 transition hover:bg-sky-400 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isPending
                ? "Memverifikasi & Mengaktifkan..."
                : "Simpan & Aktifkan Bot"}
            </button>
          </form>

          {/* STEP 2: PAIR OWNER TELEGRAM ACCOUNT */}
          <div className="space-y-4 rounded-3xl border border-slate-200/80 p-5 dark:border-white/[0.08]">
            <h3 className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-slate-700 uppercase dark:text-slate-200">
              <Link2 className="h-3.5 w-3.5 text-emerald-500" />
              2. Tautkan Akun Telegram Pribadi Anda
            </h3>

            {status?.linkedTelegramUserId ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-500" />
                    <div>
                      <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                        Terhubung ke{" "}
                        {status.linkedTelegramUsername
                          ? `@${status.linkedTelegramUsername}`
                          : `ID ${status.linkedTelegramUserId}`}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Hanya akun Telegram Anda yang diizinkan mencatat ke buku ini
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleTestPing}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Kirim Pesan Tes
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleUnlink}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-bold text-rose-500 hover:bg-rose-500/10 dark:border-white/10"
                  >
                    <Link2Off className="h-3.5 w-3.5" />
                    Putuskan
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Agar orang asing tidak bisa mengirim transaksi ke buku Anda, hubungkan akun Telegram Anda memakai kode 6 digit berikut:
                </p>

                <div className="flex items-center justify-between rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 dark:border-white/15 dark:bg-white/[0.03]">
                  <div>
                    <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                      Perintah Pairing
                    </span>
                    <p className="font-mono text-base font-extrabold text-slate-900 dark:text-white">
                      /pair {status?.pairingCode || "------"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={copyCommand}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/10 dark:text-white"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Salin
                  </button>
                </div>

                {deepLink && (
                  <a
                    href={deepLink}
                    target="_blank"
                    rel="noreferrer"
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Buka @{status?.botUsername} & Hubungkan Otomatis
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Contoh Cara Pakai di Telegram */}
          <div className="rounded-3xl border border-slate-200/80 bg-slate-50/60 p-5 text-xs dark:border-white/[0.07] dark:bg-white/[0.02]">
            <p className="mb-2.5 font-extrabold text-slate-800 dark:text-slate-200">
              💡 Contoh Chat & Foto yang Bisa Dikirim ke Bot:
            </p>
            <ul className="space-y-2 text-slate-600 dark:text-slate-400">
              <li>
                📸 <strong>Foto Struk Belanja / QRIS:</strong> Langsung foto struk Indomaret/restoran — AI otomatis menjumlah total & menyimpan daftar barangnya, lalu memunculkan tombol <strong>[✅ Simpan]</strong>.
              </li>
              <li>
                💬 <strong>Chat Pribadi:</strong>{" "}
                <code className="rounded bg-slate-200/70 px-1.5 py-0.5 dark:bg-white/10">
                  beli kopi kenangan 28rb pakai gopay
                </code>
              </li>
              <li>
                💼 <strong>Chat Pembukuan Bisnis:</strong>{" "}
                <code className="rounded bg-slate-200/70 px-1.5 py-0.5 dark:bg-white/10">
                  bisnis bayar listrik kantor 650rb bca
                </code>
              </li>
            </ul>
          </div>

          {/* Optional Cloud Webhook Setup for Vercel Production */}
          <div className="border-t border-slate-100 pt-3 dark:border-white/[0.06]">
            <button
              type="button"
              onClick={() => setShowWebhookBox((v) => !v)}
              className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <Globe className="h-3.5 w-3.5" />
              Pengaturan Lanjutan: Webhook Cloud (Saat Deploy ke Vercel)
            </button>

            {showWebhookBox && (
              <form onSubmit={handleSetWebhook} className="mt-3 flex gap-2">
                <input
                  type="url"
                  required
                  value={webhookUrlInput}
                  onChange={(e) => setWebhookUrlInput(e.target.value)}
                  placeholder="https://aplikasi-anda.vercel.app"
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
                />
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white dark:bg-white dark:text-slate-950"
                >
                  Set Webhook
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
