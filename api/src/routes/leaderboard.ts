import { Router } from "express";
import { query } from "../db.js";
import type { LeaderboardEntry } from "../../../src/types/index.js";
import { parsePaging, paginate, type PaginatedResult } from "../lib/pagination.js";

export const leaderboardRouter = Router();

leaderboardRouter.get("/", async (req, res) => {
  const isPaged = req.query.page !== undefined;
  const rows = await query<LeaderboardEntry & Record<string, unknown>>(
    "SELECT id, username, avatar, rating, max_rating, solved_count, ac_rate, title FROM users ORDER BY rating DESC",
  );
  const result: LeaderboardEntry[] = rows.map((row, i) => ({
    rank: i + 1,
    username: String(row.username),
    avatar: String(row.avatar),
    rating: Number(row.rating),
    maxRating: Number(row.max_rating),
    solved: Number(row.solved_count),
    acRate: Number(row.ac_rate),
    trend: "same" as const,
    trendValue: 0,
    title: row.title ? String(row.title) : undefined,
  }));
  if (!isPaged) {
    res.json(result);
    return;
  }
  const p = parsePaging(req, 20);
  res.json(paginate(result, p) as PaginatedResult<LeaderboardEntry>);
});
