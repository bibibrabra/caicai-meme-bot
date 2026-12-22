export interface Env {
  LINE_CHANNEL_SECRET: string;
  LINE_CHANNEL_ACCESS_TOKEN: string;
  SHEET_CSV_URL: string;
  MEME_DB?: D1Database;
}

export interface MemeItem {
  id: string;
  actionTypes: string[];
  domain: string;
  source: string;
  quoteText: string;
  keywords: string;
  imageUrl: string;
  previewUrl: string;
}

export interface LineUserSource {
  type: "user";
  userId: string;
}

export interface LineGroupSource {
  type: "group";
  groupId: string;
  userId?: string;
}

export interface LineRoomSource {
  type: "room";
  roomId: string;
  userId?: string;
}

export type LineEventSource = LineUserSource | LineGroupSource | LineRoomSource;

export interface LineTextMessagePayload {
  type: "text";
  id: string;
  text: string;
}

export interface LineTextMessageEvent {
  type: "message";
  replyToken: string;
  source: LineEventSource;
  message: LineTextMessagePayload;
}

export interface LineWelcomeEvent {
  type: "follow" | "join";
  replyToken: string;
  source: LineEventSource;
}

export interface LineGenericEvent {
  type: string;
  replyToken?: string;
  source?: LineEventSource;
  message?: {
    type: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export type LineWebhookEvent =
  | LineTextMessageEvent
  | LineWelcomeEvent
  | LineGenericEvent;

export interface LineWebhookBody {
  destination?: string;
  events?: LineWebhookEvent[];
}

export interface LineMessageAction {
  type: "message";
  label: string;
  text: string;
}

export interface LineQuickReplyItem {
  type: "action";
  action: LineMessageAction;
}

export interface LineQuickReply {
  items: LineQuickReplyItem[];
}

export interface LineTextMessage {
  type: "text";
  text: string;
  quickReply?: LineQuickReply;
}

export interface LineImageMessage {
  type: "image";
  originalContentUrl: string;
  previewImageUrl: string;
  quickReply?: LineQuickReply;
}

export type LineReplyMessage = LineTextMessage | LineImageMessage;
