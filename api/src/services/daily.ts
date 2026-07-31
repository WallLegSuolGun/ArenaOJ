/**
 * 每日打卡题服务
 * - 优先使用管理员在 daily_challenges 表中指定的题目
 * - 若当日未指定，则按"日期种子"从可见题目中选一道（保证同一天返回同一题）
 */
import { query, execute } from "../db.js";
import type { Problem } from "../../../src/types/index.js";

type ProblemRow = Problem & Record<string, unknown>;

function todayStr(): string {
  // 用本地日期 YYYY-MM-DD
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function dateFromStr(s: string): Date {
  // 将 YYYY-MM-DD 解释为本地日期午夜
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function diffDays(a: Date, b: Date): number {
  const ms = a.getTime() - b.getTime();
  return Math.floor(ms / 86400000);
}

/**
 * 获取今日打卡题（含当前用户打卡状态）
 */
export async function getDailyChallengeStatus(userId?: string): Promise<{
  date: string;
  problemId: number;
  problem?: Problem;
  checkedIn: boolean;
}> {
  const date = todayStr();

  // 1. 管理员显式指定
  let problemId: number | null = null;
  const dailyRows = await query<{ problem_id: number }>(
    "SELECT problem_id FROM daily_challenges WHERE date = ?",
    [date],
  );
  if (dailyRows.length > 0) {
    problemId = Number(dailyRows[0].problem_id);
  } else {
    // 2. 回退：按日期种子从可见题目中选一道
    const allRows = await query<ProblemRow>(
      "SELECT id FROM problems WHERE is_hidden = 0 ORDER BY id ASC",
    );
    if (allRows.length > 0) {
      // 用日期字符串生成稳定 hash
      let hash = 0;
      for (let i = 0; i < date.length; i++) {
        hash = ((hash << 5) - hash + date.charCodeAt(i)) | 0;
      }
      problemId = Number(allRows[Math.abs(hash) % allRows.length].id);
    }
  }
  if (problemId === null) {
    return { date, problemId: 0, checkedIn: false };
  }

  // 加载题目详情
  const probRows = await query<ProblemRow>("SELECT * FROM problems WHERE id = ?", [problemId]);
  const problem = probRows.length > 0 ? mapProblemRow(probRows[0]) : undefined;

  // 检查当前用户是否已打卡
  let checkedIn = false;
  if (userId) {
    const ciRows = await query<{ user_id: string }>(
      "SELECT user_id FROM daily_checkins WHERE user_id = ? AND date = ?",
      [userId, date],
    );
    checkedIn = ciRows.length > 0;
  }
  return { date, problemId, problem, checkedIn };
}

/**
 * 检查提交是否构成打卡（提交为 AC 且为今日打卡题）
 * 由 judge-worker 在判题成功后调用
 */
export async function tryCheckinOnAc(
  userId: string,
  problemId: number,
  submissionId: string,
): Promise<boolean> {
  const date = todayStr();
  const dailyRows = await query<{ problem_id: number }>(
    "SELECT problem_id FROM daily_challenges WHERE date = ?",
    [date],
  );
  let targetProblemId: number | null = null;
  if (dailyRows.length > 0) {
    targetProblemId = Number(dailyRows[0].problem_id);
  } else {
    // 用同样的算法回退
    const status = await getDailyChallengeStatus(userId);
    targetProblemId = status.problemId;
  }
  if (targetProblemId !== problemId) return false;

  // 检查是否已打卡（幂等：已打卡则不重复）
  const existing = await query<{ user_id: string }>(
    "SELECT user_id FROM daily_checkins WHERE user_id = ? AND date = ?",
    [userId, date],
  );
  if (existing.length > 0) return false;

  await execute(
    "INSERT IGNORE INTO daily_checkins (user_id, date, problem_id, submission_id, created_at) VALUES (?, ?, ?, ?, ?)",
    [userId, date, problemId, submissionId, Date.now()],
  );
  // 更新连续打卡天数 + 总打卡天数
  // 连续打卡：若昨天有打卡记录，则 streak+1；否则 streak=1
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;
  const yRows = await query<{ user_id: string }>(
    "SELECT user_id FROM daily_checkins WHERE user_id = ? AND date = ?",
    [userId, yStr],
  );
  const userRows = await query<{ streak_days: number }>(
    "SELECT streak_days FROM users WHERE id = ?",
    [userId],
  );
  const newStreak = yRows.length > 0 ? Number(userRows[0]?.streak_days ?? 0) + 1 : 1;
  await execute(
    "UPDATE users SET streak_days = ?, total_checkins = total_checkins + 1 WHERE id = ?",
    [newStreak, userId],
  );
  return true;
}

/**
 * 后台任务：获取最近 N 天的打卡情况（用于打卡日历）
 */
export async function getCheckinCalendar(userId: string, days = 90): Promise<{ date: string; checkedIn: boolean }[]> {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - (days - 1));
  const startStr = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(start.getDate()).padStart(2, "0")}`;
  const rows = await query<{ date: string }>(
    "SELECT date FROM daily_checkins WHERE user_id = ? AND date >= ? ORDER BY date ASC",
    [userId, startStr],
  );
  const set = new Set(rows.map((r) => r.date));
  const result: { date: string; checkedIn: boolean }[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    result.push({ date: ds, checkedIn: set.has(ds) });
  }
  return result;
}

function mapProblemRow(row: ProblemRow): Problem {
  return {
    id: Number(row.id),
    title: String(row.title),
    titleEn: String(row.title_en),
    difficulty: row.difficulty as Problem["difficulty"],
    tags: [],
    description: String(row.description),
    inputFormat: String(row.input_format ?? ""),
    outputFormat: String(row.output_format ?? ""),
    samples: typeof row.samples === "string" ? JSON.parse(row.samples as string) : row.samples,
    testCases: typeof row.test_cases === "string" ? JSON.parse(row.test_cases as string) : row.test_cases,
    timeLimit: Number(row.time_limit),
    memoryLimit: Number(row.memory_limit),
    acceptance: Number(row.acceptance),
    totalSubmissions: Number(row.total_submissions),
    acSubmissions: Number(row.ac_submissions),
    hint: row.hint ? String(row.hint) : undefined,
    isHidden: Number(row.is_hidden) === 1,
    avgRating: row.avg_rating !== undefined ? Number(row.avg_rating) : 0,
    ratingCount: row.rating_count !== undefined ? Number(row.rating_count) : 0,
  };
}
