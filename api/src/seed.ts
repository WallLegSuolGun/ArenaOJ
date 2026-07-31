import { testConnection, getPool, query } from "./db.js";
import {
  PROBLEMS,
  CONTESTS,
  USERS,
  SUBMISSIONS,
  CURRENT_USER,
  TAGS,
} from "../../src/data/mockData.js";
import type { User, Problem } from "../../src/types/index.js";

/**
 * 将 mock 数据导入到 MySQL 数据库
 */
async function seed() {
  console.log("[seed] 检查数据库连接...");
  const ok = await testConnection();
  if (!ok) {
    console.error("[seed] 无法连接到 MySQL。请先启动 MySQL 并执行 `npm run migrate`。");
    process.exit(1);
  }
  const pool = getPool();

  console.log("[seed] 开始写入标签...");
  for (const tag of TAGS) {
    await pool.execute(
      "INSERT IGNORE INTO tags (name) VALUES (?)",
      [tag],
    );
  }
  const tagRows = await query<{ id: number; name: string }>("SELECT id, name FROM tags");
  const tagMap = new Map<string, number>(tagRows.map((t) => [t.name, t.id]));

  console.log("[seed] 开始写入用户...");
  await seedUser(pool, CURRENT_USER);
  for (const u of USERS) {
    await seedUser(pool, u);
  }

  console.log("[seed] 开始写入题目...");
  for (const p of PROBLEMS) {
    await seedProblem(pool, p, tagMap);
  }

  console.log("[seed] 开始写入比赛...");
  for (const c of CONTESTS) {
    await pool.execute(
      `INSERT INTO contests (id, title, description, start_time, end_time, status, type, accent_color, organizer, participants)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE title=VALUES(title)`,
      [c.id, c.title, c.description, c.startTime, c.endTime, c.status, c.type, c.accentColor, c.organizer, c.participants],
    );
    for (let i = 0; i < c.problemIds.length; i++) {
      await pool.execute(
        `INSERT IGNORE INTO contest_problems (contest_id, problem_id, display_index) VALUES (?, ?, ?)`,
        [c.id, c.problemIds[i], i],
      );
    }
  }

  console.log("[seed] 开始写入提交记录...");
  for (const s of SUBMISSIONS) {
    await pool.execute(
      `INSERT IGNORE INTO submissions (id, user_id, problem_id, contest_id, language, code, status, time, memory, passed_cases, total_cases, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [s.id, s.userId, s.problemId, s.contestId ?? null, s.language, s.code, s.status, s.time, s.memory, s.passedCases, s.totalCases, s.createdAt],
    );
  }

  console.log("[seed] 数据写入完成。");
  process.exit(0);
}

async function seedUser(pool: import("mysql2/promise").Pool, u: User) {
  await pool.execute(
    `INSERT INTO users (id, username, email, avatar, bio, rating, max_rating, title, solved_count, submission_count, ac_rate, joined_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE rating=VALUES(rating)`,
    [u.id, u.username, `${u.username}@codearena.dev`, u.avatar, u.bio, u.rating, u.maxRating, u.title ?? null, u.solvedCount, u.submissionCount, u.acRate, u.joinedAt],
  );

  for (const rh of u.ratingHistory) {
    await pool.execute(
      `INSERT INTO rating_history (user_id, contest_id, contest_name, rating, \`rank\`, date)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [u.id, rh.contestId, rh.contestName, rh.rating, rh.rank, rh.date],
    );
  }

  for (const a of u.achievements) {
    await pool.execute(
      `INSERT IGNORE INTO achievements (user_id, achievement_id, name, description, icon, color, unlocked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [u.id, a.id, a.name, a.description ?? "", a.icon, a.color, a.unlockedAt],
    );
  }

  for (const h of u.submissionHeatmap) {
    if (h.count > 0) {
      await pool.execute(
        `INSERT IGNORE INTO submission_heatmap (user_id, date, count) VALUES (?, ?, ?)`,
        [u.id, h.date, h.count],
      );
    }
  }
}

async function seedProblem(
  pool: import("mysql2/promise").Pool,
  p: Problem,
  tagMap: Map<string, number>,
) {
  await pool.execute(
    `INSERT INTO problems (id, title, title_en, difficulty, description, input_format, output_format, samples, test_cases, hint, time_limit, memory_limit, total_submissions, ac_submissions, acceptance, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE title=VALUES(title)`,
    [
      p.id, p.title, p.titleEn, p.difficulty, p.description, p.inputFormat, p.outputFormat,
      JSON.stringify(p.samples), JSON.stringify(p.testCases), p.hint ?? null,
      p.timeLimit, p.memoryLimit, p.totalSubmissions, p.acSubmissions, p.acceptance,
      Date.now(),
    ],
  );
  for (const t of p.tags) {
    const tagId = tagMap.get(t);
    if (tagId) {
      await pool.execute(
        `INSERT IGNORE INTO problem_tags (problem_id, tag_id) VALUES (?, ?)`,
        [p.id, tagId],
      );
    }
  }
}

seed();
