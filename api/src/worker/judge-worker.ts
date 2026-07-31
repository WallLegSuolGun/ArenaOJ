/**
 * 判题 Worker：独立进程，轮询 Pending 提交并执行真实判题
 *
 * 启动方式：tsx src/worker/judge-worker.ts
 * PM2 托管：pm2 start dist/worker/judge-worker.js --name oj-judge-worker
 *
 * 并发：单进程顺序处理（每个判题涉及容器创建/销毁，并发过高会拖垮宿主机）
 * 容错：单题判题失败会写回 RE 状态 + error_message，不会阻塞队列
 *
 * 集成：判题 AC 时同步触发
 *   - recordActivity(AC_PROBLEM)：写入用户动态
 *   - tryCheckinOnAc：若是当日打卡题则记录打卡 + 更新连续天数
 *   - checkAndGrantAchievements：检查并发放成就（first_ac/ac_10/...）
 *   这些调用均为 best-effort：失败时仅 warn，不会回滚判题结果
 */
import dotenv from "dotenv";
import { resolve } from "path";
import { query, execute } from "../db.js";
import { judgeCode, loadTestCasesFromDisk, cleanupOrphanedContainers, getActiveContainerIds, getGlobalJudgeEngine } from "../services/judge.js";
import { recordActivity } from "../services/activity.js";
import { tryCheckinOnAc } from "../services/daily.js";
import { checkAndGrantAchievements } from "../services/achievements.js";
import { updateRatingOnAc } from "../services/rating.js";
import { settleEndedContests } from "../services/contest-rating.js";
import { runAllChecks, type SubmissionContext } from "../services/anticheat.js";

dotenv.config({ path: resolve(process.cwd(), ".env") });

const POLL_INTERVAL_MS = 100; // 每 100ms 轮询一次（原 1000ms，降为 100ms 提升响应速度）
const MAX_RETRY_COUNT = 3; // 单题最多重试 3 次
const CONTEST_SETTLE_INTERVAL_MS = 60_000; // 每 60 秒扫描一次未结算的已结束比赛
let lastSettleCheckAt = 0; // 上次扫描时间戳
// 孤儿容器定时清理：每小时执行一次，安全清理 Exited 状态的非 warm pool 容器
// 安全保障：includeRunning=false（不杀运行中）+ excludeIds=warm pool 活跃容器 ID 白名单
const ORPHAN_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
let lastOrphanCleanupAt = 0;

interface PendingSubmission {
  id: string;
  user_id: string;
  problem_id: number;
  contest_id: number | null;
  language: string;
  o2_enabled: number;
  code: string;
  created_at: number;
  ip_address: string | null;
  device_fingerprint: string | null;
}

