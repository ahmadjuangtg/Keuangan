export interface TelegramInlineButton {
  text: string;
  callback_data: string;
}

export interface TelegramReplyMarkup {
  inline_keyboard: TelegramInlineButton[][];
}

export interface TelegramBotProfile {
  id: number;
  is_bot: boolean;
  first_name: string;
  username: string;
}

export interface TelegramPhotoSize {
  file_id: string;
  file_unique_id: string;
  width: number;
  height: number;
  file_size?: number;
}

export interface TelegramMessage {
  message_id: number;
  from?: {
    id: number;
    is_bot?: boolean;
    first_name?: string;
    username?: string;
  };
  chat: {
    id: number;
    type: string;
  };
  date: number;
  text?: string;
  caption?: string;
  photo?: TelegramPhotoSize[];
}

export interface TelegramCallbackQuery {
  id: string;
  from: {
    id: number;
    first_name?: string;
    username?: string;
  };
  message?: TelegramMessage;
  data?: string;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

function tgBase(token: string, method: string): string {
  return `https://api.telegram.org/bot${token}/${method}`;
}

export async function tgGetMe(token: string): Promise<TelegramBotProfile> {
  const res = await fetch(tgBase(token, "getMe"), { cache: "no-store" });
  const json = (await res.json()) as {
    ok: boolean;
    result?: TelegramBotProfile;
    description?: string;
  };
  if (!json.ok || !json.result) {
    throw new Error(json.description || "Token Bot Telegram tidak valid.");
  }
  return json.result;
}

export async function tgSendMessage(
  token: string,
  payload: {
    chat_id: number;
    text: string;
    parse_mode?: "HTML" | "Markdown";
    reply_markup?: TelegramReplyMarkup;
  }
): Promise<TelegramMessage> {
  const res = await fetch(tgBase(token, "sendMessage"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const json = (await res.json()) as {
    ok: boolean;
    result?: TelegramMessage;
    description?: string;
  };
  if (!json.ok || !json.result) {
    throw new Error(json.description || "Gagal mengirim pesan Telegram.");
  }
  return json.result;
}

export async function tgEditMessageText(
  token: string,
  payload: {
    chat_id: number;
    message_id: number;
    text: string;
    parse_mode?: "HTML" | "Markdown";
    reply_markup?: TelegramReplyMarkup;
  }
): Promise<void> {
  await fetch(tgBase(token, "editMessageText"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function tgAnswerCallbackQuery(
  token: string,
  payload: {
    callback_query_id: string;
    text?: string;
    show_alert?: boolean;
  }
): Promise<void> {
  await fetch(tgBase(token, "answerCallbackQuery"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function tgGetFilePath(
  token: string,
  fileId: string
): Promise<string> {
  const res = await fetch(
    `${tgBase(token, "getFile")}?file_id=${encodeURIComponent(fileId)}`,
    { cache: "no-store" }
  );
  const json = (await res.json()) as {
    ok: boolean;
    result?: { file_path?: string };
    description?: string;
  };
  if (!json.ok || !json.result?.file_path) {
    throw new Error(json.description || "File foto tidak ditemukan di Telegram.");
  }
  return json.result.file_path;
}

export async function tgDownloadPhotoAsBase64(
  token: string,
  fileId: string
): Promise<{ base64: string; mimeType: string }> {
  const filePath = await tgGetFilePath(token, fileId);
  const fileUrl = `https://api.telegram.org/file/bot${token}/${filePath}`;
  const res = await fetch(fileUrl, {
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error("Gagal mengunduh gambar dari server Telegram.");
  }
  const contentType = res.headers.get("content-type") || "image/jpeg";
  const arrayBuffer = await res.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString("base64");
  const mimeType = contentType.startsWith("image/")
    ? contentType
    : "image/jpeg";
  return { base64, mimeType };
}

export async function tgFetchPhotoResponse(
  token: string,
  fileId: string
): Promise<Response> {
  const filePath = await tgGetFilePath(token, fileId);
  const fileUrl = `https://api.telegram.org/file/bot${token}/${filePath}`;
  return fetch(fileUrl);
}

export async function tgDeleteWebhook(token: string): Promise<void> {
  await fetch(tgBase(token, "deleteWebhook"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ drop_pending_updates: false }),
  });
}

export async function tgSetWebhook(
  token: string,
  webhookUrl: string,
  secretToken: string
): Promise<void> {
  const res = await fetch(tgBase(token, "setWebhook"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url: webhookUrl,
      secret_token: secretToken,
      allowed_updates: ["message", "callback_query"],
    }),
  });
  const json = (await res.json()) as { ok: boolean; description?: string };
  if (!json.ok) {
    throw new Error(json.description || "Gagal mendaftarkan Webhook Telegram.");
  }
}

export async function tgGetUpdates(
  token: string,
  offset: number,
  timeoutSec = 15
): Promise<TelegramUpdate[]> {
  const url = `${tgBase(
    token,
    "getUpdates"
  )}?offset=${offset}&timeout=${timeoutSec}&allowed_updates=${encodeURIComponent(
    JSON.stringify(["message", "callback_query"])
  )}`;
  const res = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout((timeoutSec + 6) * 1000),
  });
  const json = (await res.json()) as {
    ok: boolean;
    result?: TelegramUpdate[];
    description?: string;
  };
  if (!json.ok) {
    throw new Error(json.description || "getUpdates gagal.");
  }
  return json.result || [];
}
