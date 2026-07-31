import { Router } from "express";
import { query } from "../db.js";

export const statsRouter = Router();

interface Stats {
  totalProblems: number;
  totalSubmissions: number;
  todaySubmissions: number;
  totalUsers: number;
  ongoingContests: number;
  upcomingContests: number;
  acSubmissions: number;
}

statsRouter.get("/", async (_req, res) => {
  const problemsRows = await query<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM problems",
  );
  const submissionsRows = await query<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM submissions",
  );
  const acRows = await query<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM submissions WHERE status = 'AC'",
  );
  const usersRows = await query<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM users",
  );
  const ongoingRows = await query<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM contests WHERE status = 'ongoing'",
  );
  const upcomingRows = await query<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM contests WHERE status = 'upcoming'",
  );

  // 今日提交数：created_at 是 BIGINT 毫秒时间戳
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  const todayRows = await query<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM submissions WHERE created_at >= ?",
    [todayMs],
  );

  const stats: Stats = {
    totalProblems: Number(problemsRows[0]?.cnt ?? 0),
    totalSubmissions: Number(submissionsRows[0]?.cnt ?? 0),
    todaySubmissions: Number(todayRows[0]?.cnt ?? 0),
    totalUsers: Number(usersRows[0]?.cnt ?? 0),
    ongoingContests: Number(ongoingRows[0]?.cnt ?? 0),
    upcomingContests: Number(upcomingRows[0]?.cnt ?? 0),
    acSubmissions: Number(acRows[0]?.cnt ?? 0),
  };
  res.json(stats);
});