async function main() {
  console.log("[judge-worker] 启动判题 worker，轮询间隔", POLL_INTERVAL_MS, "ms");

  while (true) {
    try {
      // ============ 比赛结算轮询（独立于判题，每 60 秒检查一次） ============
      // 扫描所有已结束但未结算的比赛（仅 rating_enabled=1），逐个结算 Rating
      // 放在判题前执行，避免被长队列阻塞
      const nowMs = Date.now();
      if (nowMs - lastSettleCheckAt > CONTEST_SETTLE_INTERVAL_MS) {
        lastSettleCheckAt = nowMs;
        try {
          const settled = await settleEndedContests();
          if (settled > 0) {
            console.log(`[judge-worker] 比赛结算：${settled} 场比赛已结算 Rating`);
          }
        } catch (err) {
          console.warn("[judge-worker] 比赛结算轮询失败:", (err as Error).message);
        }
      }

      // ============ 孤儿容器定时清理（每小时一次，安全模式） ============
      // 清理因 OOM/异常退出产生的 Exited 状态判题容器，防止 docker 容器列表膨胀
      // 安全策略：
      //   1. includeRunning=false：绝不杀正在运行的容器（避免误伤活跃判题）
      //   2. excludeIds=getActiveContainerIds()：即使容器已 Exited，只要还在 warm pool Map 中，
      //      也跳过（避免在 OOM → rebuild 的窗口期误删，导致后续 exec 404）
      // 放在判题前执行，与比赛结算共用同一个 nowMs 时间戳
      if (nowMs - lastOrphanCleanupAt > ORPHAN_CLEANUP_INTERVAL_MS) {
        lastOrphanCleanupAt = nowMs;
        try {
          const activeIds = getActiveContainerIds();
          const result = cleanupOrphanedContainers({
            includeRunning: false,
            excludeIds: activeIds,
          });
          if (result.removed > 0) {
            console.log(
              `[judge-worker] 孤儿容器清理：移除 ${result.removed} 个（运行中 ${result.running}，已停止 ${result.stopped}，白名单跳过 ${result.skipped}）`,
            );
          }
        } catch (err) {
          console.warn("[judge-worker] 孤儿容器清理失败:", (err as Error).message);
        }
      }

      // 捞取一个 Pending 提交（FOR UPDATE SKIP LOCKED 支持多 worker 并发）
      const rows = await query<PendingSubmission & Record<string, unknown>>(
        `SELECT id, user_id, problem_id, contest_id, language, o2_enabled, code, created_at, ip_address, device_fingerprint
         FROM submissions
         WHERE status = 'Pending'
         ORDER BY created_at ASC
         LIMIT 1`,
      );

      if (rows.length === 0) {
        await sleep(POLL_INTERVAL_MS);
        continue;
      }

      const sub = rows[0];
      console.log(`[judge-worker] 拉取提交 ${sub.id} (problem=${sub.problem_id}, lang=${sub.language})`);

      // 标记为 Judging
      await execute(
        `UPDATE submissions SET status = 'Judging' WHERE id = ? AND status = 'Pending'`,
        [sub.id],
      );

      try {
        // 读取题目限制与 SPJ 配置
        const problems = await query<Record<string, unknown>>(
          `SELECT time_limit, memory_limit, spj_enabled, spj_checker FROM problems WHERE id = ?`,
          [sub.problem_id],
        );
        if (problems.length === 0) {
          throw new Error(`题目 ${sub.problem_id} 不存在`);
        }
        const timeLimit = Number(problems[0].time_limit) || 1000;
        const memoryLimit = Number(problems[0].memory_limit) || 256;
        const spjEnabled = Number(problems[0].spj_enabled) === 1;
        const spjChecker = problems[0].spj_checker ? String(problems[0].spj_checker) : undefined;
        // 判题引擎：读取全局站点配置（管理员在站点设置中统一配置）
        const judgeEngine = (await getGlobalJudgeEngine()) as "docker" | "local_sandbox" | "wasm";

        // 从磁盘读取测试数据
        const testCases = loadTestCasesFromDisk(sub.problem_id);
        if (testCases.length === 0) {
          throw new Error(`题目 ${sub.problem_id} 没有测试数据文件`);
        }

        // 执行判题
        const result = await judgeCode({
          submissionId: sub.id,
          problemId: sub.problem_id,
          userId: sub.user_id,
          language: sub.language,
          code: String(sub.code),
          timeLimit,
          memoryLimit,
          testCases,
          contestId: sub.contest_id ?? undefined,
          o2Enabled: Number(sub.o2_enabled) === 1,
          spjEnabled,
          spjChecker,
          judgeEngine,
        });

        console.log(`[judge-worker] 提交 ${sub.id} 判题完成：${result.status} (${result.passedCases}/${result.totalCases}) time=${result.time}ms mem=${result.memory}KB`);

        // 写回结果
        await execute(
          `UPDATE submissions SET
            status = ?, time = ?, memory = ?,
            passed_cases = ?, total_cases = ?,
            error_message = ?, judged_at = ?,
            cases_detail = ?
           WHERE id = ?`,
          [
            result.status,
            result.time,
            result.memory,
            result.passedCases,
            result.totalCases,
            result.errorMessage ?? null,
            Date.now(),
            // 测试点详情存为 JSON，前端展示每个点的耗时/内存/状态
            result.casesDetail ? JSON.stringify(result.casesDetail) : null,
            sub.id,
          ],
        );

        // 更新题目计数（修复原 SQL bug：加 WHERE 限制）
        await execute(
          `UPDATE problems SET total_submissions = total_submissions + 1 WHERE id = ?`,
          [sub.problem_id],
        );

        if (result.status === "AC") {
          await execute(
            `UPDATE problems SET ac_submissions = ac_submissions + 1 WHERE id = ?`,
            [sub.problem_id],
          );
        }

        // 重算题目 AC 率 —— 必须在每次提交后都重算（不仅仅是 AC 时）
        // 否则 WA/TLE/RE 提交后 total_submissions 已自增但 acceptance 仍是旧值，
        // 导致 AC Rate 看起来"不会更新"
        await execute(
          `UPDATE problems SET acceptance = ROUND(
            (SELECT COUNT(*) FROM submissions WHERE problem_id = ? AND status = 'AC') /
            NULLIF((SELECT COUNT(*) FROM submissions WHERE problem_id = ?), 0) * 100, 2
          ) WHERE id = ?`,
          [sub.problem_id, sub.problem_id, sub.problem_id],
        );

        // 更新用户统计 —— submission_count 和 ac_rate 也必须在每次提交后都重算
        // solved_count 只在 AC 时才会变化，但用 COUNT(DISTINCT) 重算是幂等的，每次都执行也无妨
        await execute(
          `UPDATE users SET solved_count = (
            SELECT COUNT(DISTINCT problem_id) FROM submissions WHERE user_id = ? AND status = 'AC'
          ), submission_count = (
            SELECT COUNT(*) FROM submissions WHERE user_id = ?
          ), ac_rate = IFNULL(ROUND(
            (SELECT COUNT(*) FROM submissions WHERE user_id = ? AND status = 'AC') /
            NULLIF((SELECT COUNT(*) FROM submissions WHERE user_id = ?), 0) * 100, 0
          ), 0) WHERE id = ?`,
          [sub.user_id, sub.user_id, sub.user_id, sub.user_id, sub.user_id],
        );

        if (result.status === "AC") {

          // ============ Rating 更新（best-effort，失败不回滚） ============
          // 必须在其他 best-effort 调用之前，因为成就检查可能依赖最新 rating
          // 仅首次 AC 此题时奖励，重复 AC 不会刷分
          try {
            const gain = await updateRatingOnAc(
              sub.user_id,
              sub.problem_id,
              sub.id,
              Number(sub.created_at),
            );
            if (gain > 0) {
              console.log(
                `[judge-worker] 用户 ${sub.user_id} Rating +${gain} (首次 AC 题目 ${sub.problem_id})`,
              );
            }
          } catch (err) {
            console.warn(`[judge-worker] Rating 更新失败 (sub=${sub.id}):`, (err as Error).message);
          }

          // ============ 社区/打卡/成就 集成（best-effort，失败不回滚） ============
          // 1. 记录 AC 动态（写入 activities 表，供关注者/自己查看动态流）
          try {
            await recordActivity(sub.user_id, "AC_PROBLEM", String(sub.problem_id), {
              submissionId: sub.id,
              language: sub.language,
              time: result.time,
            });
          } catch (err) {
            console.warn(`[judge-worker] 记录 AC 动态失败 (sub=${sub.id}):`, (err as Error).message);
          }

          // 2. 每日打卡检查：若此题正是今日 daily challenge，则记录打卡 + 更新连续天数
          try {
            await tryCheckinOnAc(sub.user_id, sub.problem_id, sub.id);
          } catch (err) {
            console.warn(`[judge-worker] 每日打卡检查失败 (sub=${sub.id}):`, (err as Error).message);
          }

          // 3. 成就自动发放：检查 first_ac / ac_10 / ac_50 / ac_100 / ac_500 等
          //    idempotent：已发放的不会重复
          try {
            const granted = await checkAndGrantAchievements(sub.user_id);
            if (granted.length > 0) {
              console.log(`[judge-worker] 用户 ${sub.user_id} 解锁成就：${granted.join(", ")}`);
            }
          } catch (err) {
            console.warn(`[judge-worker] 成就检查失败 (sub=${sub.id}):`, (err as Error).message);
          }
        }

        // ============ 防作弊检测（best-effort，失败不回滚） ============
        // 比赛提交：由 contests.anticheat_enabled 控制（关闭则跳过全部检测）
        // 练习提交：由 site_config.practice_ai_detection 控制（detectAiGenerated 内部检查）
        //          - 仅触发 AI 检测（detectAiGenerated），其他模块自行检查 ctx.contestId
        //          - 关闭时跳过 AI 检测，节省 DeepSeek API 成本
        try {
          let shouldRun = true;
          if (sub.contest_id != null) {
            const anticheatRows = await query<{ anticheat_enabled: number }>(
              "SELECT anticheat_enabled FROM contests WHERE id = ?",
              [sub.contest_id],
            );
            shouldRun = anticheatRows.length === 0
              || Number(anticheatRows[0].anticheat_enabled ?? 1) === 1;
          }
          if (shouldRun) {
            const ctx: SubmissionContext = {
              submissionId: sub.id,
              contestId: sub.contest_id ?? null,
              userId: sub.user_id,
              problemId: sub.problem_id,
              language: sub.language,
              code: String(sub.code),
              ipAddress: sub.ip_address ?? null,
              deviceFingerprint: sub.device_fingerprint ?? null,
              status: result.status,
              time: result.time,
              memory: result.memory,
              passedCases: result.passedCases,
              totalCases: result.totalCases,
              createdAt: Number(sub.created_at),
            };
            // 防作弊检测改为后台执行，不阻塞判题主循环
            // 多个提交的检测并行进行，DeepSeek 调用有内部并发限制（最多 5 个）
            runAllChecks(ctx).catch((err) => {
              console.warn(`[judge-worker] 防作弊检测失败 (sub=${sub.id}):`, (err as Error).message);
            });
          }
        } catch (err) {
          console.warn(`[judge-worker] 防作弊检测失败 (sub=${sub.id}):`, (err as Error).message);
        }
      } catch (e) {
        // 判题异常：写回 RE 状态 + 错误信息
        console.error(`[judge-worker] 提交 ${sub.id} 判题失败：`, (e as Error).message);
        await execute(
          `UPDATE submissions SET
            status = 'RE', error_message = ?, judged_at = ?
           WHERE id = ?`,
          [`判题 worker 异常：${(e as Error).message}`.slice(0, 2000), Date.now(), sub.id],
        );
      }
    } catch (e) {
      console.error("[judge-worker] 轮询异常：", (e as Error).message);
      await sleep(POLL_INTERVAL_MS * 3);
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// 优雅退出
process.on("SIGINT", () => {
  console.log("[judge-worker] 收到 SIGINT，退出");
  process.exit(0);
});
process.on("SIGTERM", () => {
  console.log("[judge-worker] 收到 SIGTERM，退出");
  process.exit(0);
});

main().catch((e) => {
  console.error("[judge-worker] 致命错误：", e);
  process.exit(1);
});
