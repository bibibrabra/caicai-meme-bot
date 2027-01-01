# Setup guide / 設定指南

[English](#english) | [繁體中文](#繁體中文) | [README](../README.md)

## English

### 1. Prepare the project

Install Node.js 22.18 or later and Git. You also need a LINE account and a Cloudflare account.

```bash
git clone https://github.com/bibibrabra/line-random-meme-bot.git
cd line-random-meme-bot
npm ci
cp wrangler.example.toml wrangler.toml
cp .dev.vars.example .dev.vars
npx wrangler login
```

If Wrangler asks you to register a `workers.dev` subdomain, register one in the Cloudflare dashboard.

### 2. Create a LINE Official Account and enable the Messaging API

1. Sign in to [LINE Official Account Manager](https://manager.line.biz/) and create a LINE Official Account.
2. Enable the Messaging API for that account in LINE Official Account Manager.
3. Select or create a provider. A provider cannot be changed after it is assigned, so choose carefully. User IDs differ between providers.
4. Sign in to the [LINE Developers Console](https://developers.line.biz/console/), select the provider, and open the Messaging API channel.

See LINE's [Get started with the Messaging API](https://developers.line.biz/en/docs/messaging-api/getting-started/).

### 3. Get the LINE credentials

- **Basic settings → Channel ID**: identifies the channel. This bot does not need it.
- **Basic settings → Channel secret**: copy it into `LINE_CHANNEL_SECRET` in `.dev.vars`. You need Admin permissions on the channel.
- **Messaging API → Long-lived channel access token**: issue one and copy it into `LINE_CHANNEL_ACCESS_TOKEN` in `.dev.vars`. Only one long-lived token can be active per channel; reissuing it invalidates the previous one. See [Channel access token](https://developers.line.biz/en/docs/basics/channel-access-token/).

Use `.dev.vars` for local Wrangler development. `.env.example` lists the same variables for tools that use `.env`; Wrangler uses either `.dev.vars` or `.env`, not both.

### 4. Upload images to R2

1. Create a bucket in the Cloudflare dashboard under **R2**, or run:

   ```bash
   npx wrangler r2 bucket create my-meme-images
   npx wrangler r2 bucket dev-url enable my-meme-images
   npx wrangler r2 bucket dev-url get my-meme-images
   ```

   Cloudflare may ask you to enable R2 on the account first. A custom domain is preferable for production traffic; LINE only needs a public HTTPS URL.
2. Upload a JPEG or PNG image. LINE accepts JPEG and PNG for image messages, up to 10 MB for the original image and 1 MB for the preview.

   ```bash
   npx wrangler r2 object put my-meme-images/M001.png --file ./memes/M001.png --content-type image/png --remote
   ```

3. Open the resulting URL, for example `https://your-R2-bucket.r2.dev/M001.png` with your own bucket host, in a browser to confirm it is public.

The Worker reads image URLs from the sheet, so no R2 binding is required. Cloudflare account IDs are not required in this configuration; Wrangler uses the account you logged in with.

### 5. Create the Google Sheet

1. Create a Google Sheet with this header row. `image_url` and `active` are required; the other columns are optional.

   | id | action_type | image_url | preview_url | active |
   |---|---|---|---|---|
   | M001 | 點播,召喚,請示 | https://your-R2-bucket.r2.dev/M001.png | | TRUE |

2. Add at least 10 unique images per category to get 10 consecutive draws without repeats. Separate multiple categories with commas inside the same cell. Leave `preview_url` empty to reuse `image_url`, or provide a smaller preview. Set `active` to `FALSE` to hide a row.
3. In Google Sheets, choose **File → Share → Publish to web**, select the specific sheet, choose **Comma-separated values (.csv)**, and publish it. Publishing one sheet avoids exposing other tabs.
4. Copy the CSV URL into `SHEET_CSV_URL` under `[vars]` in `wrangler.toml`. Later edits to the sheet can take up to 5 minutes to appear because of caching, in addition to any delay from Google.

### 6. Create and migrate the D1 database

```bash
npx wrangler d1 create my-meme-state
```

Edit `wrangler.toml`:

- Set `name` to the name you want for your Worker, for example `my-line-meme-bot`.
- Set `database_name` to `my-meme-state` and `database_id` to the ID printed by the command.
- Keep `binding = "MEME_DB"`.

```bash
npx wrangler d1 migrations apply MEME_DB --local
npx wrangler d1 migrations apply MEME_DB --remote
```

The migration uses `CREATE TABLE IF NOT EXISTS`, so it also works with an existing database that already has `user_daily_history`.

### 7. Test locally

```bash
npm run typecheck
npm test
npm run dev
```

In another terminal, `curl http://localhost:8788/health` is not guaranteed: use the local URL printed by `wrangler dev` and append `/health`. The unit tests do not need real credentials.

### 8. Deploy and set production secrets

```bash
npm run deploy
npx wrangler secret put LINE_CHANNEL_SECRET
npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
```

Paste each value into the interactive prompt. Between deployment and setting the secrets, webhook requests return 500. Wrangler prints the Worker URL after deployment.

### 9. Connect the LINE webhook

1. In the LINE Developers Console, open your provider → Messaging API channel → **Messaging API**.
2. Under **Webhook settings → Webhook URL**, click **Edit**.
3. Enter the HTTPS URL from the previous step followed by `/webhook`, for example `https://<your-worker>.<your-worker-subdomain>.workers.dev/webhook`, and click **Update**.
4. Click **Verify**. It should show **Success**.
5. Enable **Use webhook**.
6. Leave **Webhook redelivery** disabled (the default). This bot does not check `webhookEventId` for duplicates.
7. To use the bot in groups, enable **Allow bot to join group chats** on the **Messaging API** tab. It is disabled by default.

See [Build a bot](https://developers.line.biz/en/docs/messaging-api/building-bot/), [Receive messages](https://developers.line.biz/en/docs/messaging-api/receiving-messages/), and [Group chats](https://developers.line.biz/en/docs/messaging-api/group-chats/).

### 10. Adjust LINE Official Account Manager

Open **Settings → Response settings**:

- **Webhooks**: on. This setting is synchronized with the LINE Developers Console.
- **Greeting messages**: off, because the bot replies to the `follow` event with its own welcome message.
- **Auto-reply messages**: off, to avoid two replies to the same command.
- **Chat** (manual replies): optional. Turn it off if only the bot should respond. Turn it on if you also want to answer users manually; manual chat and webhooks can be used together.

### 11. Test in LINE

1. Scan the QR code on the channel's **Messaging API** tab to add the account.
2. Send `指令`, `點播`, and `每日一籤`.
3. If groups are enabled, invite the account to a group and send `/點播`.
4. Use `npx wrangler tail` to view Worker logs while testing.

### 12. Optional rich menu

```bash
node scripts/setup-rich-menu.mjs
```

This script reads `LINE_CHANNEL_ACCESS_TOKEN` from the environment or `.dev.vars`, uploads `assets/rich-menu.png`, sets the menu as the default for all users, and deletes older rich menus with the same name. Edit `MENU_NAME` first if you want a different name. On macOS, `osascript -l JavaScript scripts/generate-rich-menu.jxa <absolute-output-path>` regenerates the image.

### Legacy upload script

`scripts/sync-r2.mjs` is a one-time maintenance script with a fixed list of images. **It starts by deleting objects** listed in `OLD_DUPLICATE_KEYS`. New users should upload images as described in step 4. If you adapt it, set `R2_BUCKET`, `R2_PUBLIC_BASE`, and optionally `MEME_SRC_DIR` in your shell before running `node scripts/sync-r2.mjs`. It uses the local Wrangler and, for WebP conversion, macOS `sips`.

### Existing deployment

If you maintain the deployment this repository was originally written for, keep its existing Worker `name`, D1 database, and R2 bucket in your local files. Changing the Worker name creates a separate Worker.

### Troubleshooting

| Symptom | Check |
|---|---|
| **Verify** fails or webhook returns 401 | The channel secret matches the channel, and both production secrets have been set. |
| Webhook returns 500 | Set `LINE_CHANNEL_SECRET` and `LINE_CHANNEL_ACCESS_TOKEN`, and check `SHEET_CSV_URL`. |
| No reply in a group | Enable group chats and prefix the command with `/`. |
| Bot receives messages but sends no image | Check that `active` is `TRUE`, the category matches, and the image URL is public HTTPS. Wait for the cache to expire. |
| Images repeat | Check the D1 binding and that the migration was applied to `--remote`, and check the number of images in the category. |
| Two replies arrive | Disable the Official Account's auto-reply and greeting messages. |

---

## 繁體中文

### 1. 準備專案

安裝 Node.js 22.18 以上與 Git，並準備 LINE 帳號及 Cloudflare 帳號。

```bash
git clone https://github.com/bibibrabra/line-random-meme-bot.git
cd line-random-meme-bot
npm ci
cp wrangler.example.toml wrangler.toml
cp .dev.vars.example .dev.vars
npx wrangler login
```

若 Wrangler 要求註冊 `workers.dev` 子網域，請到 Cloudflare 控制台註冊。

### 2. 建立 LINE 官方帳號並啟用 Messaging API

1. 登入 [LINE Official Account Manager](https://manager.line.biz/)，建立 LINE 官方帳號。
2. 在 LINE Official Account Manager 為該帳號啟用 Messaging API。
3. 選擇或建立 Provider。Provider 指定後無法變更，請謹慎選擇；不同 Provider 下的使用者 ID 也不同。
4. 登入 [LINE Developers Console](https://developers.line.biz/console/)，選擇 Provider，開啟 Messaging API 頻道。

請參考 LINE 的 [Get started with the Messaging API](https://developers.line.biz/en/docs/messaging-api/getting-started/)。

### 3. 取得 LINE 憑證

- **Basic settings → Channel ID**：頻道識別碼，本機器人用不到。
- **Basic settings → Channel secret**：複製到 `.dev.vars` 的 `LINE_CHANNEL_SECRET`。需要該頻道的 Admin 權限。
- **Messaging API → Long-lived channel access token**：發行後複製到 `.dev.vars` 的 `LINE_CHANNEL_ACCESS_TOKEN`。每個頻道只能有一個有效的長期權杖，重新發行會使舊權杖失效。請參考 [Channel access token](https://developers.line.biz/en/docs/basics/channel-access-token/)。

本機以 Wrangler 開發時使用 `.dev.vars`。`.env.example` 列出相同變數，供使用 `.env` 的工具參考；Wrangler 只會使用 `.dev.vars` 或 `.env` 其中一種。

### 4. 上傳圖片到 R2

1. 在 Cloudflare 控制台的 **R2** 建立 bucket，或執行：

   ```bash
   npx wrangler r2 bucket create my-meme-images
   npx wrangler r2 bucket dev-url enable my-meme-images
   npx wrangler r2 bucket dev-url get my-meme-images
   ```

   Cloudflare 可能會要求先為帳號啟用 R2。正式流量建議使用自訂網域；對 LINE 而言，只要是公開的 HTTPS 網址即可。
2. 上傳 JPEG 或 PNG 圖片。LINE 圖片訊息支援 JPEG 與 PNG，原始圖片上限 10 MB，預覽圖上限 1 MB。

   ```bash
   npx wrangler r2 object put my-meme-images/M001.png --file ./memes/M001.png --content-type image/png --remote
   ```

3. 用瀏覽器開啟圖片網址（將 `https://your-R2-bucket.r2.dev/M001.png` 換成自己的 bucket 網域），確認可以公開讀取。

Worker 從試算表讀取圖片網址，因此不需要 R2 binding。這份設定不需要填寫 Cloudflare account ID，Wrangler 會使用你登入的帳號。

### 5. 建立 Google Sheet

1. 建立 Google Sheet，第一列填入以下標題。`image_url` 與 `active` 為必填，其他欄位可省略。

   | id | action_type | image_url | preview_url | active |
   |---|---|---|---|---|
   | M001 | 點播,召喚,請示 | https://your-R2-bucket.r2.dev/M001.png | | TRUE |

2. 每個分類至少放 10 張不同圖片，才能連續抽 10 張不重複。同一格有多個分類時用逗號分隔。`preview_url` 留空會直接使用 `image_url`，也可以填入較小的預覽圖。將 `active` 設為 `FALSE` 可停用該列。
3. 在 Google Sheets 選擇 **File → Share → Publish to web**（檔案 → 共用 → 發布到網路），選擇該工作表，格式選 **Comma-separated values (.csv)**，然後發布。只發布單一工作表可避免公開其他分頁。
4. 將 CSV 網址填入 `wrangler.toml` 的 `[vars]` 中的 `SHEET_CSV_URL`。之後修改試算表時，除了 Google 本身的延遲，快取最多還可能延遲 5 分鐘。

### 6. 建立 D1 資料庫並套用 migration

```bash
npx wrangler d1 create my-meme-state
```

編輯 `wrangler.toml`：

- 將 `name` 改成你要的 Worker 名稱，例如 `my-line-meme-bot`。
- 將 `database_name` 設為 `my-meme-state`，`database_id` 設為上述指令顯示的 ID。
- 保留 `binding = "MEME_DB"`。

```bash
npx wrangler d1 migrations apply MEME_DB --local
npx wrangler d1 migrations apply MEME_DB --remote
```

migration 使用 `CREATE TABLE IF NOT EXISTS`，因此也適用於已有 `user_daily_history` 資料表的既有資料庫。

### 7. 本機測試

```bash
npm run typecheck
npm test
npm run dev
```

另開一個終端機，在 `wrangler dev` 顯示的本機網址後加上 `/health`，即可檢查服務是否運作。單元測試不需要真實憑證。

### 8. 部署並設定正式環境密鑰

```bash
npm run deploy
npx wrangler secret put LINE_CHANNEL_SECRET
npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
```

在互動提示中貼上各項數值。部署完成到設定密鑰之間，Webhook 請求會回傳 500。部署後 Wrangler 會顯示 Worker 網址。

### 9. 連接 LINE Webhook

1. 在 LINE Developers Console 開啟你的 Provider → Messaging API 頻道 → **Messaging API**。
2. 在 **Webhook settings → Webhook URL** 點選 **Edit**。
3. 輸入上一步的 HTTPS 網址並加上 `/webhook`，例如 `https://<your-worker>.<your-worker-subdomain>.workers.dev/webhook`，再點選 **Update**。
4. 點選 **Verify**，應顯示 **Success**。
5. 開啟 **Use webhook**。
6. 維持關閉 **Webhook redelivery**（預設值）。本機器人不會用 `webhookEventId` 檢查重複事件。
7. 若要在群組使用，請在 **Messaging API** 分頁開啟 **Allow bot to join group chats**，此選項預設關閉。

請參考 [Build a bot](https://developers.line.biz/en/docs/messaging-api/building-bot/)、[Receive messages](https://developers.line.biz/en/docs/messaging-api/receiving-messages/) 與 [Group chats](https://developers.line.biz/en/docs/messaging-api/group-chats/)。

### 10. 調整 LINE Official Account Manager

開啟 **Settings → Response settings**（設定 → 回應設定）：

- **Webhooks**：開啟。此設定會與 LINE Developers Console 同步。
- **Greeting messages**（歡迎訊息）：關閉，因為機器人收到 `follow` 事件時會自行傳送歡迎訊息。
- **Auto-reply messages**（自動回應訊息）：關閉，避免同一個指令收到兩次回覆。
- **Chat**（聊天，人工回覆）：選用。若只讓機器人回覆，可關閉；若也需要人工回覆使用者，可開啟，人工聊天可與 Webhook 同時使用。

### 11. 在 LINE 測試

1. 掃描頻道 **Messaging API** 分頁上的 QR code，加入官方帳號。
2. 傳送 `指令`、`點播` 與 `每日一籤`。
3. 若已開啟群組功能，將官方帳號邀請到群組並傳送 `/點播`。
4. 測試時可執行 `npx wrangler tail` 查看 Worker 日誌。

### 12. 設定圖文選單（選用）

```bash
node scripts/setup-rich-menu.mjs
```

此腳本會從環境變數或 `.dev.vars` 讀取 `LINE_CHANNEL_ACCESS_TOKEN`，上傳 `assets/rich-menu.png`，將選單設為所有使用者的預設選單，並刪除同名的舊選單。若要使用其他名稱，請先修改 `MENU_NAME`。在 macOS 上可執行 `osascript -l JavaScript scripts/generate-rich-menu.jxa <absolute-output-path>` 重新產生圖片。

### 舊版上傳腳本

`scripts/sync-r2.mjs` 是一次性的維護腳本，內含固定的圖片清單。**執行時會先刪除** `OLD_DUPLICATE_KEYS` 列出的物件。新使用者請依照步驟 4 上傳圖片。若要改用此腳本，請先在 shell 設定 `R2_BUCKET`、`R2_PUBLIC_BASE`，以及選用的 `MEME_SRC_DIR`，再執行 `node scripts/sync-r2.mjs`。腳本會使用專案內的 Wrangler，轉換 WebP 時會使用 macOS 的 `sips`。

### 既有部署

若你維護的是本專案原本對應的部署，請在本機檔案中保留原有的 Worker `name`、D1 資料庫與 R2 bucket。變更 Worker 名稱會建立另一個 Worker。

### 疑難排解

| 狀況 | 檢查項目 |
|---|---|
| **Verify** 失敗或 Webhook 回傳 401 | Channel secret 是否與頻道一致，以及兩個正式環境密鑰是否都已設定。 |
| Webhook 回傳 500 | 設定 `LINE_CHANNEL_SECRET` 與 `LINE_CHANNEL_ACCESS_TOKEN`，並檢查 `SHEET_CSV_URL`。 |
| 群組中沒有回覆 | 開啟群組加入功能，並在指令前加上 `/`。 |
| 機器人收到訊息但沒有回傳圖片 | 確認 `active` 為 `TRUE`、分類相符，且圖片網址是公開的 HTTPS 網址；也可等待快取過期。 |
| 圖片重複 | 檢查 D1 繫結、migration 是否已套用到 `--remote`，以及該分類的圖片數量。 |
| 收到兩次回覆 | 關閉官方帳號的自動回應訊息與歡迎訊息。 |
