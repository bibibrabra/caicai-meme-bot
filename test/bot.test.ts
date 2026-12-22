import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildQuickReply,
  buildWelcomeMessage,
  computeDeterministicIndex,
  extractCommand,
  getTaipeiDateString,
  HELP_TEXT,
  isWelcomeEvent,
  resolveReplyMessage,
} from "../src/bot.ts";
import { isValidHttpsUrl, parseCsv, parseMemesFromCsv } from "../src/csv.ts";
import type { DailyHistoryStore } from "../src/history.ts";
import worker from "../src/index.ts";
import { computeLineSignature, verifyLineSignature } from "../src/line.ts";
import type { Env, LineTextMessageEvent, MemeItem } from "../src/types.ts";

const SAMPLE_CSV = [
  "id,action_type,domain,source,quote_text,keywords,image_url,preview_url,active",
  'TW001,"點播,召喚,請示",台灣新聞,時事,哈密瓜有一個哈味,"哈密瓜, 哈味, 經典採訪, 迷因, 爆笑",https://pub-example.r2.dev/hawei.png,https://pub-example.r2.dev/hawei-preview.png,TRUE',
  'TW002,"點播,召喚,請示",台灣新聞,時事,天氣熱,"天氣熱, 崩潰",,,FALSE',
  'TW003,"點播, 召喚",台灣新聞,時事,"記者問：""你有近視嗎？""","眼鏡妹, 近視, Glasses",https://pub-example.r2.dev/glasses.jpg,,true',
  'TW004,"請示",迷因,網路,不安全網址測試,"http測試",http://insecure.example.com/a.jpg,,TRUE',
  'TW005,"請示",迷因,網路,請示專屬台詞,"求籤, 占卜, Oracle",https://pub-example.r2.dev/oracle.png,invalid-url,True',
].join("\r\n");

describe("CSV parser & filtering", () => {
  it("parses RFC 4180 CSV with quoted commas, escaped quotes, CRLF, and BOM", () => {
    const rows = parseCsv("\uFEFF" + SAMPLE_CSV);
    assert.equal(rows.length, 6);
    assert.equal(rows[1][1], "點播,召喚,請示");
    assert.equal(rows[1][5], "哈密瓜, 哈味, 經典採訪, 迷因, 爆笑");
    assert.equal(rows[3][4], '記者問："你有近視嗎？"');
  });

  it("filters active=TRUE (case-insensitive) with valid https:// image_url and falls back preview_url", () => {
    const memes = parseMemesFromCsv(SAMPLE_CSV);
    assert.equal(memes.length, 3);
    assert.deepEqual(
      memes.map((m) => m.id),
      ["TW001", "TW003", "TW005"]
    );

    assert.deepEqual(memes[0].actionTypes, ["點播", "召喚", "請示"]);
    assert.equal(memes[0].previewUrl, "https://pub-example.r2.dev/hawei-preview.png");

    // Empty preview_url falls back to image_url
    assert.deepEqual(memes[1].actionTypes, ["點播", "召喚"]);
    assert.equal(memes[1].previewUrl, "https://pub-example.r2.dev/glasses.jpg");

    // Invalid preview_url falls back to image_url
    assert.equal(memes[2].previewUrl, "https://pub-example.r2.dev/oracle.png");
  });

  it("validates https URLs strictly", () => {
    assert.equal(isValidHttpsUrl("https://example.com/a.png"), true);
    assert.equal(isValidHttpsUrl("http://example.com/a.png"), false);
    assert.equal(isValidHttpsUrl("not-a-url"), false);
    assert.equal(isValidHttpsUrl(""), false);
  });
});

