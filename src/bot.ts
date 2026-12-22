import type { DailyHistoryStore } from "./history.ts";
import type {
  LineEventSource,
  LineImageMessage,
  LineQuickReply,
  LineReplyMessage,
  LineTextMessageEvent,
  LineWebhookEvent,
  LineWelcomeEvent,
  MemeItem,
} from "./types.ts";

const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;
const encoder = new TextEncoder();

/**
 * Consecutive unique draws guaranteed per user per Taipei day before a meme may repeat.
 * Keeping the last (NO_REPEAT_CONSECUTIVE - 1) = 9 IDs guarantees any 10 consecutive draws
 * are all distinct, and on the 11th draw the 1st meme becomes eligible again.
 */
export const NO_REPEAT_CONSECUTIVE = 10;

export const HELP_TEXT =
  "🥬 梗梗吸取東西方精華，營養多汁淬煉而成，請依據當下靈感選擇：點播、召喚、請示，梗梗即將浮現 😶‍🌫️";

const QUICK_REPLY_BUTTONS = [
  { label: "點播 ☁️", command: "點播" },
  { label: "召喚 ❄️", command: "召喚" },
  { label: "請示 🌕", command: "請示" },
] as const;

export function buildQuickReply(
  sourceType: LineEventSource["type"]
): LineQuickReply {
  const prefix = sourceType === "group" || sourceType === "room" ? "/" : "";
  return {
    items: QUICK_REPLY_BUTTONS.map(({ label, command }) => ({
      type: "action",
      action: {
        type: "message",
        label,
        text: `${prefix}${command}`,
      },
    })),
  };
}

const ACTION_COMMAND_MAP: Record<string, string> = {
  點播: "點播",
  點撥: "點播",
  召喚: "召喚",
  請示: "請示",
};

export function isTextMessageEvent(
  event: LineWebhookEvent
): event is LineTextMessageEvent {
  return (
    event.type === "message" &&
    typeof event.replyToken === "string" &&
    event.replyToken.length > 0 &&
    event.source !== undefined &&
    event.message?.type === "text" &&
    typeof (event.message as { text?: unknown }).text === "string"
  );
}

export function isWelcomeEvent(
  event: LineWebhookEvent
): event is LineWelcomeEvent {
  return (
    (event.type === "follow" || event.type === "join") &&
    typeof event.replyToken === "string" &&
    event.replyToken.length > 0 &&
    event.source !== undefined
  );
}

export function buildWelcomeMessage(
  sourceType: LineEventSource["type"]
): LineReplyMessage {
  return {
    type: "text",
    text: HELP_TEXT,
    quickReply: buildQuickReply(sourceType),
  };
}

/**
 * Apply DM vs group/room trigger rules.
 * - user (DM): parse trimmed text directly
 * - group / room: must start with "/" or "／", strip prefix and trim
 */
export function extractCommand(
  rawText: string,
  sourceType: LineEventSource["type"]
): string | null {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return null;
  }

  if (sourceType === "user") {
    return trimmed;
  }

  if (sourceType === "group" || sourceType === "room") {
    if (!trimmed.startsWith("/") && !trimmed.startsWith("／")) {
      return null;
    }
    const stripped = trimmed.slice(1).trim();
    return stripped.length > 0 ? stripped : null;
  }

  return null;
}

/**
 * Format current date in Asia/Taipei (UTC+8, no DST) as YYYY-MM-DD.
 */
export function getTaipeiDateString(now: Date = new Date()): string {
  const taipeiDate = new Date(now.getTime() + TAIPEI_OFFSET_MS);
  return taipeiDate.toISOString().slice(0, 10);
}

/**
 * Compute a stable deterministic index in [0, length - 1] using SHA-256.
 */
export async function computeDeterministicIndex(
  seed: string,
  length: number
): Promise<number> {
  if (length <= 0) {
    throw new Error("Length must be greater than 0");
  }
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(seed));
  const value = new DataView(digest).getUint32(0, false);
  return value % length;
}

function getUserIdentifier(source: LineEventSource): string {
  if (source.type === "user") {
    return source.userId;
  }
  if (source.userId) {
    return source.userId;
  }
  if (source.type === "group") {
    return source.groupId;
  }
  return source.roomId;
}

function pickRandom<T>(
  items: T[],
  randomFn: () => number = Math.random
): T | null {
  if (items.length === 0) {
    return null;
  }
  const index = Math.floor(randomFn() * items.length);
  return items[Math.min(index, items.length - 1)];
}

export function toImageMessage(
  meme: MemeItem,
  quickReply?: LineQuickReply
): LineImageMessage {
  return {
    type: "image",
    originalContentUrl: meme.imageUrl,
    previewImageUrl: meme.previewUrl || meme.imageUrl,
    ...(quickReply ? { quickReply } : {}),
  };
}

export interface ResolveOptions {
  now?: Date;
  random?: () => number;
  historyStore?: DailyHistoryStore;
}

function getMemeKey(meme: MemeItem): string {
  return meme.id || meme.imageUrl;
}

/**
 * Resolve a LINE text message event into a reply message, or null for silent ignore.
 */
export async function resolveReplyMessage(
  event: LineTextMessageEvent,
  getMemes: () => Promise<MemeItem[]>,
  options: ResolveOptions = {}
): Promise<LineReplyMessage | null> {
  const command = extractCommand(event.message.text, event.source.type);
  if (!command) {
    return null;
  }

  const quickReply = buildQuickReply(event.source.type);

  if (command === "指令") {
    return {
      type: "text",
      text: HELP_TEXT,
      quickReply,
    };
  }

  const memes = await getMemes();
  if (memes.length === 0) {
    return null;
  }

  const userId = getUserIdentifier(event.source);
  const today = getTaipeiDateString(options.now);

  // 1. Action commands: 點播 (相容 點撥), 召喚, 請示 — random draw with daily 10-consecutive no-repeat
  const targetAction = ACTION_COMMAND_MAP[command];
  if (targetAction) {
    const matched = memes.filter((meme) =>
      meme.actionTypes.includes(targetAction)
    );
    if (matched.length === 0) {
      return null;
    }

    const historyKey = `${userId}:${today}`;
    const maxRecentCount = Math.min(NO_REPEAT_CONSECUTIVE - 1, matched.length - 1);
    const recentIds = options.historyStore
      ? await options.historyStore.getRecentIds(historyKey)
      : [];

    const excludeSet = new Set(
      maxRecentCount > 0 ? recentIds.slice(-maxRecentCount) : []
    );
    const eligible = matched.filter((meme) => !excludeSet.has(getMemeKey(meme)));
    const pool = eligible.length > 0 ? eligible : matched;

    const picked = pickRandom(pool, options.random);
    if (!picked) {
      return null;
    }

    if (options.historyStore && NO_REPEAT_CONSECUTIVE > 1) {
      const nextRecent = [...recentIds, getMemeKey(picked)].slice(
        -(NO_REPEAT_CONSECUTIVE - 1)
      );
      await options.historyStore.saveRecentIds(historyKey, nextRecent);
    }

    return toImageMessage(picked, quickReply);
  }

  // 2. Daily fortune: 每日一籤
  if (command === "每日一籤") {
    const index = await computeDeterministicIndex(
      `${userId}:${today}`,
      memes.length
    );
    return toImageMessage(memes[index], quickReply);
  }

  // 3. Keyword / quote matching disabled — all draws are purely random via commands
  return null;
}
