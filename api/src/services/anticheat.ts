/**
 * 比赛防作弊服务
 *
 * 检测手段：
 *   1. IP + 设备指纹：同 IP 多账号、同账号多设备
 *   2. 代码相似度：winnowing 算法 + token 序列
 *   3. 窗口失焦：前端上报 visibilitychange 事件
 *   4. 异常规则引擎：秒切多题、提交间隔过短、AC 耗时异常
 *   5. AI 检测：预留接口（当前用启发式规则替代真实 API）
 */
import crypto from "crypto";
import { query, execute } from "../db.js";

// ============ DeepSeek 配置（从 site_config 表读取，带 30 秒缓存） ============
// 管理员可在管理面板配置，无需重启服务即可生效
// 支持的配置项：
//   deepseek_api_key        - API 密钥
//   deepseek_model          - 模型名称（deepseek-v4-flash / deepseek-v4-pro）
//   deepseek_enable_thinking - 是否开启思考（"1"=thinking enabled，"0"=thinking disabled）
interface DeepSeekConfig {
  apiKey: string;
  model: string;          // V4 模型名（deepseek-v4-flash / deepseek-v4-pro）
  enableThinking: boolean;
  configured: boolean;    // apiKey 是否非空
}

const deepSeekConfigCache: { value: DeepSeekConfig | null; expireAt: number } = {
  value: null,
  expireAt: 0,
};
const DEEPSEEK_CONFIG_CACHE_TTL_MS = 30_000; // 30 秒缓存

async function getDeepSeekConfig(): Promise<DeepSeekConfig> {
  const now = Date.now();
  if (deepSeekConfigCache.value && deepSeekConfigCache.expireAt > now) {
    return deepSeekConfigCache.value;
  }

  let apiKey = "";
  let model = "deepseek-v4-flash";
  let enableThinking = false;
  try {
    const rows = await query<{ key: string; value: string }>(
      "SELECT `key`, `value` FROM site_config WHERE `key` IN (?, ?, ?)",
      ["deepseek_api_key", "deepseek_model", "deepseek_enable_thinking"],
    );
    for (const r of rows) {
      if (r.key === "deepseek_api_key") apiKey = r.value;
      else if (r.key === "deepseek_model") model = r.value || "deepseek-v4-flash";
      else if (r.key === "deepseek_enable_thinking") enableThinking = r.value === "1";
    }
  } catch (e) {
    console.warn("[anticheat] 读取 DeepSeek 配置失败:", (e as Error).message);
  }

  // 兜底：数据库未配置时使用 .env 中的 DEEPSEEK_API_KEY
  if (!apiKey && process.env.DEEPSEEK_API_KEY) {
    apiKey = process.env.DEEPSEEK_API_KEY;
  }

  // V4: 模型名与思考模式解耦，统一通过 thinking 参数控制
  const config: DeepSeekConfig = {
    apiKey,
    model,
    enableThinking,
    configured: Boolean(apiKey),
  };
  deepSeekConfigCache.value = config;
  deepSeekConfigCache.expireAt = now + DEEPSEEK_CONFIG_CACHE_TTL_MS;
  return config;
}

// 当管理员修改配置后调用，立即清缓存
export function invalidateDeepSeekConfigCache(): void {
  deepSeekConfigCache.value = null;
  deepSeekConfigCache.expireAt = 0;
}

// ============ 练习 AI 检测开关（site_config.practice_ai_detection） ============
// '1' = 开启（默认），'0' = 关闭
// 仅影响非比赛提交；比赛提交由 contests.anticheat_enabled 控制
const practiceAiDetectionCache: { value: boolean; expireAt: number } = {
  value: true,
  expireAt: 0,
};
const PRACTICE_AI_DETECTION_CACHE_TTL_MS = 30_000;

export async function isPracticeAiDetectionEnabled(): Promise<boolean> {
  const now = Date.now();
  if (practiceAiDetectionCache.expireAt > now) {
    return practiceAiDetectionCache.value;
  }
  let enabled = true;
  try {
    const rows = await query<{ value: string }>(
      "SELECT `value` FROM site_config WHERE `key` = ?",
      ["practice_ai_detection"],
    );
    if (rows.length > 0) enabled = rows[0].value !== "0";
  } catch (e) {
    console.warn("[anticheat] 读取 practice_ai_detection 失败:", (e as Error).message);
  }
  practiceAiDetectionCache.value = enabled;
  practiceAiDetectionCache.expireAt = now + PRACTICE_AI_DETECTION_CACHE_TTL_MS;
  return enabled;
}

export function invalidatePracticeAiDetectionCache(): void {
  practiceAiDetectionCache.expireAt = 0;
}

// ============ 类型 ============
export interface SubmissionContext {
  submissionId: string;
  contestId: number | null;
  userId: string;
  problemId: number;
  language: string;
  code: string;
  ipAddress: string | null;
  deviceFingerprint: string | null;
  status: string;
  time: number;
  memory: number;
  passedCases: number;
  totalCases: number;
  createdAt: number;
}

export interface FocusEventInput {
  contestId: number;
  userId: string;
  eventType: "blur" | "focus";
  durationMs?: number | null;
  problemId?: number | null;
}

// ============ 1. IP + 设备指纹检测 ============

/**
 * 检测同 IP 多账号、同账号多设备
 * 在提交入库后异步调用
 */
export async function detectIpDeviceAnomaly(ctx: SubmissionContext): Promise<void> {
  if (!ctx.contestId) return;

  // 同 IP 不同账号检测
  if (ctx.ipAddress) {
    const sameIp = await query<{ user_id: string; username: string }>(
      `SELECT DISTINCT s.user_id, u.username
       FROM submissions s INNER JOIN users u ON s.user_id = u.id
       WHERE s.contest_id = ? AND s.ip_address = ? AND s.user_id != ?
       LIMIT 10`,
      [ctx.contestId, ctx.ipAddress, ctx.userId],
    );
    if (sameIp.length > 0) {
      const others = sameIp.map((r) => r.username).join(", ");
      await logCheating({
        contestId: ctx.contestId,
        userId: ctx.userId,
        type: "same_ip",
        severity: sameIp.length >= 2 ? "serious" : "warning",
        message: `同 IP (${ctx.ipAddress}) 检测到 ${sameIp.length} 个其他账号提交: ${others}`,
        evidence: { ip: ctx.ipAddress, otherUsers: sameIp },
        submissionId: ctx.submissionId,
      });
    }
  }

  // 同账号多设备检测
  if (ctx.deviceFingerprint) {
    const otherDevices = await query<{ device_fingerprint: string; count: number }>(
      `SELECT device_fingerprint, COUNT(*) AS count
       FROM submissions
       WHERE contest_id = ? AND user_id = ? AND device_fingerprint IS NOT NULL AND device_fingerprint != ?
       GROUP BY device_fingerprint LIMIT 10`,
      [ctx.contestId, ctx.userId, ctx.deviceFingerprint],
    );
    if (otherDevices.length > 0) {
      await logCheating({
        contestId: ctx.contestId,
        userId: ctx.userId,
        type: "multi_device",
        severity: "warning",
        message: `同账号检测到 ${otherDevices.length} 个不同设备指纹提交`,
        evidence: { fingerprints: otherDevices },
        submissionId: ctx.submissionId,
      });
    }
  }
}

// ============ 2. 代码相似度检测 ============

/**
 * 简易 tokenizer：将代码转换为 token 序列
 * 移除注释、字符串字面量、空白，保留标识符和关键字
 */