describe("LINE signature verification (Web Crypto HMAC-SHA256)", () => {
  const secret = "test-channel-secret-123";
  const body = JSON.stringify({ destination: "Udeadbeef", events: [] });

  it("accepts a valid HMAC-SHA256 Base64 signature", async () => {
    const sig = await computeLineSignature(body, secret);
    assert.equal(await verifyLineSignature(body, sig, secret), true);
  });

  it("rejects tampered body, wrong secret, invalid base64, or missing header", async () => {
    const sig = await computeLineSignature(body, secret);
    assert.equal(await verifyLineSignature(body + " ", sig, secret), false);
    assert.equal(await verifyLineSignature(body, sig, "wrong-secret"), false);
    assert.equal(await verifyLineSignature(body, "!!!not-base64!!!", secret), false);
    assert.equal(await verifyLineSignature(body, null, secret), false);
  });
});

describe("DM vs group/room trigger rules", () => {
  it("parses DM text directly", () => {
    assert.equal(extractCommand("  點播  ", "user"), "點播");
    assert.equal(extractCommand("哈味", "user"), "哈味");
    assert.equal(extractCommand("   ", "user"), null);
  });

  it("requires / or ／ prefix in group and room", () => {
    assert.equal(extractCommand("點播", "group"), null);
    assert.equal(extractCommand("點播", "room"), null);
    assert.equal(extractCommand("/點播", "group"), "點播");
    assert.equal(extractCommand("／召喚", "group"), "召喚");
    assert.equal(extractCommand("/ 請示 ", "room"), "請示");
    assert.equal(extractCommand("/", "group"), null);
    assert.equal(extractCommand("／  ", "room"), null);
  });
});

