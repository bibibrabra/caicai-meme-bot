import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BUCKET = process.env.R2_BUCKET || "your-r2-bucket";
const PUBLIC_BASE = (process.env.R2_PUBLIC_BASE || "https://your-R2-bucket.r2.dev").replace(/\/+$/, "");
const SRC_DIR = process.env.MEME_SRC_DIR || "./memes";
const ENV = {
  ...process.env,
  PATH: path.resolve("node_modules/.bin") + path.delimiter + (process.env.PATH || ""),
};

if (BUCKET === "your-r2-bucket" || PUBLIC_BASE === "https://your-R2-bucket.r2.dev") {
  throw new Error("Set R2_BUCKET and R2_PUBLIC_BASE before running this script.");
}

// Old duplicate keys on R2 (we intentionally KEEP 哈味.png and 馬斯克樂觀.png since they are not in your-r2-bucket)
const OLD_DUPLICATE_KEYS = [
  "B11 台灣新聞｜記者問眼鏡妹：你有近視嗎.jpg",
  "B15 台灣新聞｜匆匆容容游刃有餘.jpg",
  "D11 川普｜xxxx我就炸爛北京.jpg",
  "E28 哈利波特｜吃蛞蝓.gif",
  "F9 甄嬛傳｜賤人就是矯情｜第34集繁中字幕.jpg",
  "F10 甄嬛傳｜突然間頭風發作了｜第43集繁中字幕.jpg",
  "836248662_17909318250485994_7402866567443986607_n.jpg",
  "bd0773c93ecea4109104f73e8dfc3642.png",
];

// 21 images mapped to Sheet IDs
const UPLOADS = [
  { id: "TW003", file: "B11 台灣新聞｜記者問眼鏡妹：你有近視嗎.jpg", key: "TW003.jpg", mime: "image/jpeg" },
  { id: "TW007", file: "B15 台灣新聞｜匆匆容容游刃有餘.jpg", key: "TW007.jpg", mime: "image/jpeg" },
  { id: "TRUMP002", file: "D10 川普｜讚.jpg", key: "TRUMP002.jpg", mime: "image/jpeg" },
  { id: "TRUMP003", file: "D11 川普｜xxxx我就炸爛北京.jpg", key: "TRUMP003.jpg", mime: "image/jpeg" },
  { id: "HP006", file: "E14 哈利波特｜鄧不利多：Did what_ good night.jpg", key: "HP006.jpg", mime: "image/jpeg" },
  { id: "HP009", file: "E17 哈利波特｜去去武器走.jpg", key: "HP009.jpg", mime: "image/jpeg" },
  { id: "HP011", file: "E19 哈利波特｜疾疾,護法現身.jpg", key: "HP011.jpg", mime: "image/jpeg" },
  { id: "HP023", file: "時內卜咒語.png", key: "HP023.png", mime: "image/png" },
  { id: "ZH001", file: "F9 甄嬛傳｜賤人就是矯情｜第34集繁中字幕.jpg", key: "ZH001.jpg", mime: "image/jpeg" },
  { id: "ZH002", file: "F10 甄嬛傳｜突然間頭風發作了｜第43集繁中字幕.jpg", key: "ZH002.jpg", mime: "image/jpeg" },
  { id: "ZH003", file: "F11 甄嬛傳｜逆風如解意 容易莫摧殘.jpg", key: "ZH003.jpg", mime: "image/jpeg" },
  { id: "ZH004", file: "甄嬛_才回宮第二天.jpg", key: "ZH004.jpg", mime: "image/jpeg" },
  { id: "ZH006", file: "F14 甄嬛傳｜寶鵑寶鵑 我的嗓子怎麼變成這樣了｜第61集繁中字幕.jpg", key: "ZH006.jpg", mime: "image/jpeg" },
  { id: "ZH007", file: "reimg.webp", key: "ZH007.jpg", mime: "image/jpeg", convertToJpg: true },
  { id: "ZH008", file: "F16 甄嬛傳｜有今春新貢的雨前龍井｜第2集繁中字幕.jpg", key: "ZH008.jpg", mime: "image/jpeg" },
  { id: "ZH009", file: "F17 甄嬛傳｜皇上，你害的世蘭好慘啊｜第42集繁中字幕.jpg", key: "ZH009.jpg", mime: "image/jpeg" },
  { id: "ZH010", file: "F18 甄嬛傳｜華妃：阿密陀佛.jpg", key: "ZH010.jpg", mime: "image/jpeg" },
  { id: "ZH011", file: "F19 甄嬛傳｜流朱：還不夠爛，再燉燉｜第34集繁中字幕.jpg", key: "ZH011.jpg", mime: "image/jpeg" },
  { id: "HK001", file: "836248662_17909318250485994_7402866567443986607_n.jpg", key: "HK001.jpg", mime: "image/jpeg" },
  { id: "REL002", file: "bd0773c93ecea4109104f73e8dfc3642.png", key: "REL002.png", mime: "image/png" },
  { id: "REL003", file: "K9 金剛經｜一切有為法 如夢幻泡影.png", key: "REL003.png", mime: "image/png" },
];

// 1. Delete old duplicate keys on R2
console.log("Deleting old duplicate objects from R2...");
for (const key of OLD_DUPLICATE_KEYS) {
  try {
    execFileSync("npx", ["wrangler", "r2", "object", "delete", `${BUCKET}/${key}`, "--remote"], {
      env: ENV,
      stdio: "pipe",
    });
    console.log("  Deleted:", key);
  } catch (err) {
    console.warn("  Skip delete (not found or error):", key);
  }
}

// 2. Upload all 21 images
console.log("Uploading 21 images to R2...");
const uploadedUrls = {};
for (const item of UPLOADS) {
  let filePath = path.join(SRC_DIR, item.file);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing local file: ${filePath}`);
  }

  if (item.convertToJpg) {
    const tmpOut = `/tmp/${item.key}`;
    execFileSync("/usr/bin/sips", ["-s", "format", "jpeg", filePath, "--out", tmpOut], {
      stdio: "pipe",
    });
    filePath = tmpOut;
    console.log(`  Converted ${item.file} -> ${tmpOut}`);
  }

  execFileSync(
    "npx",
    [
      "wrangler",
      "r2",
      "object",
      "put",
      `${BUCKET}/${item.key}`,
      "--file",
      filePath,
      "--content-type",
      item.mime,
      "--remote",
    ],
    { env: ENV, stdio: "pipe" }
  );

  const url = `${PUBLIC_BASE}/${item.key}`;
  uploadedUrls[item.id] = url;
  console.log(`  Uploaded ${item.id} -> ${url}`);
}

// 3. Verify all 21 URLs + 2 kept URLs return HTTP 200
console.log("Verifying public R2 URLs...");
const checkList = [
  ...Object.entries(uploadedUrls),
  ["TW001", `${PUBLIC_BASE}/%E5%93%88%E5%91%B3.png`],
  ["TECH001", `${PUBLIC_BASE}/%E9%A6%AC%E6%96%AF%E5%85%8B%E6%A8%82%E8%A7%80.png`],
];

let okCount = 0;
for (const [id, url] of checkList) {
  const res = await fetch(url, { method: "HEAD" });
  if (!res.ok) {
    throw new Error(`HEAD check failed for ${id}: ${res.status} ${url}`);
  }
  okCount++;
}
console.log(`All ${okCount} public R2 URLs verified HTTP 200!`);