function tokenize(code: string, language: string): string[] {
  let cleaned = code;
  // 移除块注释 /* */ 和行注释 //
  cleaned = cleaned.replace(/\/\*[\s\S]*?\*\//g, " ");
  cleaned = cleaned.replace(/\/\/[^\n]*/g, " ");
  cleaned = cleaned.replace(/#[^\n]*/g, " "); // Python 注释
  // 移除字符串字面量
  cleaned = cleaned.replace(/"(?:[^"\\]|\\.)*"/g, " STR ");
  cleaned = cleaned.replace(/'(?:[^'\\]|\\.)*'/g, " STR ");
  cleaned = cleaned.replace(/`(?:[^`\\]|\\.)*`/g, " STR ");
  // 按 token 切分（标识符、数字、运算符）
  const tokens = cleaned.match(/[a-zA-Z_]\w*|\d+|[{}()\[\];,.<>+\-*/%=&|^!~?:@#]/g) ?? [];
  // 标准化变量名：将非关键字标识符统一替换为 ID
  const keywords = new Set([
    "int", "long", "short", "char", "void", "float", "double", "bool", "auto", "const", "static",
    "if", "else", "for", "while", "do", "switch", "case", "break", "continue", "return", "goto",
    "struct", "class", "public", "private", "protected", "namespace", "using", "template", "typename",
    "vector", "string", "map", "set", "pair", "queue", "stack", "size", "push", "pop", "front", "back",
    "begin", "end", "first", "second", "include", "define", "typedef", "sizeof", "new", "delete",
    "def", "lambda", "import", "from", "as", "in", "not", "and", "or", "is", "None", "True", "False",
    "print", "input", "range", "len", "append", "split", "join", "map", "filter", "sorted",
    "public", "static", "void", "main", "System", "out", "println", "Scanner",
    "function", "var", "let", "const", "console", "log", "require", "module", "exports",
  ]);
  return tokens.map((t) => (keywords.has(t) ? t : "ID"));
}

/**
 * winnowing 算法：从 token 序列生成指纹集合
 * k=4 (4-gram), w=4 (窗口大小)
 */
function winnowing(tokens: string[], k = 4, w = 4): number[] {
  if (tokens.length < k) return [];
  // 生成 k-gram 哈希
  const hashes: number[] = [];
  for (let i = 0; i <= tokens.length - k; i++) {
    const gram = tokens.slice(i, i + k).join(" ");
    hashes.push(hashString(gram));
  }
  if (hashes.length === 0) return [];
  // 在窗口 w 内取最小值
  const fingerprints: number[] = [];
  let lastMin = -1;
  for (let i = 0; i <= hashes.length - w; i++) {
    let minIdx = i;
    for (let j = i + 1; j < i + w; j++) {
      if (hashes[j] < hashes[minIdx]) minIdx = j;
    }
    if (minIdx !== lastMin) {
      fingerprints.push(hashes[minIdx]);
      lastMin = minIdx;
    }
  }
  return fingerprints;
}

function hashString(s: string): number {
  return crypto.createHash("md5").update(s).digest().readUInt32LE(0);
}

/**
 * 计算两个指纹集合的 Jaccard 相似度
 */
function jaccardSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersection = 0;
  for (const x of setA) if (setB.has(x)) intersection++;
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * 为提交生成代码指纹并存库
 */
export async function generateAndStoreFingerprint(ctx: SubmissionContext): Promise<void> {
  try {
    const tokens = tokenize(ctx.code, ctx.language);
    const hashes = winnowing(tokens);
    const hashStr = hashes.length > 0
      ? crypto.createHash("md5").update(hashes.join(",")).digest("hex")
      : crypto.createHash("md5").update(ctx.code).digest("hex");
    await execute(
      `INSERT INTO submission_fingerprints (submission_id, language, fingerprint_hash, winnowing_hashes, code_length, token_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE fingerprint_hash = VALUES(fingerprint_hash)`,
      [ctx.submissionId, ctx.language, hashStr, JSON.stringify(hashes), ctx.code.length, tokens.length, Date.now()],
    );
  } catch (e) {
    console.error("[anticheat] fingerprint 生成失败:", (e as Error).message);
  }
}

/**
 * 与同比赛同语言的其他提交比对相似度
 * 阈值：0.6 触发 warning，0.8 触发 serious
 */
export async function detectCodeSimilarity(ctx: SubmissionContext): Promise<void> {
  if (!ctx.contestId) return;
  try {
    // 查询同比赛同语言的最近提交指纹
    const others = await query<{ submission_id: string; winnowing_hashes: string; fingerprint_hash: string }>(
      `SELECT f.submission_id, f.winnowing_hashes, f.fingerprint_hash
       FROM submission_fingerprints f
       INNER JOIN submissions s ON f.submission_id = s.id
       WHERE s.contest_id = ? AND s.user_id != ? AND f.language = ?
       LIMIT 200`,
      [ctx.contestId, ctx.userId, ctx.language],
    );
    if (others.length === 0) return;

    // 当前提交的指纹
    const myRows = await query<{ winnowing_hashes: string }>(
      "SELECT winnowing_hashes FROM submission_fingerprints WHERE submission_id = ?",
      [ctx.submissionId],
    );
    if (myRows.length === 0) return;
    const myHashes: number[] = JSON.parse(myRows[0].winnowing_hashes);
    if (myHashes.length === 0) return;

    // 逐个比对
    let maxSim = 0;
    let maxSub: string | null = null;
    for (const other of others) {
      const otherHashes: number[] = JSON.parse(other.winnowing_hashes);
      const sim = jaccardSimilarity(myHashes, otherHashes);
      if (sim > maxSim) {
        maxSim = sim;
        maxSub = other.submission_id;
      }
    }

    if (maxSim >= 0.6) {
      await logCheating({
        contestId: ctx.contestId,
        userId: ctx.userId,
        type: "code_similarity",
        severity: maxSim >= 0.8 ? "serious" : "warning",
        message: `代码相似度 ${(maxSim * 100).toFixed(1)}% (与提交 ${maxSub})`,
        evidence: { similarity: maxSim, comparedWith: maxSub },
        submissionId: ctx.submissionId,
      });
    }
  } catch (e) {
    console.error("[anticheat] 相似度检测失败:", (e as Error).message);
  }
}

// ============ 3. 窗口失焦检测 ============

/**
 * 记录失焦/获焦事件
 */
export async function recordFocusEvent(ev: FocusEventInput): Promise<void> {
  await execute(
    `INSERT INTO contest_focus_events (contest_id, user_id, event_type, duration_ms, problem_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [ev.contestId, ev.userId, ev.eventType, ev.durationMs ?? null, ev.problemId ?? null, Date.now()],
  );

  // 累计失焦次数超过阈值时生成警报
  if (ev.eventType === "blur") {
    const stats = await query<{ cnt: number; total_ms: number }>(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(duration_ms), 0) AS total_ms
       FROM contest_focus_events
       WHERE contest_id = ? AND user_id = ? AND event_type = 'blur'
       AND created_at > (SELECT COALESCE(MAX(start_time), 0) FROM contests WHERE id = ?)`,
      [ev.contestId, ev.userId, ev.contestId],
    );
    const blurCount = stats[0]?.cnt ?? 0;
    const totalMs = stats[0]?.total_ms ?? 0;
    // 失焦超过 5 次或累计超过 60 秒
    if (blurCount >= 5 || totalMs >= 60000) {
      const existing = await query<{ id: number }>(
        `SELECT id FROM contest_cheating_logs
         WHERE contest_id = ? AND user_id = ? AND type = 'focus_loss' AND status = 'pending'
         AND created_at > ? LIMIT 1`,
        [ev.contestId, ev.userId, Date.now() - 60000], // 1 分钟内不重复
      );
      if (existing.length === 0) {
        await logCheating({
          contestId: ev.contestId,
          userId: ev.userId,
          type: "focus_loss",
          severity: blurCount >= 10 || totalMs >= 180000 ? "serious" : "warning",
          message: `比赛期间窗口失焦 ${blurCount} 次，累计 ${Math.floor(totalMs / 1000)} 秒`,
          evidence: { blurCount, totalMs },
        });
      }
    }
  }
}

// ============ 4. 异常行为规则引擎 ============

/**
 * 异常行为检测：
 *   - 秒切多题：5 分钟内 AC 3 题以上
 *   - 提交间隔过短：连续提交间隔 < 10 秒
 *   - AC 耗时异常：高难度题 AC 耗时 < 30 秒
 */
export async function detectAbnormalPattern(ctx: SubmissionContext): Promise<void> {
  if (!ctx.contestId || ctx.status !== "AC") return;

  // 秒切多题：最近 5 分钟内 AC 题数
  const recentAcs = await query<{ cnt: number; problems: string }>(
    `SELECT COUNT(DISTINCT problem_id) AS cnt, GROUP_CONCAT(DISTINCT problem_id) AS problems
     FROM submissions
     WHERE contest_id = ? AND user_id = ? AND status = 'AC'
     AND created_at >= ?`,
    [ctx.contestId, ctx.userId, ctx.createdAt - 5 * 60 * 1000],
  );
  const recentCount = recentAcs[0]?.cnt ?? 0;
  if (recentCount >= 3) {
    await logCheating({
      contestId: ctx.contestId,
      userId: ctx.userId,
      type: "abnormal_pattern",
      severity: recentCount >= 5 ? "serious" : "warning",
      message: `5 分钟内 AC ${recentCount} 题（秒切多题嫌疑）`,
      evidence: { recentAcCount: recentCount, problems: recentAcs[0]?.problems },
      submissionId: ctx.submissionId,
    });
  }

  // 提交间隔过短：最近 30 秒提交次数
  const recentSubs = await query<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM submissions
     WHERE contest_id = ? AND user_id = ? AND created_at >= ?`,
    [ctx.contestId, ctx.userId, ctx.createdAt - 30 * 1000],
  );
  const subCount = recentSubs[0]?.cnt ?? 0;
  if (subCount >= 10) {
    await logCheating({
      contestId: ctx.contestId,
      userId: ctx.userId,
      type: "abnormal_pattern",
      severity: "warning",
      message: `30 秒内提交 ${subCount} 次（频率异常）`,
      evidence: { recentSubmissionCount: subCount },
      submissionId: ctx.submissionId,
    });
  }

  // AC 耗时异常：首次 AC 时间 < 30 秒且题目难度高
  const problemInfo = await query<{ difficulty: string }>(
    "SELECT difficulty FROM problems WHERE id = ?",
    [ctx.problemId],
  );
  const difficulty = problemInfo[0]?.difficulty;
  const hardDifficulties = ["Hard", "Expert"];
  if (difficulty && hardDifficulties.includes(difficulty)) {
    // 查询比赛开始时间
    const contestInfo = await query<{ start_time: number }>(
      "SELECT start_time FROM contests WHERE id = ?",
      [ctx.contestId],
    );
    const startTime = contestInfo[0]?.start_time;
    if (startTime && ctx.createdAt - startTime < 30 * 1000) {
      await logCheating({
        contestId: ctx.contestId,
        userId: ctx.userId,
        type: "abnormal_pattern",
        severity: "serious",
        message: `高难度题 ${difficulty} 在比赛开始 30 秒内 AC`,
        evidence: { difficulty, acLatency: ctx.createdAt - startTime },
        submissionId: ctx.submissionId,
      });
    }
  }
}

