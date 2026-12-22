# 菜菜不吃梗梗 — LINE Meme Bot

部署於 **Cloudflare Workers** 的 TypeScript LINE Bot，透過 Google Sheet 管理梗圖資料庫、Cloudflare R2 託管圖片、Cloudflare D1 記錄每日不重複抽圖歷史。

## 功能特色

- **Webhook 安全驗證**：使用 Web Crypto API（HMAC-SHA256 + Base64）驗證 `x-line-signature`，相容 LINE Developers Console Verify 測試。
- **觸發規則**：
  - 一對一私訊：直接輸入指令即可觸發。
  - 群組／多人聊天室：訊息須以 `/` 或 `／` 開頭（例如 `/點播`、`/召喚`、`/請示`）。
- **支援指令**：
  - `點播`（相容 `點撥`）、`召喚`、`請示`：依 `action_type` 隨機回傳梗圖，並使用 Cloudflare D1 確保每位使用者當天（台北時區）**連續 10 張不重複**。
  - `每日一籤`：依 `userId` + 台北時區日期計算 SHA-256 固定抽選每人每天專屬的一張梗圖。
  - `指令`：顯示使用說明並附上懸浮快速鍵（Quick Reply）。
- **加好友／進群組自動問候**：收到 `follow` / `join` 事件時自動發送歡迎文案與 3 顆懸浮快速鍵（`點播 ☁️`、`召喚 ❄️`、`請示 🌕`）。
- **資料來源與快取**：從公開 Google Sheet CSV 讀取（RFC 4180 解析器），以 Cloudflare Cache API 快取 5 分鐘。

## 專案結構

```text
src/
├── index.ts     # Cloudflare Worker 進入點與 Webhook 路由
├── bot.ts       # 指令路由、私訊/群組規則、每日一籤與 10 張不重複邏輯
├── csv.ts       # RFC 4180 CSV 解析器與 Cloudflare Cache API 5 分鐘快取
├── history.ts   # Cloudflare D1 每日抽圖紀錄儲存層
├── line.ts      # Web Crypto HMAC-SHA256 簽章驗證與 LINE Reply API
└── types.ts     # TypeScript 型別定義
test/
└── bot.test.ts  # 單元測試（node --test）
```

## 本機開發與部署

1. 安裝套件：
   ```bash
   npm install
   ```
2. 本機開發 Secrets：複製 `.dev.vars.example` 為 `.dev.vars` 並填入 `LINE_CHANNEL_SECRET` 與 `LINE_CHANNEL_ACCESS_TOKEN`（`.dev.vars` 已加入 `.gitignore`）。
3. 執行型別檢查與單元測試：
   ```bash
   npm run typecheck
   npm test
   ```
4. 寫入正式環境 Secrets 並部署：
   ```bash
   npx wrangler login
   npx wrangler secret put LINE_CHANNEL_SECRET
   npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
   npm run deploy
   ```
