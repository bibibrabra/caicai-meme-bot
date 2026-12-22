import type { LineReplyMessage } from "./types.ts";

const LINE_REPLY_API_URL = "https://api.line.me/v2/bot/message/reply";
const encoder = new TextEncoder();

function base64ToUint8Array(base64: string): Uint8Array | null {
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Compute LINE webhook x-line-signature (HMAC-SHA256 + Base64) using Web Crypto API.
 */
export async function computeLineSignature(
  rawBody: string,
  channelSecret: string
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(channelSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signatureBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(rawBody)
  );

  return uint8ArrayToBase64(new Uint8Array(signatureBuffer));
}

/**
 * Verify LINE webhook x-line-signature using Web Crypto API (constant-time HMAC-SHA256 verify).
 */
export async function verifyLineSignature(
  rawBody: string,
  signatureHeader: string | null,
  channelSecret: string
): Promise<boolean> {
  if (!signatureHeader || !channelSecret) {
    return false;
  }

  const signatureBytes = base64ToUint8Array(signatureHeader.trim());
  if (!signatureBytes) {
    return false;
  }

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(channelSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );

  return crypto.subtle.verify(
    "HMAC",
    key,
    signatureBytes,
    encoder.encode(rawBody)
  );
}

/**
 * Send reply messages via LINE Messaging Reply API.
 */
export async function replyLineMessages(
  replyToken: string,
  messages: LineReplyMessage[],
  channelAccessToken: string
): Promise<void> {
  const response = await fetch(LINE_REPLY_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${channelAccessToken}`,
    },
    body: JSON.stringify({
      replyToken,
      messages,
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => "");
    throw new Error(
      `LINE Reply API error: HTTP ${response.status} ${response.statusText} ${errorBody}`.trim()
    );
  }
}