// ============ 5. AI 检测（双层：启发式预筛 + DeepSeek 二次判断） ============

/**
 * AI 代码检测（双层架构）
 *
 * 第一层：启发式规则预筛（零成本，快速过滤）
 *   - 注释密度异常高（> 25%）
 *   - 变量名过于规范（全用 camelCase/snake_case 且无缩写）
 *   - 代码结构过于工整（每行长度方差小）
 *   - 包含典型 AI 生成标记（如 "Here is"、"I hope this helps"）
 *
 * 第二层：DeepSeek LLM 评判（仅对启发式 score >= 50 的嫌疑代码调用）
 *   - 用 LLM 深度分析代码特征，结果覆盖启发式分数
 *   - 失败时降级使用启发式结果（保守策略，仍触发警报）
 */

interface DeepSeekResult {
  ai_probability: number;
  confidence: "high" | "medium" | "low";
  reasons: string[];
  indicators?: {
    comment_density?: string;
    naming_style?: string;
    structure?: string;
    ai_markers?: string[];
    // 深层分析维度（借鉴"AI代码痕迹深度鉴别专家"框架）
    ast_symmetry?: string;        // AST 逻辑结构对称性
    template_fingerprint?: string; // 算法模板指纹匹配度
    comment_intent?: string;       // 注释意图性深度
    style_consistency?: string;    // 风格突变的逻辑自洽性
    deep_evidence?: string[];      // 高置信度深层证据点
  };
}

/**
 * 调用 DeepSeek API 对代码进行 AI 生成检测
 * API 兼容 OpenAI 格式，价格极低（约 $0.14/M tokens）
 *
 * 使用 function calling（tools）而非让模型直接输出文本 JSON：
 *   - 模型通过 tool_call 结构化返回，避免 markdown 包裹/解释性前言
 *   - 工具参数 schema 强制类型约束，结果更稳定可解析
 *
 * @returns 检测结果；调用失败返回 null（由调用方降级处理）
 */

// ============ DeepSeek 并发限制器 ============
// 多个比赛选手同时提交嫌疑代码时，并行调用 DeepSeek 但限制最大并发数
// 避免短时间内大量请求触发 API 限流（429）或打爆额度
const DEEPSEEK_MAX_CONCURRENCY = 5;
let deepseekRunningCount = 0;
const deepseekWaitQueue: Array<() => void> = [];

function acquireDeepSeekSlot(): Promise<void> {
  if (deepseekRunningCount < DEEPSEEK_MAX_CONCURRENCY) {
    deepseekRunningCount++;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    deepseekWaitQueue.push(() => {
      deepseekRunningCount++;
      resolve();
    });
  });
}

function releaseDeepSeekSlot(): void {
  deepseekRunningCount--;
  const next = deepseekWaitQueue.shift();
  if (next) {
    // 下一任务已在 acquireDeepSeekSlot 中排队等待，这里直接唤醒
    next();
  }
}