describe("Bot command logic", () => {
  const memes: MemeItem[] = parseMemesFromCsv(SAMPLE_CSV);
  const getMemes = async () => memes;

  const makeEvent = (
    text: string,
    source: LineTextMessageEvent["source"] = { type: "user", userId: "U001" }
  ): LineTextMessageEvent => ({
    type: "message",
    replyToken: "reply-token-1",
    source,
    message: { type: "text", id: "msg-1", text },
  });

  it("handles 點播 and compatible alias 點撥", async () => {
    const res1 = await resolveReplyMessage(makeEvent("點播"), getMemes, {
      random: () => 0,
    });
    const res2 = await resolveReplyMessage(makeEvent("點撥"), getMemes, {
      random: () => 0.99,
    });

    assert.equal(res1?.type, "image");
    assert.equal(res1.originalContentUrl, "https://pub-example.r2.dev/hawei.png");
    assert.equal(res2?.type, "image");
    assert.equal(res2.originalContentUrl, "https://pub-example.r2.dev/glasses.jpg");
    assert.equal(res2.previewImageUrl, "https://pub-example.r2.dev/glasses.jpg");
  });

  it("handles 請示 and group prefix /請示", async () => {
    const res = await resolveReplyMessage(
      makeEvent("/請示", { type: "group", groupId: "G001", userId: "U001" }),
      getMemes,
      { random: () => 0.99 }
    );
    assert.equal(res?.type, "image");
    assert.equal(res.originalContentUrl, "https://pub-example.r2.dev/oracle.png");

    // Without prefix in group -> silent
    const silent = await resolveReplyMessage(
      makeEvent("請示", { type: "group", groupId: "G001", userId: "U001" }),
      getMemes
    );
    assert.equal(silent, null);
  });

  it("handles 每日一籤 deterministically per userId + Taipei date", async () => {
    // 2026-11-30T15:59:00Z = 2026-11-30 23:59:00 Asia/Taipei
    assert.equal(getTaipeiDateString(new Date("2026-11-30T15:59:00Z")), "2026-11-30");
    // 2026-11-30T16:00:00Z = 2026-12-01 00:00:00 Asia/Taipei
    assert.equal(getTaipeiDateString(new Date("2026-11-30T16:00:00Z")), "2026-12-01");

    const day1Morning = new Date("2026-11-30T01:00:00Z");
    const day1Night = new Date("2026-11-30T15:30:00Z");

    const draw1 = await resolveReplyMessage(makeEvent("每日一籤"), getMemes, {
      now: day1Morning,
    });
    const draw2 = await resolveReplyMessage(makeEvent("每日一籤"), getMemes, {
      now: day1Night,
    });
    assert.deepEqual(draw1, draw2);
    assert.equal(draw1?.type, "image");

    const idx1 = await computeDeterministicIndex("U001:2026-11-30", memes.length);
    assert.equal(draw1.originalContentUrl, memes[idx1].imageUrl);
  });

  it("handles 指令 help text with Quick Reply without fetching CSV", async () => {
    let fetched = false;
    const res = await resolveReplyMessage(makeEvent("指令"), async () => {
      fetched = true;
      return memes;
    });
    assert.equal(fetched, false);
    assert.deepEqual(res, {
      type: "text",
      text: HELP_TEXT,
      quickReply: buildQuickReply("user"),
    });
    assert.equal(
      HELP_TEXT,
      "🥬 梗梗吸取東西方精華，營養多汁淬煉而成，請依據當下靈感選擇：點播、召喚、請示，梗梗即將浮現 😶‍🌫️"
    );
  });

  it("handles follow and join welcome events with Quick Reply", () => {
    const followEvent = {
      type: "follow" as const,
      replyToken: "rt-follow",
      source: { type: "user" as const, userId: "U001" },
    };
    const joinEvent = {
      type: "join" as const,
      replyToken: "rt-join",
      source: { type: "group" as const, groupId: "G001" },
    };

    assert.equal(isWelcomeEvent(followEvent), true);
    assert.equal(isWelcomeEvent(joinEvent), true);

    const dmWelcome = buildWelcomeMessage(followEvent.source.type);
    assert.deepEqual(dmWelcome, {
      type: "text",
      text: HELP_TEXT,
      quickReply: buildQuickReply("user"),
    });

    const groupWelcome = buildWelcomeMessage(joinEvent.source.type);
    assert.deepEqual(groupWelcome, {
      type: "text",
      text: HELP_TEXT,
      quickReply: buildQuickReply("group"),
    });
  });

  it("attaches DM and group-prefixed Quick Reply buttons on replies", async () => {
    const dmRes = await resolveReplyMessage(makeEvent("點播"), getMemes, {
      random: () => 0,
    });
    assert.equal(dmRes?.type, "image");
    assert.deepEqual(
      dmRes.quickReply?.items.map((item) => item.action.label),
      ["點播 ☁️", "召喚 ❄️", "請示 🌕"]
    );
    assert.deepEqual(
      dmRes.quickReply?.items.map((item) => item.action.text),
      ["點播", "召喚", "請示"]
    );

    const groupRes = await resolveReplyMessage(
      makeEvent("/召喚", { type: "group", groupId: "G001", userId: "U001" }),
      getMemes,
      { random: () => 0 }
    );
    assert.equal(groupRes?.type, "image");
    assert.deepEqual(
      groupRes.quickReply?.items.map((item) => item.action.label),
      ["點播 ☁️", "召喚 ❄️", "請示 🌕"]
    );
    assert.deepEqual(
      groupRes.quickReply?.items.map((item) => item.action.text),
      ["/點播", "/召喚", "/請示"]
    );
  });

  it("ignores arbitrary keywords and quote text so all draws stay random", async () => {
    const byKeyword = await resolveReplyMessage(makeEvent("glasses"), getMemes, {
      random: () => 0,
    });
    assert.equal(byKeyword, null);

    const byQuote = await resolveReplyMessage(makeEvent("哈密瓜"), getMemes, {
      random: () => 0,
    });
    assert.equal(byQuote, null);

    const noMatch = await resolveReplyMessage(makeEvent("完全不存在的關鍵字xyz"), getMemes);
    assert.equal(noMatch, null);
  });

  it("guarantees 10 consecutive non-repeating draws per user per Taipei day", async () => {
    const bigPool: MemeItem[] = Array.from({ length: 15 }, (_, i) => ({
      id: `M${String(i + 1).padStart(2, "0")}`,
      actionTypes: ["點播", "召喚", "請示"],
      domain: "測試",
      source: "測試",
      quoteText: `台詞${i + 1}`,
      keywords: `關鍵字${i + 1}`,
      imageUrl: `https://pub-example.r2.dev/M${String(i + 1).padStart(2, "0")}.jpg`,
      previewUrl: `https://pub-example.r2.dev/M${String(i + 1).padStart(2, "0")}.jpg`,
    }));

    const storeData = new Map<string, string[]>();
    const historyStore: DailyHistoryStore = {
      async getRecentIds(key) {
        return storeData.get(key) ?? [];
      },
      async saveRecentIds(key, ids) {
        storeData.set(key, ids);
      },
    };

    const day1 = new Date("2026-11-30T04:00:00Z"); // Taipei 2026-11-30 12:00
    const day2 = new Date("2026-11-30T16:05:00Z"); // Taipei 2026-12-01 00:05
    const cmds = ["點播", "召喚", "請示"];

    // Draw 10 times consecutively with random=0 (always picks first eligible)
    const first10: string[] = [];
    for (let i = 0; i < 10; i++) {
      const res = await resolveReplyMessage(
        makeEvent(cmds[i % cmds.length]),
        async () => bigPool,
        { now: day1, random: () => 0, historyStore }
      );
      assert.equal(res?.type, "image");
      first10.push(res.originalContentUrl);
    }

    // All 10 consecutive draws must be completely unique
    assert.equal(new Set(first10).size, 10);

    // On draw #11, the 1st meme is finally eligible to repeat
    const draw11 = await resolveReplyMessage(
      makeEvent("點播"),
      async () => bigPool,
      { now: day1, random: () => 0, historyStore }
    );
    assert.equal(draw11?.type, "image");
    assert.equal(draw11.originalContentUrl, first10[0]);

    // A different user on the same day starts fresh independently
    const otherUserDraw = await resolveReplyMessage(
      makeEvent("點播", { type: "user", userId: "U999" }),
      async () => bigPool,
      { now: day1, random: () => 0, historyStore }
    );
    assert.equal(otherUserDraw?.type, "image");
    assert.equal(otherUserDraw.originalContentUrl, bigPool[0].imageUrl);

    // Next Taipei day starts fresh for U001
    const nextDayDraw = await resolveReplyMessage(
      makeEvent("點播"),
      async () => bigPool,
      { now: day2, random: () => 0, historyStore }
    );
    assert.equal(nextDayDraw?.type, "image");
    assert.equal(nextDayDraw.originalContentUrl, bigPool[0].imageUrl);
  });
});

