export interface DailyHistoryStore {
  getRecentIds(historyKey: string): Promise<string[]>;
  saveRecentIds(historyKey: string, recentIds: string[]): Promise<void>;
}

/**
 * Strongly consistent Cloudflare D1 store for per-user daily recent meme history.
 */
export class D1DailyHistoryStore implements DailyHistoryStore {
  private readonly db: D1Database;

  constructor(db: D1Database) {
    this.db = db;
  }

  async getRecentIds(historyKey: string): Promise<string[]> {
    try {
      const row = await this.db
        .prepare("SELECT recent_ids FROM user_daily_history WHERE history_key = ?")
        .bind(historyKey)
        .first<{ recent_ids: string }>();

      if (!row || typeof row.recent_ids !== "string") {
        return [];
      }

      const parsed = JSON.parse(row.recent_ids);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === "string")
        : [];
    } catch (error) {
      console.warn("Failed to read daily history from D1:", error);
      return [];
    }
  }

  async saveRecentIds(historyKey: string, recentIds: string[]): Promise<void> {
    try {
      await this.db
        .prepare(
          `INSERT INTO user_daily_history (history_key, recent_ids, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(history_key) DO UPDATE SET
             recent_ids = excluded.recent_ids,
             updated_at = excluded.updated_at`
        )
        .bind(historyKey, JSON.stringify(recentIds), Date.now())
        .run();
    } catch (error) {
      console.warn("Failed to save daily history to D1:", error);
    }
  }
}
