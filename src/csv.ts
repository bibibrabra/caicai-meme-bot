import type { MemeItem } from "./types.ts";

const CACHE_TTL_SECONDS = 300; // 5 minutes

/**
 * RFC 4180 compliant CSV parser.
 * Properly handles quoted fields with commas, escaped quotes (""),
 * embedded newlines, CRLF/LF line endings, and UTF-8 BOM.
 */
export function parseCsv(input: string): string[][] {
  const text = input.startsWith("\uFEFF") ? input.slice(1) : input;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") {
        i++;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  // Push final row unless the file ended cleanly with a trailing newline
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

export function isValidHttpsUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed.toLowerCase().startsWith("https://")) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

export function parseMemesFromCsv(csvText: string): MemeItem[] {
  const rows = parseCsv(csvText);
  if (rows.length < 2) {
    return [];
  }

  const headers = rows[0].map((header) => header.trim().toLowerCase());
  const indexOf = (name: string): number => headers.indexOf(name);

  const idIdx = indexOf("id");
  const actionTypeIdx = indexOf("action_type");
  const domainIdx = indexOf("domain");
  const sourceIdx = indexOf("source");
  const quoteTextIdx = indexOf("quote_text");
  const keywordsIdx = indexOf("keywords");
  const imageUrlIdx = indexOf("image_url");
  const previewUrlIdx =
    indexOf("preview_url") !== -1
      ? indexOf("preview_url")
      : indexOf("preview_image_url");
  const activeIdx = indexOf("active");

  if (imageUrlIdx === -1 || activeIdx === -1) {
    return [];
  }

  const getCell = (row: string[], idx: number): string =>
    idx >= 0 && idx < row.length ? row[idx].trim() : "";

  const memes: MemeItem[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const active = getCell(row, activeIdx).toLowerCase();
    if (active !== "true") {
      continue;
    }

    const imageUrl = getCell(row, imageUrlIdx);
    if (!isValidHttpsUrl(imageUrl)) {
      continue;
    }

    const rawPreviewUrl = getCell(row, previewUrlIdx);
    const previewUrl = isValidHttpsUrl(rawPreviewUrl) ? rawPreviewUrl : imageUrl;

    const actionTypes = getCell(row, actionTypeIdx)
      .split(/[,，]/)
      .map((item) => item.trim())
      .filter((item) => item.length > 0);

    memes.push({
      id: getCell(row, idIdx),
      actionTypes,
      domain: getCell(row, domainIdx),
      source: getCell(row, sourceIdx),
      quoteText: getCell(row, quoteTextIdx),
      keywords: getCell(row, keywordsIdx),
      imageUrl,
      previewUrl,
    });
  }

  return memes;
}

/**
 * Fetch and parse active memes from Google Sheet CSV with 5-minute Cloudflare Cache API caching.
 */
export async function fetchMemes(
  sheetCsvUrl: string,
  ctx?: ExecutionContext
): Promise<MemeItem[]> {
  const cache = typeof caches !== "undefined" ? caches.default : undefined;
  const cacheKey = new Request(sheetCsvUrl, { method: "GET" });

  if (cache) {
    try {
      const cachedResponse = await cache.match(cacheKey);
      if (cachedResponse) {
        const cachedText = await cachedResponse.text();
        return parseMemesFromCsv(cachedText);
      }
    } catch (error) {
      console.warn("Cache match failed, falling back to origin fetch:", error);
    }
  }

  const response = await fetch(sheetCsvUrl, {
    redirect: "follow",
    headers: {
      Accept: "text/csv,text/plain;q=0.9,*/*;q=0.8",
    },
  });

  if (!response.ok) {
    throw new Error(
      `Failed to fetch Google Sheet CSV: HTTP ${response.status} ${response.statusText}`
    );
  }

  const csvText = await response.text();

  if (cache) {
    // Strip upstream private/Set-Cookie headers by creating a clean cacheable Response
    const cacheableResponse = new Response(csvText, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Cache-Control": `public, max-age=${CACHE_TTL_SECONDS}`,
      },
    });

    const putPromise = cache.put(cacheKey, cacheableResponse).catch((error) => {
      console.warn("Cache put failed:", error);
    });

    if (ctx) {
      ctx.waitUntil(putPromise);
    } else {
      await putPromise;
    }
  }

  return parseMemesFromCsv(csvText);
}
