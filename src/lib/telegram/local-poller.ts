import {
  tgDeleteWebhook,
  tgGetMe,
  tgGetUpdates,
} from "@/lib/telegram/api";
import { processTelegramUpdate } from "@/lib/telegram/bot-handler";
import {
  getRuntimeSecrets,
  readLocalTelegramState,
  writeLocalTelegramState,
} from "@/lib/telegram/storage";

// Evaluates to a fresh timestamp whenever Next.js HMR recompiles this module or bot-handler
const MODULE_BUILD_STAMP = Date.now();

interface PollerSingleton {
  running: boolean;
  activeToken: string;
  runId: number;
  buildStamp: number;
  lastError?: string | null;
}

declare global {
  // eslint-disable-next-line no-var
  var __aruskuTelegramPoller: PollerSingleton | undefined;
}

function getPollerState(): PollerSingleton {
  if (!globalThis.__aruskuTelegramPoller) {
    globalThis.__aruskuTelegramPoller = {
      running: false,
      activeToken: "",
      runId: 0,
      buildStamp: 0,
      lastError: null,
    };
  }
  return globalThis.__aruskuTelegramPoller;
}

export function isLocalPollerRunning(): boolean {
  return getPollerState().running;
}

export function stopLocalPoller(): void {
  const singleton = getPollerState();
  singleton.running = false;
  singleton.runId += 1;
}

export async function startOrRestartLocalPoller(): Promise<{
  started: boolean;
  botUsername?: string;
  botFirstName?: string;
  error?: string;
}> {
  if (process.env.VERCEL) {
    return { started: false };
  }

  // Always keep latest handler reference updated on globalThis
  globalThis.__aruskuLatestTelegramHandler = processTelegramUpdate;

  const { telegramBotToken } = await getRuntimeSecrets();
  if (!telegramBotToken) {
    stopLocalPoller();
    return { started: false };
  }

  const singleton = getPollerState();
  if (
    singleton.running &&
    singleton.activeToken === telegramBotToken &&
    singleton.buildStamp === MODULE_BUILD_STAMP
  ) {
    const state = await readLocalTelegramState();
    return {
      started: true,
      botUsername: state.botUsername || undefined,
      botFirstName: state.botFirstName || undefined,
    };
  }

  // If code was hot-reloaded, update buildStamp without spawning a second concurrent getUpdates loop
  if (singleton.running && singleton.activeToken === telegramBotToken) {
    singleton.buildStamp = MODULE_BUILD_STAMP;
    const state = await readLocalTelegramState();
    return {
      started: true,
      botUsername: state.botUsername || undefined,
      botFirstName: state.botFirstName || undefined,
    };
  }

  try {
    const botProfile = await tgGetMe(telegramBotToken);
    await tgDeleteWebhook(telegramBotToken);

    const state = await readLocalTelegramState();
    state.botUsername = botProfile.username;
    state.botFirstName = botProfile.first_name;
    await writeLocalTelegramState(state);

    singleton.runId += 1;
    const myRunId = singleton.runId;
    singleton.running = true;
    singleton.activeToken = telegramBotToken;
    singleton.buildStamp = MODULE_BUILD_STAMP;
    singleton.lastError = null;

    let offset = (state.lastUpdateId || 0) + 1;

    void (async () => {
      while (singleton.running && singleton.runId === myRunId) {
        try {
          const updates = await tgGetUpdates(telegramBotToken, offset, 10);
          for (const upd of updates) {
            if (!singleton.running || singleton.runId !== myRunId) break;
            offset = upd.update_id + 1;

            const activeHandler =
              globalThis.__aruskuLatestTelegramHandler || processTelegramUpdate;
            await activeHandler(upd);

            const latestState = await readLocalTelegramState();
            latestState.lastUpdateId = upd.update_id;
            latestState.lastUpdateAt = new Date().toISOString();
            await writeLocalTelegramState(latestState);
          }
        } catch (err) {
          singleton.lastError =
            err instanceof Error ? err.message : "Polling error";
          await new Promise((r) => setTimeout(r, 3500));
        }
      }
    })();

    return {
      started: true,
      botUsername: botProfile.username,
      botFirstName: botProfile.first_name,
    };
  } catch (err) {
    stopLocalPoller();
    return {
      started: false,
      error:
        err instanceof Error
          ? err.message
          : "Gagal menghubungkan Bot Telegram.",
    };
  }
}
