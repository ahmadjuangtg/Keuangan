import { NextResponse } from "next/server";
import { TelegramUpdate } from "@/lib/telegram/api";
import { processTelegramUpdate } from "@/lib/telegram/bot-handler";
import { getRuntimeSecrets } from "@/lib/telegram/storage";

export async function POST(request: Request) {
  try {
    const { telegramBotToken, webhookSecret } = await getRuntimeSecrets();
    if (!telegramBotToken) {
      return NextResponse.json(
        { ok: false, error: "Bot token not configured" },
        { status: 503 }
      );
    }

    // Verify Telegram secret header if configured
    const headerSecret = request.headers.get(
      "x-telegram-bot-api-secret-token"
    );
    if (webhookSecret && headerSecret && headerSecret !== webhookSecret) {
      return NextResponse.json(
        { ok: false, error: "Invalid webhook secret" },
        { status: 401 }
      );
    }

    const update = (await request.json()) as TelegramUpdate;
    await processTelegramUpdate(update);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[Telegram Webhook Error]", err);
    // Always return 200 to prevent Telegram retry storms on malformed updates
    return NextResponse.json({ ok: true });
  }
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    endpoint: "ArusKu Telegram Webhook Ready",
  });
}