export async function detectAiViaDeepSeek(code: string, language: string): Promise<DeepSeekResult | null> {
  const config = await getDeepSeekConfig();
  if (!config.configured || !config.apiKey) return null;
  const apiKey = config.apiKey;
  const model = config.model;

  // 等待并发槽位（最多 5 个同时调用）
  await acquireDeepSeekSlot();

  // 限制代码长度，避免 token 超限（约 8000 字符 ≈ 2000 tokens）
  const truncatedCode = code.length > 8000
    ? code.slice(0, 8000) + "\n// ... (代码已截断)"
    : code;

  // function calling 工具定义：模型必须通过此工具返回结构化结果
  const tools = [
    {
      type: "function",
      function: {
        name: "report_ai_detection",
        description: "报告代码的 AI 生成检测结果。模型分析完代码后必须调用此工具返回结构化结果，不要输出任何文本。",
        parameters: {
          type: "object",
          properties: {
            ai_probability: {
              type: "integer",
              description: "AI 生成概率（0-100），0=完全人类，100=完全 AI",
              minimum: 0,
              maximum: 100,
            },
            confidence: {
              type: "string",
              enum: ["high", "medium", "low"],
              description: "判断置信度",
            },
            reasons: {
              type: "array",
              items: { type: "string" },
              description: "判定理由列表（每条简洁说明）",
            },
            indicators: {
              type: "object",
              properties: {
                comment_density: {
                  type: "string",
                  enum: ["高", "中", "低"],
                  description: "注释密度",
                },
                naming_style: {
                  type: "string",
                  enum: ["过于规范", "正常", "不规范"],
                  description: "变量命名风格（仅作参考，不作为主要判定依据）",
                },
                structure: {
                  type: "string",
                  enum: ["过于工整", "正常", "混乱"],
                  description: "代码结构工整度",
                },
                ai_markers: {
                  type: "array",
                  items: { type: "string" },
                  description: "检测到的 AI 生成标记短语（无则为空数组）",
                },
                ast_symmetry: {
                  type: "string",
                  enum: ["完美镜像对称", "基本对称", "存在不对称修补"],
                  description: "AST逻辑结构对称性：AI常呈完美镜像对称，人类常有微调修补痕迹",
                },
                template_fingerprint: {
                  type: "string",
                  enum: ["100%模板复刻", "高度重合", "个人变种"],
                  description: "算法模板指纹匹配度：AI常100%复刻教科书模板，人类默写带个人变种",
                },
                comment_intent: {
                  type: "string",
                  enum: ["动作描述", "因果解释", "混合"],
                  description: "注释意图性深度：AI多为动作描述，人类多含因果解释/防坑提醒",
                },
                style_consistency: {
                  type: "string",
                  enum: ["随机噪声", "有局部动机", "一致"],
                  description: "风格突变的逻辑自洽性：AI的突变是随机散布噪声，人类突变有局部动机",
                },
                deep_evidence: {
                  type: "array",
                  items: { type: "string" },
                  description: "高置信度深层证据点（1-3条最能证明AI本质的代码片段及分析）",
                },
              },
              required: ["comment_density", "naming_style", "structure", "ai_markers", "ast_symmetry", "template_fingerprint", "comment_intent", "style_consistency", "deep_evidence"],
            },
          },
          required: ["ai_probability", "confidence", "reasons", "indicators"],
        },
      },
    },
  ];

  const userPrompt = `你是代码 AI 检测专家，负责分析竞赛编程（OJ/OI/ACM）场景的代码。你的判定必须遵循"无罪推定"原则：没有强证据时默认判为人类编写，避免冤枉真实选手。

## 核心原则：区分"竞赛代码领域特征"与"AI 特征"
竞赛编程代码有其独特的领域习惯，这些是真实选手的常规写法，**绝不应当作 AI 特征**：
1. 使用 \`bits/stdc++.h\`、\`#define int long long\`、\`ios::sync_with_stdio(false)\` 等竞赛惯用语法
2. 变量名简短（i/j/k/n/m/a/b/ls/rs/tr/lz 等单字母或缩写）——这是竞赛选手的肌肉记忆
3. 使用宏定义、全局变量、紧凑写法（如 \`l+r>>1\` 而非 \`(l+r)/2\`）
4. 标准算法模板的默写（线段树/Dijkstra/Dinic/并查集等）——竞赛选手经过大量训练，默写模板高度规范是正常的
5. 注释稀少或仅有简短动作描述——竞赛时间紧迫，选手通常不加注释或只加极简注释
6. 代码结构工整、对称——训练有素的选手代码本就如此，这是"熟练"而非"AI"

## 真正能判定 AI 的强证据（需多个独立证据同时成立）
1. **过度解释性注释**：注释解释"为什么这样做"而非"做什么"，出现"我们使用...因为..."、"这里采用...策略"等说教式表达——竞赛选手几乎不会这么写
2. **不必要的防御性编程**：竞赛代码中出现冗余的参数校验、边界保护、错误处理——竞赛选手追求极致简洁
3. **非竞赛风格的过度模块化**：把简单逻辑拆成多个小函数、过度使用面向对象、添加不必要的设计模式
4. **AI 标记短语**：出现 "Here is"、"I hope this helps"、"As an AI"、"这道题的解法是" 等典型 AI 口吻
5. **风格与竞赛习惯相悖的工整**：代码很工整但不用竞赛惯用语法（如用 \`(l+r)/2\` 而非 \`l+r>>1\`、用 \`vector<int>\` 而非宏、函数命名冗长且驼峰）

## 弱证据（单独不足以判 AI，仅作参考）
- 注释密度高：可能是选手复习时加的
- 变量名过于规范：可能是习惯好的选手
- 代码结构对称：训练有素的表现
- 模板高度复刻：竞赛模板本就标准

## 判定阈值指引
- 0-20%：无明显 AI 特征，典型竞赛代码
- 21-40%：有少量可疑点但可解释为人类习惯
- 41-60%：存在一些 AI 迹象，但证据不够强
- 61-80%：有多个独立强证据指向 AI
- 81-100%：AI 特征极其明显（如出现 AI 标记短语 + 过度解释注释 + 非竞赛风格）

## 待检测代码
\`\`\`${language}
${truncatedCode}
\`\`\`

## 输出要求
请直接输出一个 JSON 对象（不要输出 markdown 代码块、不要输出任何解释文本），格式如下：
{
  "ai_probability": <0-100的整数，严格按上述阈值指引判定，无罪推定>,
  "confidence": "<high | medium | low>",
  "reasons": ["判定理由1", "判定理由2", ...],
  "indicators": {
    "comment_density": "<高 | 中 | 低>",
    "naming_style": "<过于规范 | 正常 | 不规范>",
    "structure": "<过于工整 | 正常 | 混乱>",
    "ai_markers": ["检测到的AI生成标记短语，无则为空数组"],
    "ast_symmetry": "<完美镜像对称 | 基本对称 | 存在不对称修补>",
    "template_fingerprint": "<100%模板复刻 | 高度重合 | 个人变种>",
    "comment_intent": "<动作描述 | 因果解释 | 混合>",
    "style_consistency": "<随机噪声 | 有局部动机 | 一致>",
    "deep_evidence": ["强证据点（仅列出真正能判AI的证据，人类竞赛习惯不要列）"]
  }
}

重要提醒：竞赛代码的高度模板化、结构对称、简短注释、简短变量名都是正常领域特征，不是 AI 证据。只有当出现"过度解释注释"、"非竞赛风格工整"、"AI 标记短语"等真正与竞赛习惯相悖的特征时，才应判为较高 AI 概率。`;

  try {
    const controller = new AbortController();
    // 思考模式需要更长时间，超时设为 90 秒
    const timeout = setTimeout(() => controller.abort(), config.enableThinking ? 90000 : 30000);

    // V4 兼容方案：不使用 tools/tool_choice（思考模式不支持 tool_choice，且 tools 在思考模式下行为不稳定）
    // 改为纯文本对话 + JSON 输出指令，从 content 解析 JSON
    const requestBody: Record<string, unknown> = {
      model,
      messages: [
        { role: "system", content: "你是竞赛编程代码 AI 检测专家。你熟悉 OI/ACM 竞赛代码的领域特征（模板化、简短变量名、宏定义、紧凑写法），能区分'真实选手的熟练写法'与'AI 生成痕迹'。遵循无罪推定原则：没有强证据时默认判为人类。只输出 JSON，不输出任何其他文本。" },
        { role: "user", content: userPrompt },
      ],
      // V4: 通过 thinking 参数控制思考模式
      thinking: { type: config.enableThinking ? "enabled" : "disabled" },
      // 非思考模式下 temperature 生效；思考模式下不生效
      ...(!config.enableThinking ? { temperature: 0.1 } : {}),
      // 思考模式需要更大的 token 配额（含 reasoning_content + 深度分析输出）
      max_tokens: config.enableThinking ? 6144 : 2048,
    };

    const response = await fetch("https://api.deepseek.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!response.ok) {
      const errBody = await response.text().catch(() => "");
      throw new Error(`DeepSeek API 返回 ${response.status}: ${errBody.slice(0, 500)}`);
    }

    const data = await response.json() as any;
    const message = data.choices?.[0]?.message;
    if (!message) throw new Error("DeepSeek 返回空 message");

    // 从 content 解析 JSON（模型被要求直接输出 JSON）
    const content = message.content;
    if (!content) throw new Error("DeepSeek 未返回 content");
    // 尝试从可能包含 markdown 代码块的文本中提取 JSON
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    let parsed: any;
    try {
      parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : JSON.parse(content);
    } catch {
      throw new Error(`content JSON 解析失败: ${content.slice(0, 200)}`);
    }

    return {
      ai_probability: Math.max(0, Math.min(100, Number(parsed.ai_probability) || 0)),
      confidence: (parsed.confidence === "high" || parsed.confidence === "low") ? parsed.confidence : "medium",
      reasons: Array.isArray(parsed.reasons) ? parsed.reasons.map(String) : [],
      indicators: parsed.indicators || {},
    };
  } catch (e) {
    console.warn("[anticheat] DeepSeek 调用失败，降级使用启发式结果:", (e as Error).message);
    return null;
  } finally {
    // 无论成功/失败/超时，都释放并发槽位，让排队的任务继续执行
    releaseDeepSeekSlot();
  }
}

