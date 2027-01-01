# LINE Random Meme Bot

[English](#english) | [繁體中文](#繁體中文)

---

## English

**A self-hosted meme database that sends a random meme on demand in LINE chats.**

TypeScript bot running on Cloudflare Workers.

### Problem

Sharing memes by searching through chats or folders takes time, and random picks often repeat. This bot keeps a meme collection in a Google Sheet and sends an image whenever someone asks for one.

### Features

- Direct messages accept commands such as `點播`. Group and multi-person chats require a `/` or `／` prefix.
- `點播` (also `點撥`), `召喚`, and `請示` return a random image from the matching category. With D1, a user gets 10 consecutive non-repeating draws per Taipei day when the category has enough images.
- `每日一籤` returns the same image to the same user throughout one Taipei day.
- `指令`, adding the bot as a friend, and inviting it to a group return a short introduction with quick reply buttons.
- The sheet is read as CSV and cached for 5 minutes. Only active rows with HTTPS image URLs are used.

### Architecture

```text
LINE chat
   │ signed webhook POST /webhook
   ▼
Cloudflare Worker (src/index.ts)
   ├── verifies x-line-signature (src/line.ts)
   ├── reads published Google Sheet CSV, cached 5 min (src/csv.ts)
   ├── selects an image (src/bot.ts)
   ├── stores recent draws in Cloudflare D1 (src/history.ts)
   └── replies via LINE Messaging API (src/line.ts)
          └── image URL → Cloudflare R2 or another HTTPS host
```

The Worker itself only needs the image URLs; there is no R2 binding.

### Demo

<a href="docs/demo-product.mp4"><img src="docs/demo-product.gif" alt="Product demo: tap the Random Picture button in a LINE group chat and the bot replies with a random animated image"></a>

A 28-second product-intro animation for people who do not read code. In a made-up LINE group, "Weekend Crew", someone taps the floating **Random Picture** button, and the bot replies with a random animated image. Two more taps each bring a different random animated image. [Watch the product video](docs/demo-product.mp4).

All screens, names, and images are fictional samples. The animated images are short clips generated for this demo: a goat on a cliff, a seal on a beach, and a wave splashing a rock. They show no people, text, or logos, and no outside footage is used. The chat screen is an illustration, not the real LINE interface, and no logos are used.

### Quick start

Requires Node.js 22.18 or later, a LINE Official Account, and a Cloudflare account.

```bash
git clone https://github.com/bibibrabra/line-random-meme-bot.git
cd line-random-meme-bot
npm ci
cp wrangler.example.toml wrangler.toml
cp .dev.vars.example .dev.vars
# Fill in wrangler.toml and .dev.vars, then:
npx wrangler d1 migrations apply MEME_DB --local
npm run typecheck
npm test
npm run dev
```

See the [step-by-step setup guide](docs/SETUP.md#english) for the complete process.

### Configuration and LINE settings

| Variable | Purpose | Local | Production |
|---|---|---|---|
| `LINE_CHANNEL_SECRET` | Verify webhook signatures | `.dev.vars` | `npx wrangler secret put LINE_CHANNEL_SECRET` |
| `LINE_CHANNEL_ACCESS_TOKEN` | Send replies and manage rich menus | `.dev.vars` | `npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN` |
| `SHEET_CSV_URL` | Published Google Sheet CSV | `wrangler.toml` `[vars]` | `wrangler.toml` `[vars]`, uploaded by `npm run deploy` |
| `MEME_DB` | D1 binding | `wrangler.toml` | `wrangler.toml` |

`wrangler.toml`, `.dev.vars`, and `.env` are ignored by Git. Only the empty or placeholder templates are committed.

1. Create a LINE Official Account in [LINE Official Account Manager](https://manager.line.biz/) and enable the Messaging API. Messaging API channels can no longer be created directly in the Developers Console.
2. In the [LINE Developers Console](https://developers.line.biz/console/), select your provider and Messaging API channel.
   - **Basic settings**: **Channel ID** and **Channel secret**. Getting the secret requires channel Admin permissions. This bot does not use the Channel ID.
   - **Messaging API**: issue a **Long-lived channel access token**. The bot reads a fixed token and does not refresh expiring tokens. LINE recommends shorter-lived tokens for general use.
3. Deploy, then set the webhook under **Messaging API → Webhook settings → Webhook URL**: click **Edit**, enter `https://<your-worker>.<your-worker-subdomain>.workers.dev/webhook`, click **Update**, click **Verify**, and enable **Use webhook**. The Worker also accepts POST requests on `/`.
4. In LINE Official Account Manager, open **Settings → Response settings**. Enable **Webhooks** and disable **Greeting messages** and **Auto-reply messages**, because this bot sends its own welcome message and answers commands. You can still reply manually to users in chat; manual chat can work alongside webhooks.
5. Leave **Webhook redelivery** (Messaging API tab) disabled. This bot does not deduplicate `webhookEventId`, so a duplicate event can send another image or welcome message.

Create D1 with `npx wrangler d1 create <database-name>`, apply `migrations/0001_init.sql`, upload images to a public R2 bucket or another HTTPS host, and publish the Google Sheet tab as CSV. The [setup guide](docs/SETUP.md#english) lists each command.

### Security and privacy

- Webhook requests must carry a valid HMAC-SHA256 `x-line-signature`. Invalid signatures return 401; missing configuration returns 500.
- D1 stores a LINE user ID (or group/room ID), the Taipei date, and the most recent image IDs. Old rows are not deleted automatically. Remove them periodically if you want to limit retention.
- Unmatched message text is not stored.
- Anyone with a published CSV URL or a public image URL can read that content. Do not publish private information there.
- Load only images you have the right to use.
- If a LINE credential leaks, revoke or reissue it in the LINE Developers Console and update the Worker secret.

### License

MIT License. See [LICENSE](LICENSE).

---

## 繁體中文

**自建梗圖資料庫，在 LINE 聊天中隨點隨回一張隨機梗圖。**

以 TypeScript 撰寫、執行於 Cloudflare Workers 的 LINE 機器人。

### 解決的問題

從聊天紀錄或資料夾找梗圖很花時間，隨機抽圖也容易重複。這個機器人用 Google Sheet 管理梗圖，使用者下指令就能收到一張梗圖。

### 功能

- 一對一私訊可直接輸入 `點播` 等指令；群組與多人聊天室須加上 `/` 或 `／`。
- `點播`（相容 `點撥`）、`召喚`、`請示` 會從對應分類隨機抽圖。設定 D1 後，若分類內圖片足夠，同一使用者在台北時間的同一天內連續 10 張不會重複。
- `每日一籤` 會讓同一使用者在台北時間的同一天收到相同圖片。
- 輸入 `指令`、加入好友或將機器人邀請進群組時，會回傳簡短說明與快速回覆按鈕。
- 以 CSV 讀取試算表並快取 5 分鐘，只使用已啟用且圖片為 HTTPS 網址的資料。

### 架構

架構與上方英文版的圖相同：LINE 將簽章過的 Webhook 傳到 Cloudflare Worker，Worker 驗證簽章後讀取 Google Sheet CSV，透過 D1 記錄抽圖歷史，再呼叫 LINE Messaging API 回傳圖片。圖片可放在 Cloudflare R2 或其他 HTTPS 主機；Worker 只使用圖片網址，不需要 R2 binding。

### 示範

<a href="docs/demo-product.mp4"><img src="docs/demo-product.gif" alt="產品介紹動畫：在 LINE 群組聊天室點一下 Random Picture 按鈕，機器人隨機回傳一張動態圖片"></a>

這是一支 28 秒的產品介紹動畫，給不看程式碼的人了解用途。在虛構的 LINE 群組「Weekend Crew 週末小隊」中，有人點一下懸浮的 **Random Picture** 按鈕，機器人就隨機回傳一張動態圖片；再點兩次，每次都會換一張不同的隨機動態圖片。[觀看產品影片](docs/demo-product.mp4)。

所有畫面、名稱與圖片都是虛構範例。動態圖片是為這支示範生成的短片：懸崖上的山羊、沙灘上的海豹、拍打岩石的海浪。畫面中沒有人物、文字或商標，也沒有使用外部影片素材。聊天畫面是示意圖，並非 LINE 真實介面，也沒有使用任何商標。

### 快速開始

需要 Node.js 22.18 以上、LINE 官方帳號與 Cloudflare 帳號。

```bash
git clone https://github.com/bibibrabra/line-random-meme-bot.git
cd line-random-meme-bot
npm ci
cp wrangler.example.toml wrangler.toml
cp .dev.vars.example .dev.vars
# 填寫 wrangler.toml 與 .dev.vars 後執行：
npx wrangler d1 migrations apply MEME_DB --local
npm run typecheck
npm test
npm run dev
```

完整流程請見[逐步設定指南](docs/SETUP.md#繁體中文)。

### 設定與 LINE 後台

| 變數 | 用途 | 本機 | 正式環境 |
|---|---|---|---|
| `LINE_CHANNEL_SECRET` | 驗證 Webhook 簽章 | `.dev.vars` | `npx wrangler secret put LINE_CHANNEL_SECRET` |
| `LINE_CHANNEL_ACCESS_TOKEN` | 回覆訊息與管理圖文選單 | `.dev.vars` | `npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN` |
| `SHEET_CSV_URL` | 已發布的 Google Sheet CSV | `wrangler.toml` 的 `[vars]` | `wrangler.toml` 的 `[vars]`，執行 `npm run deploy` 時上傳 |
| `MEME_DB` | D1 繫結 | `wrangler.toml` | `wrangler.toml` |

Git 會忽略 `wrangler.toml`、`.dev.vars` 與 `.env`，版本控制中只有空白或使用預留值的範本。

1. 在 [LINE Official Account Manager](https://manager.line.biz/) 建立 LINE 官方帳號並啟用 Messaging API。現在已無法直接從 LINE Developers Console 建立 Messaging API 頻道。
2. 登入 [LINE Developers Console](https://developers.line.biz/console/)，選擇 Provider 與 Messaging API 頻道。
   - **Basic settings**：可查看 **Channel ID** 與 **Channel secret**。取得 Channel secret 需要該頻道的 Admin 權限。本機器人不會使用 Channel ID。
   - **Messaging API**：發行 **Long-lived channel access token**（長期頻道存取權杖）。本機器人使用固定權杖，不會自動更新有期限的權杖；LINE 一般建議使用較短期的權杖。
3. 部署後，到 **Messaging API → Webhook settings → Webhook URL**，點選 **Edit**，輸入 `https://<your-worker>.<your-worker-subdomain>.workers.dev/webhook`，點選 **Update**，再點選 **Verify**，並開啟 **Use webhook**。Worker 也接受傳到 `/` 的 POST 請求。
4. 在 LINE Official Account Manager 開啟 **Settings → Response settings**（設定 → 回應設定），開啟 **Webhooks**，並關閉 **Greeting messages**（歡迎訊息）與 **Auto-reply messages**（自動回應訊息），因為機器人會自行傳送歡迎訊息並回應指令。若需要人工回覆，聊天功能可以與 Webhook 同時開啟。
5. 建議維持關閉 **Messaging API** 分頁的 **Webhook redelivery**。本機器人不會依 `webhookEventId` 去除重複事件，重複事件可能導致再傳送一次圖片或歡迎訊息。

資料庫以 `npx wrangler d1 create <database-name>` 建立，再套用 `migrations/0001_init.sql`。圖片上傳到公開的 R2 bucket 或其他 HTTPS 主機，並將 Google Sheet 的工作表發布為 CSV。每個指令都列在[設定指南](docs/SETUP.md#繁體中文)中。

### 資安與隱私

- Webhook 請求必須帶有有效的 HMAC-SHA256 `x-line-signature`。簽章無效會回傳 401，缺少設定會回傳 500。
- D1 會儲存 LINE 使用者 ID（或群組／聊天室 ID）、台北日期與最近抽到的圖片 ID。舊資料不會自動刪除，如需縮短保存時間，請定期清理。
- 本機器人不會儲存未符合指令的訊息內容。
- 知道已發布 CSV 網址或公開圖片網址的人都能讀取內容，請勿在其中放私人資訊。
- 請只使用你有權使用的圖片。
- 若 LINE 憑證外洩，請到 LINE Developers Console 撤銷或重新發行，並更新 Worker secret。

### 授權

MIT 授權。詳見 [LICENSE](LICENSE)。
