import {
  buildWelcomeMessage,
  isTextMessageEvent,
  isWelcomeEvent,
  resolveReplyMessage,
} from "./bot.ts";
import { fetchMemes } from "./csv.ts";
import { D1DailyHistoryStore } from "./history.ts";
import { replyLineMessages, verifyLineSignature } from "./line.ts";
import type {
  Env,
  LineWebhookBody,
  LineWebhookEvent,
  MemeItem,
} from "./types.ts";

async function processWebhookEvents(
  events: LineWebhookEvent[],
  env: Env,
  ctx: ExecutionContext
): Promise<void> {
  let memesPromise: Promise<MemeItem[]> | null = null;
  const getMemes = (): Promise<MemeItem[]> => {
    if (!memesPromise) {
      memesPromise = fetchMemes(env.SHEET_CSV_URL, ctx);
    }
    return memesPromise;
  };
  const historyStore = env.MEME_DB ? new D1DailyHistoryStore(env.MEME_DB) : undefined;

  await Promise.allSettled(
    events.map(async (event) => {
      try {
        if (isWelcomeEvent(event)) {
          await replyLineMessages(
            event.replyToken,
            [buildWelcomeMessage(event.source.type)],
            env.LINE_CHANNEL_ACCESS_TOKEN
          );
          return;
        }

        if (!isTextMessageEvent(event)) {
          return;
        }

        const replyMessage = await resolveReplyMessage(event, getMemes, {
          historyStore,
        });
        if (!replyMessage) {
          return;
        }

        await replyLineMessages(
          event.replyToken,
          [replyMessage],
          env.LINE_CHANNEL_ACCESS_TOKEN
        );
      } catch (error) {
        console.error("Failed to process LINE event:", error);
      }
    })
  );
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext
  ): Promise<Response> {
    const url = new URL(request.url);

    // Health check endpoint
    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return new Response("line-random-meme-bot LINE Bot is running.", {
        status: 200,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    // LINE Webhook endpoint (accepts both "/" and "/webhook")
    if (url.pathname !== "/" && url.pathname !== "/webhook") {
      return new Response("Not Found", { status: 404 });
    }

    if (request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405 });
    }

    if (
      !env.LINE_CHANNEL_SECRET ||
      !env.LINE_CHANNEL_ACCESS_TOKEN ||
      !env.SHEET_CSV_URL
    ) {
      console.error("Missing required environment variables or secrets");
      return new Response("Server configuration error", { status: 500 });
    }

    const rawBody = await request.text();
    const signature = request.headers.get("x-line-signature");

    const isValid = await verifyLineSignature(
      rawBody,
      signature,
      env.LINE_CHANNEL_SECRET
    );
    if (!isValid) {
      return new Response("Invalid signature", { status: 401 });
    }

    let body: LineWebhookBody;
    try {
      body = JSON.parse(rawBody) as LineWebhookBody;
    } catch {
      return new Response("Invalid JSON payload", { status: 400 });
    }

    const events = Array.isArray(body.events) ? body.events : [];

    // LINE Developers Console "Verify" sends an empty events array
    if (events.length === 0) {
      return new Response("OK", { status: 200 });
    }

    ctx.waitUntil(processWebhookEvents(events, env, ctx));
    return new Response("OK", { status: 200 });
  },
} satisfies ExportedHandler<Env>;