describe("Worker HTTP handler", () => {
  const env: Env = {
    LINE_CHANNEL_SECRET: "secret-abc",
    LINE_CHANNEL_ACCESS_TOKEN: "token-xyz",
    SHEET_CSV_URL: "https://example.com/sheet.csv",
  };
  const ctx = {
    waitUntil: () => {},
    passThroughOnException: () => {},
    props: {},
  } as unknown as ExecutionContext;

  it("returns 200 on GET / health check", async () => {
    const res = await worker.fetch(new Request("https://bot.workers.dev/"), env, ctx);
    assert.equal(res.status, 200);
  });

  it("returns 401 when x-line-signature is invalid", async () => {
    const req = new Request("https://bot.workers.dev/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-line-signature": "invalid" },
      body: JSON.stringify({ events: [] }),
    });
    const res = await worker.fetch(req, env, ctx);
    assert.equal(res.status, 401);
  });

  it("returns 200 OK when LINE Verify sends empty events with valid signature", async () => {
    const body = JSON.stringify({ destination: "U123456", events: [] });
    const sig = await computeLineSignature(body, env.LINE_CHANNEL_SECRET);
    const req = new Request("https://bot.workers.dev/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-line-signature": sig },
      body,
    });
    const res = await worker.fetch(req, env, ctx);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), "OK");
  });
});