// ============ 第二层：本地 ML 风格分类器（零依赖、零成本） ============
//
// 设计依据：Codect / ai-code-detector 等开源方案的思路
// 不依赖外部模型（CodeBERT 部署成本高、生产服务器无 GPU），
// 而是用一组可解释的代码统计特征 + 加权线性模型做分类。
//
// 特征维度（每个都归一化到 0-1，再加权求和）：
//   1. token 熵（Shannon entropy of token stream）
//   2. 标识符多样性（unique identifiers / total identifiers）
//   3. 行长度方差（标准差，AI 倾向均匀）
//   4. 括号嵌套深度方差（AST 对称性近似）
//   5. 注释密度（注释行 / 总行数）
//   6. 命名熵（camelCase / snake_case / 单字母的分布）
//   7. 平均 token 长度
//   8. 空行比例
//
// 重要：这一层只作为"辅助参考"，不单独定罪。
// 真正的判定由第四层综合作弊嫌疑度融合所有证据后给出。

export interface LocalMlFeatures {
  token_entropy: number;        // 0-1，归一化后的 token Shannon 熵
  identifier_diversity: number; // 0-1，unique identifiers / total
  line_length_stddev: number;   // 原始值，行长度标准差
  brace_depth_stddev: number;   // 原始值，括号嵌套深度标准差
  comment_density: number;      // 0-1，注释行 / 总行数
  naming_entropy: number;       // 0-1，命名风格分布的熵
  avg_token_length: number;     // 原始值，平均 token 长度
  blank_line_ratio: number;     // 0-1，空行 / 总行数
}

export interface LocalMlResult {
  score: number;                // 0-100，AI 生成概率（本层独立判定）
  features: LocalMlFeatures;
  reasons: string[];
}

/**
 * 计算数组的 Shannon 熵（以 bit 为单位），再除以 log2(n) 归一化到 0-1
 */
function normalizedEntropy(items: string[]): number {
  if (items.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const x of items) counts.set(x, (counts.get(x) ?? 0) + 1);
  const n = items.length;
  let entropy = 0;
  for (const c of counts.values()) {
    const p = c / n;
    entropy -= p * Math.log2(p);
  }
  // 归一化：最大熵为 log2(n)
  const maxEntropy = Math.log2(n);
  return maxEntropy === 0 ? 0 : entropy / maxEntropy;
}

/**
 * 第二层：本地 ML 风格分类器
 *
 * 特征权重基于经验调整，目标：
 *   - 典型竞赛代码（高熵、单字母变量多、紧凑）→ 低分
 *   - AI 生成代码（低熵、命名规范、行长度均匀）→ 中等分
 *   - 单独不足以定罪，仅作为第四层融合的输入之一
 */
