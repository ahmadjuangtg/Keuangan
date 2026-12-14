import { NextResponse } from "next/server";
import { getRuntimeSecrets } from "@/lib/telegram/storage";
import { tgFetchPhotoResponse } from "@/lib/telegram/api";

export async function GET(
  _request: Request,
  context: { params: Promise<{ fileId: string }> }
) {
  try {
    const { fileId } = await context.params;
    const { telegramBotToken } = await getRuntimeSecrets();
    if (!telegramBotToken) {
      return NextResponse.json(
        { error: "Token Bot Telegram belum dikonfigurasi." },
        { status: 400 }
      );
    }

    const upstream = await tgFetchPhotoResponse(telegramBotToken, fileId);
    if (!upstream.ok || !upstream.body) {
      return NextResponse.json(
        { error: "Gagal mengambil foto struk dari server Telegram." },
        { status: 404 }
      );
    }

    const contentType = upstream.headers.get("content-type") || "image/jpeg";
    return new NextResponse(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal memuat foto dari Telegram.",
      },
      { status: 500 }
    );
  }
}
