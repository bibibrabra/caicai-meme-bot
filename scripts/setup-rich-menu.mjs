import fs from "node:fs";
import path from "node:path";

const MENU_NAME = "菜菜不吃梗梗 快速選單";
const IMAGE_PATH = path.resolve("assets/rich-menu.png");

function loadChannelAccessToken() {
  if (process.env.LINE_CHANNEL_ACCESS_TOKEN) {
    return process.env.LINE_CHANNEL_ACCESS_TOKEN.trim();
  }
  const devVarsPath = path.resolve(".dev.vars");
  if (fs.existsSync(devVarsPath)) {
    const content = fs.readFileSync(devVarsPath, "utf8");
    const match = content.match(/^LINE_CHANNEL_ACCESS_TOKEN=(.+)$/m);
    if (match) {
      return match[1].trim();
    }
  }
  throw new Error(
    "Missing LINE_CHANNEL_ACCESS_TOKEN (set env var or place it in .dev.vars)"
  );
}

async function lineFetch(url, token, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`LINE API ${url} failed: HTTP ${res.status} ${text}`);
  }
  return text ? JSON.parse(text) : {};
}

async function main() {
  const token = loadChannelAccessToken();
  const pngBuffer = fs.readFileSync(IMAGE_PATH);

  // 1. Create Rich Menu
  const created = await lineFetch(
    "https://api.line.me/v2/bot/richmenu",
    token,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        size: { width: 2500, height: 480 },
        selected: true,
        name: MENU_NAME,
        chatBarText: "🥬 梗梗快速鍵",
        areas: [
          {
            bounds: { x: 0, y: 0, width: 833, height: 480 },
            action: { type: "message", text: "點播" },
          },
          {
            bounds: { x: 833, y: 0, width: 834, height: 480 },
            action: { type: "message", text: "召喚" },
          },
          {
            bounds: { x: 1667, y: 0, width: 833, height: 480 },
            action: { type: "message", text: "請示" },
          },
        ],
      }),
    }
  );

  const richMenuId = created.richMenuId;
  console.log("Created Rich Menu:", richMenuId);

  // 2. Upload PNG image to api-data.line.me
  await lineFetch(
    `https://api-data.line.me/v2/bot/richmenu/${richMenuId}/content`,
    token,
    {
      method: "POST",
      headers: { "Content-Type": "image/png" },
      body: pngBuffer,
    }
  );
  console.log("Uploaded Rich Menu image:", IMAGE_PATH);

  // 3. Set as default Rich Menu for all users
  await lineFetch(
    `https://api.line.me/v2/bot/user/all/richmenu/${richMenuId}`,
    token,
    { method: "POST" }
  );
  console.log("Activated as Default Rich Menu for all users!");

  // 4. Clean up older Rich Menus with the same name
  const list = await lineFetch(
    "https://api.line.me/v2/bot/richmenu/list",
    token
  );
  for (const menu of list.richmenus || []) {
    if (menu.name === MENU_NAME && menu.richMenuId !== richMenuId) {
      await lineFetch(
        `https://api.line.me/v2/bot/richmenu/${menu.richMenuId}`,
        token,
        { method: "DELETE" }
      );
      console.log("Removed old Rich Menu:", menu.richMenuId);
    }
  }

  // 5. Verify active default Rich Menu
  const verified = await lineFetch(
    "https://api.line.me/v2/bot/user/all/richmenu",
    token
  );
  console.log("Verified active Default Rich Menu:", verified.richMenuId);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