export function localMlClassifier(code: string, language: string): LocalMlResult {
  const reasons: string[] = [];
  const lines = code.split("\n");
  const totalLines = lines.length;

  // 1. token 熵
  const tokens = tokenize(code, language);
  const tokenEntropy = normalizedEntropy(tokens);

  // 2. 标识符多样性
  const identifiers = code.match(/[a-zA-Z_]\w{2,}/g) ?? [];
  const uniqueIdentifiers = new Set(identifiers);
  const identifierDiversity = identifiers.length === 0
    ? 0
    : uniqueIdentifiers.size / identifiers.length;

  // 3. 行长度方差
  const lineLengths = lines.map((l) => l.length);
  const meanLen = lineLengths.reduce((a, b) => a + b, 0) / Math.max(1, lineLengths.length);
  const lineLenVar = lineLengths.reduce((a, b) => a + (b - meanLen) ** 2, 0) / Math.max(1, lineLengths.length);
  const lineLenStd = Math.sqrt(lineLenVar);

  // 4. 括号嵌套深度方差（AST 对称性近似）
  // 扫描每一行，计算当前括号嵌套深度，记录每行深度后求方差
  const depths: number[] = [];
  let depth = 0;
  for (const line of lines) {
    for (const ch of line) {
      if (ch === "{" || ch === "(" || ch === "[") depth++;
      else if (ch === "}" || ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    }
    depths.push(depth);
  }
  const meanDepth = depths.reduce((a, b) => a + b, 0) / Math.max(1, depths.length);
  const depthVar = depths.reduce((a, b) => a + (b - meanDepth) ** 2, 0) / Math.max(1, depths.length);
  const depthStd = Math.sqrt(depthVar);

  // 5. 注释密度
  const commentLines = (code.match(/\/\/[^\n]*/g) ?? []).length
    + (code.match(/#[^\n]*/g) ?? []).length
    + (code.match(/\/\*[\s\S]*?\*\//g) ?? []).length;
  const commentDensity = totalLines === 0 ? 0 : Math.min(1, commentLines / totalLines);

  // 6. 命名熵（camelCase / snake_case / 单字母 / 全小写 的分布）
  const namingStyles: string[] = [];
  for (const id of identifiers) {
    if (/^[a-z]$/.test(id)) namingStyles.push("single");
    else if (/^[a-z]+[A-Z]/.test(id)) namingStyles.push("camel");
    else if (/_/.test(id)) namingStyles.push("snake");
    else if (/^[A-Z_]+$/.test(id)) namingStyles.push("const");
    else namingStyles.push("lower");
  }
  const namingEntropy = normalizedEntropy(namingStyles);

  // 7. 平均 token 长度
  const avgTokenLength = tokens.length === 0
    ? 0
    : tokens.reduce((a, b) => a + b.length, 0) / tokens.length;

  // 8. 空行比例
  const blankLines = lines.filter((l) => l.trim().length === 0).length;
  const blankRatio = totalLines === 0 ? 0 : blankLines / totalLines;

  const features: LocalMlFeatures = {
    token_entropy: tokenEntropy,
    identifier_diversity: identifierDiversity,
    line_length_stddev: lineLenStd,
    brace_depth_stddev: depthStd,
    comment_density: commentDensity,
    naming_entropy: namingEntropy,
    avg_token_length: avgTokenLength,
    blank_line_ratio: blankRatio,
  };

  // ===== 加权评分 =====
  // 每个特征贡献 0-100 的子分，加权求和
  // 权重总和 = 1.0
  let score = 0;

  // (a) token 熵：低熵（高度重复）→ AI 倾向，权重 0.15
  //     竞赛代码 token 多样性较高（各种变量名、运算符）
  if (tokens.length > 20) {
    const lowEntropyScore = Math.max(0, 100 * (1 - tokenEntropy * 1.5));
    score += lowEntropyScore * 0.15;
    if (tokenEntropy < 0.6) reasons.push(`token 熵偏低 (${tokenEntropy.toFixed(2)})`);
  }

  // (b) 标识符多样性：低多样性（重复使用相同标识符）→ AI 倾向，权重 0.10
  //     竞赛代码常复用 i/j/k/sum/ans 等，多样性中等
  if (identifiers.length > 5) {
    const lowDivScore = Math.max(0, 100 * (1 - identifierDiversity * 1.2));
    score += lowDivScore * 0.10;
  }

  // (c) 行长度方差：低方差（行长度均匀）→ AI 倾向，权重 0.15
  //     竞赛代码行长差异大（短声明 + 长表达式）
  if (totalLines > 15 && code.length > 300) {
    // σ < 8 → 强 AI 信号；σ > 20 → 强人类信号
    const uniformScore = Math.max(0, Math.min(100, (8 - lineLenStd) * 8));
    score += uniformScore * 0.15;
    if (lineLenStd < 8) reasons.push(`行长度方差小 (σ=${lineLenStd.toFixed(1)})`);
  }

  // (d) 括号嵌套深度方差：低方差（结构高度对称）→ AI 倾向，权重 0.10
  if (totalLines > 15) {
    const symScore = Math.max(0, Math.min(100, (1.5 - depthStd) * 40));
    score += symScore * 0.10;
  }

  // (e) 注释密度：高密度 → AI 倾向（竞赛选手注释少），权重 0.15
  //     但这里不能太激进：选手复习时也会加注释
  if (totalLines > 10) {
    const commentScore = Math.max(0, Math.min(100, (commentDensity - 0.1) * 250));
    score += commentScore * 0.15;
    if (commentDensity > 0.25) reasons.push(`注释密度偏高 (${(commentDensity * 100).toFixed(0)}%)`);
  }

  // (f) 命名熵：低熵（命名风格单一）→ AI 倾向，权重 0.10
  //     AI 常只用 camelCase 或只用 snake_case；竞赛选手常混用（单字母+下划线+全大写常量）
  if (namingStyles.length > 5) {
    const lowNamingScore = Math.max(0, 100 * (1 - namingEntropy * 1.2));
    score += lowNamingScore * 0.10;
  }

  // (g) 平均 token 长度：过长 → AI 倾向（AI 喜欢长描述性名），权重 0.10
  //     竞赛代码 token 偏短（i/j/k/sum/ans）
  if (tokens.length > 20) {
    const longTokenScore = Math.max(0, Math.min(100, (avgTokenLength - 3) * 30));
    score += longTokenScore * 0.10;
    if (avgTokenLength > 5) reasons.push(`平均 token 偏长 (${avgTokenLength.toFixed(1)})`);
  }

  // (h) 空行比例：过多空行 → AI 倾向（AI 喜欢分隔代码块），权重 0.05
  if (totalLines > 15) {
    const blankScore = Math.max(0, Math.min(100, (blankRatio - 0.1) * 200));
    score += blankScore * 0.05;
  }

  // 本层分数上限 70（不单独定罪，留给 LLM 和综合层决定）
  score = Math.min(70, Math.round(score));

  return { score, features, reasons };
}

/**
 * 管理员测试接口：分析指定代码的 AI 生成概率（不写库）
 *
 * @param code 待检测代码
 * @param language 编程语言（用于 prompt 与代码块标记）
 * @param forceLlm 是否强制调用 LLM（忽略启发式预筛阈值，管理员测试时使用）
 */
export interface AiAnalysisResult {
  heuristic_score: number;
  heuristic_reasons: string[];
  local_ml_score: number;
  local_ml_features: LocalMlFeatures;
  local_ml_reasons: string[];
  llm_called: boolean;
  llm_result: DeepSeekResult | null;
  final_score: number;
  detector: string;
  api_key_configured: boolean;
}

export async function analyzeCodeForAdmin(
  code: string,
  language: string,
  forceLlm = false,
): Promise<AiAnalysisResult> {
  // ===== L2 本地 ML 风格分类器（先跑，零成本） =====
  const localMl = localMlClassifier(code, language);
  const config = await getDeepSeekConfig();
  const apiKeyConfigured = config.configured;

  let llmCalled = false;
  let llmResult: DeepSeekResult | null = null;
  let detector = "local-ml";
  let finalScore = localMl.score;

  // L2 > 20% 或管理员强制测试 → 调用 L3 DeepSeek（辅助分析）
  // 阈值 20%：与 detectAiGenerated 保持一致，更早介入人工复核
  if (forceLlm || localMl.score > 20) {
    llmCalled = true;
    llmResult = await detectAiViaDeepSeek(code, language);
    if (llmResult) {
      detector = "deepseek";
      // L3 DeepSeek 结果作为最终判定（L2 仅作预筛触发）
      finalScore = llmResult.ai_probability;
    } else {
      // DeepSeek 调用失败：降级使用 L2 结果
      detector = apiKeyConfigured ? "local-ml-fallback" : "local-ml-no-key";
    }
  }

  return {
    heuristic_score: 0, // L1 已废弃，保留字段以兼容前端
    heuristic_reasons: [],
    local_ml_score: localMl.score,
    local_ml_features: localMl.features,
    local_ml_reasons: localMl.reasons,
    llm_called: llmCalled,
    llm_result: llmResult,
    final_score: finalScore,
    detector,
    api_key_configured: apiKeyConfigured,
  };
}

export async function detectAiGenerated(ctx: SubmissionContext): Promise<void> {
  try {
    // ===== 场景判断：比赛提交 vs 练习提交 =====
    // - 比赛提交：由 contests.anticheat_enabled 控制（judge-worker 已过滤）
    // - 练习提交：由 site_config.practice_ai_detection 控制（默认开启）
    // 这样管理员可以单独关闭日常练习的 AI 检测，不影响比赛
    if (!ctx.contestId) {
      const enabled = await isPracticeAiDetectionEnabled();
      if (!enabled) return;
    }

    const code = ctx.code;

    // ===== L2 本地 ML 风格分类器（先跑，零成本） =====
    const localMl = localMlClassifier(code, ctx.language);
    const localMlScore = localMl.score;
    const localMlReasons = localMl.reasons;

    let detector = "local-ml";
    let finalScore = localMlScore;
    let detail: any = {
      local_ml_score: localMlScore,
      local_ml_reasons: localMlReasons,
      local_ml_features: localMl.features,
    };

    // ===== L2 > 20%：触发 DeepSeek 辅助分析 + 直接移交人工复核 =====
    // 设计原则：
    //   - DeepSeek 结果作为"辅助证据"提供给人工复核，不自动定罪
    //   - 阈值从原 25% 降为 20%，更早介入人工复核流程
    //   - 综合分 finalScore = max(L2, L3)：任一检测器高分即升级告警等级
    let llmResult: DeepSeekResult | null = null;
    if (localMlScore > 20) {
      llmResult = await detectAiViaDeepSeek(code, ctx.language);
      if (llmResult) {
        detector = "deepseek-auxiliary"; // 标记为辅助模式（非最终判定）
        // DeepSeek 结果不替换 L2 分数，作为辅助证据保存
        detail = {
          local_ml_score: localMlScore,
          local_ml_reasons: localMlReasons,
          local_ml_features: localMl.features,
          llm_score: llmResult.ai_probability,
          llm_confidence: llmResult.confidence,
          llm_reasons: llmResult.reasons,
          llm_indicators: llmResult.indicators,
          auxiliary_analysis: true, // 标记：DeepSeek 为辅助分析
          manual_review_required: true,
        };
        // 综合分（参考用）：取 L2 和 L3 较高值，作为告警等级依据
        finalScore = Math.max(localMlScore, llmResult.ai_probability);
      } else {
        // DeepSeek 调用失败：仅基于 L2 移交人工复核
        detector = "local-ml-manual";
        detail.manual_review_required = true;
      }
    }

    // 存储检测结果
    await execute(
      `INSERT INTO submission_ai_scores (submission_id, ai_probability, detector, detail, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE ai_probability = VALUES(ai_probability), detector = VALUES(detector), detail = VALUES(detail)`,
      [ctx.submissionId, finalScore, detector, JSON.stringify(detail), Date.now()],
    );

    // ===== L2 > 20% 时已触发 DeepSeek 辅助分析，直接移交人工复核 =====
    // 不再依赖 finalScore >= 35 二次阈值；DeepSeek 仅作辅助，最终由人工判定
    if (localMlScore > 20) {
      const reviewReasons = (llmResult?.reasons.length ? llmResult.reasons : localMlReasons);
      await logCheating({
        contestId: ctx.contestId,
        userId: ctx.userId,
        type: "ai_detected",
        severity: finalScore >= 70 ? "serious" : "warning",
        message: `AI 生成代码嫌疑 (L2=${localMlScore}%${
          llmResult ? `, L3辅助=${llmResult.ai_probability}%` : ", L3调用失败"
        })，已移交人工复核：${reviewReasons.join("; ")}`,
        evidence: {
          score: finalScore,
          detector,
          local_ml_score: localMlScore,
          llm_score: llmResult?.ai_probability ?? null,
          llm_reasons: llmResult?.reasons ?? null,
          manual_review_required: true,
          auxiliary_analysis: !!llmResult,
        },
        submissionId: ctx.submissionId,
      });
    }
  } catch (e) {
    console.error("[anticheat] AI 检测失败:", (e as Error).message);
  }
}

// ============ 工具：记录作弊警报 ============

interface LogCheatingInput {
  contestId: number;
  userId: string;
  type: "same_ip" | "multi_device" | "code_similarity" | "focus_loss" | "abnormal_pattern" | "ai_detected";
  severity: "info" | "warning" | "serious" | "critical";
  message: string;
  evidence?: any;
  submissionId?: string;
}

async function logCheating(input: LogCheatingInput): Promise<void> {
  await execute(
    `INSERT INTO contest_cheating_logs (contest_id, user_id, type, severity, message, evidence, submission_id, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    [input.contestId, input.userId, input.type, input.severity, input.message, JSON.stringify(input.evidence ?? {}), input.submissionId ?? null, Date.now()],
  );
}

// ============ 第四层：综合作弊嫌疑度（人工复核辅助） ============
//
// 学术界和工业界的共识：AI detector 的分数是"概率"不是"证据"。
// 任何基于单一分数自动封号的系统都会冤枉大量真实选手。
//
// 这一层的目的是把"AI 检测分数"作为众多证据之一，融合行为证据，
// 给出一个"建议人工复核的嫌疑度分级"，而非自动定罪。
//
// 输出语义（不是"AI 生成概率"而是"综合作弊嫌疑度"）：
//   0-40  正常（无强证据）
//   41-70 可疑（建议关注，1-2 个弱证据）
//   71-100 高度可疑（强烈建议人工复核，多证据独立成立）

export interface SuspicionEvidence {
  type: string;        // 证据类型
  weight: number;      // 该证据贡献的分数（0-100）
  description: string; // 人类可读描述
  detail?: any;        // 原始证据数据
}

export interface OverallSuspicionResult {
  score: number;                    // 0-100，综合作弊嫌疑度
  level: "正常" | "可疑" | "高度可疑";
  recommendation: string;           // 处理建议
  ai_probability: number;           // 第三层 AI 检测分（供参考）
  local_ml_score: number;           // 第二层本地 ML 分（供参考）
  heuristic_score: number;          // 第一层启发式分（供参考）
  evidence: SuspicionEvidence[];    // 所有证据列表
}

/**
 * 计算指定比赛用户（或单个提交）的综合作弊嫌疑度
 *
 * 证据维度（每个独立计分，最后取加权融合）：
 *   1. AI 检测分（第三层）—— 权重 0.35
 *   2. 代码相似度（contest_cheating_logs.code_similarity）—— 权重 0.25
 *   3. 失焦事件（contest_focus_events 累计次数/时长）—— 权重 0.15
 *   4. IP 异常（contest_cheating_logs.same_ip / multi_device）—— 权重 0.10
 *   5. 提交异常（contest_cheating_logs.abnormal_pattern）—— 权重 0.15
 *
 * @param contestId 比赛ID
 * @param userId 用户ID
 * @param submissionId 可选，指定提交时聚焦该提交的 AI 检测分
 */
export async function computeOverallSuspicion(
  contestId: number,
  userId: string,
  submissionId?: string,
): Promise<OverallSuspicionResult> {
  const evidence: SuspicionEvidence[] = [];
  let aiProbability = 0;
  let localMlScore = 0;
  let heuristicScore = 0;

  // 1. AI 检测分（从 submission_ai_scores 取最新一条）
  try {
    const aiRows = await query<{ ai_probability: number; detector: string; detail: string }>(
      `SELECT ai_probability, detector, detail
       FROM submission_ai_scores
       WHERE submission_id ${submissionId ? "= ?" : "IN (SELECT id FROM submissions WHERE contest_id = ? AND user_id = ?)"}
       ORDER BY created_at DESC LIMIT 1`,
      submissionId
        ? [submissionId]
        : [contestId, userId],
    );
    if (aiRows.length > 0) {
      aiProbability = Number(aiRows[0].ai_probability) || 0;
      try {
        const detail = JSON.parse(aiRows[0].detail);
        localMlScore = Number(detail?.local_ml_score) || 0;
        heuristicScore = Number(detail?.heuristic_score) || 0;
      } catch {}
      evidence.push({
        type: "ai_detection",
        weight: aiProbability,
        description: `AI 生成代码嫌疑 ${aiProbability}% (detector: ${aiRows[0].detector})`,
        detail: { score: aiProbability, detector: aiRows[0].detector },
      });
    }
  } catch (e) {
    console.warn("[anticheat] 读取 AI 检测分失败:", (e as Error).message);
  }

  // 2. 代码相似度（contest_cheating_logs.code_similarity 的最高相似度）
  try {
    const simRows = await query<{ severity: string; message: string; evidence: string }>(
      `SELECT severity, message, evidence FROM contest_cheating_logs
       WHERE contest_id = ? AND user_id = ? AND type = 'code_similarity'
       ORDER BY created_at DESC LIMIT 5`,
      [contestId, userId],
    );
    if (simRows.length > 0) {
      // 取所有相似度中的最大值
      let maxSim = 0;
      for (const r of simRows) {
        try {
          const ev = JSON.parse(r.evidence);
          if (typeof ev.similarity === "number" && ev.similarity > maxSim) {
            maxSim = ev.similarity;
          }
        } catch {}
      }
      const simScore = Math.round(maxSim * 100);
      evidence.push({
        type: "code_similarity",
        weight: simScore,
        description: `代码相似度 ${simScore}%（${simRows.length} 次告警）`,
        detail: { maxSimilarity: maxSim, alertCount: simRows.length },
      });
    }
  } catch (e) {
    console.warn("[anticheat] 读取相似度证据失败:", (e as Error).message);
  }

  // 3. 失焦事件统计
  try {
    const focusRows = await query<{ cnt: number; total_ms: number }>(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(duration_ms), 0) AS total_ms
       FROM contest_focus_events
       WHERE contest_id = ? AND user_id = ? AND event_type = 'blur'`,
      [contestId, userId],
    );
    const blurCount = Number(focusRows[0]?.cnt) || 0;
    const totalMs = Number(focusRows[0]?.total_ms) || 0;
    if (blurCount > 0) {
      // 失焦 5 次以下 → 0 分；5-10 次 → 30-60 分；10+ 次 → 60-90 分
      // 累计时长每 60 秒加 10 分（上限 40）
      const countScore = Math.min(90, Math.max(0, (blurCount - 5) * 12));
      const durScore = Math.min(40, Math.floor(totalMs / 60000) * 10);
      const focusScore = Math.min(100, countScore + durScore);
      evidence.push({
        type: "focus_loss",
        weight: focusScore,
        description: `比赛期间窗口失焦 ${blurCount} 次，累计 ${Math.floor(totalMs / 1000)} 秒`,
        detail: { blurCount, totalMs },
      });
    }
  } catch (e) {
    console.warn("[anticheat] 读取失焦事件失败:", (e as Error).message);
  }

  // 4. IP 异常 / 多设备
  try {
    const ipRows = await query<{ type: string; severity: string; message: string }>(
      `SELECT type, severity, message FROM contest_cheating_logs
       WHERE contest_id = ? AND user_id = ? AND type IN ('same_ip', 'multi_device')
       ORDER BY created_at DESC LIMIT 10`,
      [contestId, userId],
    );
    if (ipRows.length > 0) {
      // 同 IP 多账号 = 强信号（70 分）；多设备 = 弱信号（40 分）
      let ipScore = 0;
      for (const r of ipRows) {
        if (r.type === "same_ip") ipScore = Math.max(ipScore, r.severity === "serious" ? 80 : 60);
        else if (r.type === "multi_device") ipScore = Math.max(ipScore, 40);
      }
      evidence.push({
        type: "ip_device_anomaly",
        weight: ipScore,
        description: ipRows.map((r) => r.message).join("; "),
        detail: { alerts: ipRows.length, score: ipScore },
      });
    }
  } catch (e) {
    console.warn("[anticheat] 读取 IP 异常失败:", (e as Error).message);
  }

  // 5. 提交行为异常
  try {
    const abnRows = await query<{ type: string; severity: string; message: string }>(
      `SELECT type, severity, message FROM contest_cheating_logs
       WHERE contest_id = ? AND user_id = ? AND type = 'abnormal_pattern'
       ORDER BY created_at DESC LIMIT 5`,
      [contestId, userId],
    );
    if (abnRows.length > 0) {
      // 秒切多题 = 强信号；提交过频 = 中信号
      let abnScore = 0;
      for (const r of abnRows) {
        if (r.severity === "serious") abnScore = Math.max(abnScore, 80);
        else abnScore = Math.max(abnScore, 50);
      }
      evidence.push({
        type: "abnormal_pattern",
        weight: abnScore,
        description: abnRows.map((r) => r.message).join("; "),
        detail: { alerts: abnRows.length, score: abnScore },
      });
    }
  } catch (e) {
    console.warn("[anticheat] 读取行为异常失败:", (e as Error).message);
  }

  // ===== 加权融合 =====
  // 每个证据类型有权重，最终分数 = Σ(weight_i × evidence_score_i) / Σ(weight_i)
  // 只对出现的证据类型计算（缺失证据不贡献分数，也不拉低总分）
  const weights: Record<string, number> = {
    ai_detection: 0.35,
    code_similarity: 0.25,
    focus_loss: 0.15,
    ip_device_anomaly: 0.10,
    abnormal_pattern: 0.15,
  };

  let weightedSum = 0;
  let totalWeight = 0;
  for (const ev of evidence) {
    const w = weights[ev.type] ?? 0;
    weightedSum += w * ev.weight;
    totalWeight += w;
  }

  // 特殊规则：多个独立证据同时成立 → 适度上调（证据协同效应）
  // 至少 3 个证据类型且每个 weight >= 40 → +10
  let synergyBonus = 0;
  const strongEvidenceCount = evidence.filter((e) => e.weight >= 40).length;
  if (strongEvidenceCount >= 3) synergyBonus = 10;
  else if (strongEvidenceCount >= 2) synergyBonus = 5;

  const finalScore = totalWeight === 0
    ? 0
    : Math.min(100, Math.round(weightedSum / totalWeight) + synergyBonus);

  let level: OverallSuspicionResult["level"] = "正常";
  let recommendation = "无异常证据，正常代码。";
  if (finalScore >= 71) {
    level = "高度可疑";
    recommendation = "强烈建议人工复核。多个独立证据指向作弊，但分数仍为概率而非定罪证据。";
  } else if (finalScore >= 41) {
    level = "可疑";
    recommendation = "建议关注。存在弱作弊证据，可结合用户历史行为综合判断。";
  }

  return {
    score: finalScore,
    level,
    recommendation,
    ai_probability: aiProbability,
    local_ml_score: localMlScore,
    heuristic_score: heuristicScore,
    evidence,
  };
}

// ============ 综合检测入口 ============

/**
 * 提交判题完成后调用，执行全部检测
 * 各检测独立 best-effort，互不影响
 */
export async function runAllChecks(ctx: SubmissionContext): Promise<void> {
  // 先生成代码指纹（相似度检测依赖）
  await generateAndStoreFingerprint(ctx);
  // 并行执行所有检测
  await Promise.allSettled([
    detectIpDeviceAnomaly(ctx),
    detectCodeSimilarity(ctx),
    detectAbnormalPattern(ctx),
    detectAiGenerated(ctx),
  ]).catch(() => {});
}
