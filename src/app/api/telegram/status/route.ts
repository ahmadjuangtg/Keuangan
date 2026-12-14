import { NextResponse } from "next/server";
import { TelegramLinkInfo } from "@/types/finance";
import { createSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";
import {
  getOrCreatePairingCodeForOwner,
  getRuntimeSecrets,
  readLocalTelegramState,
} from "@/lib/telegram/storage";
import {
  isLocalPollerRunning,
  startOrRestartLocalPoller,
} from "@/lib/telegram/local-poller";
import { tgGetMe } from "@/lib/telegram/api";

export const dynamic = "force-dynamic";

export async function GET() {
  const { telegramBotToken, geminiApiKey } = await getRuntimeSecrets();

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

  let botUsername: string | null = null;
  let botFirstName: string | null = null;

  if (telegramBotToken) {
    if (!process.env.VERCEL && !isLocalPollerRunning()) {
      const started = await startOrRestartLocalPoller();
      botUsername = started.botUsername || null;
      botFirstName = started.botFirstName || null;
    } else {
      const localState = await readLocalTelegramState();
      if (localState.botUsername) {
        botUsername = localState.botUsername;
        botFirstName = localState.botFirstName || null;
      } else {
        try {
          const me = await tgGetMe(telegramBotToken);
          botUsername = me.username;
          botFirstName = me.first_name;
        } catch {
          // ignore invalid token until user updates it
        }
      }
    }
  }

  const pairing = await getOrCreatePairingCodeForOwner(ownerId);
  const localState = await readLocalTelegramState();

  const info: TelegramLinkInfo = {
    hasBotToken: Boolean(telegramBotToken),
    hasGeminiKey: Boolean(geminiApiKey),
    botUsername,
    botFirstName,
    linkedTelegramUserId: pairing.linkedTelegramUserId,
    linkedTelegramUsername: pairing.linkedTelegramUsername,
    pairingCode: pairing.pairingCode,
    pollerRunning: isLocalPollerRunning(),
    lastUpdateAt: localState.lastUpdateAt || null,
  };

  return NextResponse.json(info);
}
