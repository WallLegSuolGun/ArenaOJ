import Docker from "dockerode";
import fs from "fs";
import path from "path";
import { execSync } from "child_process";
import { Writable } from "stream";
import { query } from "../db.js";
import type { SubmissionStatus } from "../../../src/types/index.js";

// ============ 判题容器 CPU 核心数配置 ============
// 从 site_config 表读取 judge_cpu_cores 字段，支持小数（0.5 = 半核，2 = 双核）
// Docker CpuQuota 单位为微秒，1 核 = 100000，0.5 核 = 50000
// 默认值 1.0 核（在 20 核服务器上约 5% 整体 CPU）
const DEFAULT_JUDGE_CPU_CORES = 1.0;
// 最小 0.05 核，最大 16 核（防止误填导致容器无法启动或资源耗尽）
const MIN_CPU_CORES = 0.05;
const MAX_CPU_CORES = 16;

// 缓存读取结果，避免每次创建容器都查 DB
let cachedCpuCores: number | null = null;
let cacheExpiry = 0;
const CACHE_TTL_MS = 30 * 1000; // 30 秒缓存

export async function getJudgeCpuCores(): Promise<number> {
  // 缓存命中直接返回
  const now = Date.now();
  if (cachedCpuCores !== null && now < cacheExpiry) {
    return cachedCpuCores;
  }
  try {
    const rows = await query<{ value: string }>(
      "SELECT value FROM site_config WHERE `key` = 'judge_cpu_cores'",
    );
    const raw = rows[0]?.value;
    if (raw) {
      const parsed = parseFloat(raw);
      if (Number.isFinite(parsed)) {
        const clamped = Math.max(MIN_CPU_CORES, Math.min(MAX_CPU_CORES, parsed));
        cachedCpuCores = clamped;
        cacheExpiry = now + CACHE_TTL_MS;
        return clamped;
      }
    }
  } catch {
    // DB 不可用时回退到默认值
  }
  cachedCpuCores = DEFAULT_JUDGE_CPU_CORES;
  cacheExpiry = now + CACHE_TTL_MS;
  return DEFAULT_JUDGE_CPU_CORES;
}

// 强制刷新缓存（管理员修改配置后调用）
export function invalidateJudgeCpuCoresCache(): void {
  cachedCpuCores = null;
  cacheExpiry = 0;
}

// ============ 判题内存采集模式配置 ============
// 三种模式（管理员在控制台选择，存 site_config.judge_memory_mode）：
//   - "none"：不采集内存，直接 docker exec 运行程序。最快（~30ms/5测试点），内存显示 0
//   - "cgroup_delta"：读 /sys/fs/cgroup/memory.peak 前后差值。快（~40ms），
//                     但 memory.peak 不可重置，warm pool 容器复用后差值为 0，内存显示 0
//   - "vmhwm"：shell wrapper 后台运行程序 + 轮询 /proc/<pid>/status VmHWM。稍慢（~50ms），
//              内存准确（进程级峰值，不受历史影响）
// 默认 "none"（优先判题速度）
const DEFAULT_JUDGE_MEMORY_MODE = "none";
const VALID_MEMORY_MODES = new Set(["none", "cgroup_delta", "vmhwm"]);

let cachedMemoryMode: string | null = null;
let memoryModeCacheExpiry = 0;
const MEMORY_MODE_CACHE_TTL_MS = 30 * 1000;

export async function getJudgeMemoryMode(): Promise<string> {
  const now = Date.now();
  if (cachedMemoryMode !== null && now < memoryModeCacheExpiry) {
    return cachedMemoryMode;
  }
  try {
    const rows = await query<{ value: string }>(
      "SELECT value FROM site_config WHERE `key` = 'judge_memory_mode'",
    );
    const raw = rows[0]?.value;
    if (raw && VALID_MEMORY_MODES.has(raw)) {
      cachedMemoryMode = raw;
      memoryModeCacheExpiry = now + MEMORY_MODE_CACHE_TTL_MS;
      return raw;
    }
  } catch {
    // DB 不可用时回退到默认值
  }
  cachedMemoryMode = DEFAULT_JUDGE_MEMORY_MODE;
  memoryModeCacheExpiry = now + MEMORY_MODE_CACHE_TTL_MS;
  return DEFAULT_JUDGE_MEMORY_MODE;
}

export function invalidateJudgeMemoryModeCache(): void {
  cachedMemoryMode = null;
  memoryModeCacheExpiry = 0;
}

// ============ 全局判题引擎配置 ============
// 管理员在站点设置中选择，存 site_config.judge_engine
// 三种引擎：
//   - "docker"：Docker 容器隔离判题（默认，最强隔离）
//   - "local_sandbox"：本地沙箱模式（降权 + VmRSS 监控，无需 Docker）
//   - "wasm"：WebAssembly 运行时（wasmtime，默认禁用系统调用，最安全）
// 默认 "docker"。管理员可通过站点设置全局切换。
const DEFAULT_JUDGE_ENGINE = "docker";
const VALID_JUDGE_ENGINES = new Set(["docker", "local_sandbox", "wasm"]);

let cachedJudgeEngine: string | null = null;
let judgeEngineCacheExpiry = 0;
const JUDGE_ENGINE_CACHE_TTL_MS = 30 * 1000;

export async function getGlobalJudgeEngine(): Promise<string> {
  const now = Date.now();
  if (cachedJudgeEngine !== null && now < judgeEngineCacheExpiry) {
    return cachedJudgeEngine;
  }
  try {
    const rows = await query<{ value: string }>(
      "SELECT value FROM site_config WHERE `key` = 'judge_engine'",
    );
    const raw = rows[0]?.value;
    if (raw && VALID_JUDGE_ENGINES.has(raw)) {
      cachedJudgeEngine = raw;
      judgeEngineCacheExpiry = now + JUDGE_ENGINE_CACHE_TTL_MS;
      return raw;
    }
  } catch {
    // DB 不可用时回退到默认值
  }
  cachedJudgeEngine = DEFAULT_JUDGE_ENGINE;
  judgeEngineCacheExpiry = now + JUDGE_ENGINE_CACHE_TTL_MS;
  return DEFAULT_JUDGE_ENGINE;
}

export function invalidateJudgeEngineCache(): void {
  cachedJudgeEngine = null;
  judgeEngineCacheExpiry = 0;
}

// ============ 类型定义 ============
export interface JudgeInput {
  submissionId: string;
  problemId: number;
  userId: string;
  language: string;
  code: string;
  timeLimit: number; // ms
  memoryLimit: number; // MB
  testCases: { index: number; input: string; expected: string }[];
  contestId?: number;
  // C++ 专用：是否开启 -O2 优化（默认 false，使用 -O0 编译更快）
  o2Enabled?: boolean;
  // SPJ（Special Judge）：启用后用自定义校验器代替文本比对
  spjEnabled?: boolean;
  spjChecker?: string; // C++ 校验器源代码
  // 判题引擎：docker（默认，容器隔离）| local_sandbox（本地沙箱，无需 Docker）| wasm（WebAssembly 运行时）
  judgeEngine?: "docker" | "local_sandbox" | "wasm";
}

export interface JudgeCaseDetail {
  index: number;
  status: "AC" | "WA" | "TLE" | "MLE" | "RE" | "SKIPPED";
  time: number; // ms
  memory: number; // KB
}

export interface JudgeResult {
  id: string;
  problemId: number;
  userId: string;
  language: string;
  status: SubmissionStatus;
  time: number; // ms（最大单点耗时）
  memory: number; // KB（最大单点内存）
  passedCases: number;
  totalCases: number;
  createdAt: number;
  contestId?: number;
  errorMessage?: string;
  // 每个测试点的详细数据（耗时/内存/状态），前端展示用
  casesDetail?: JudgeCaseDetail[];
}

// ============ Docker 客户端 ============
const docker = new Docker();

// 测试数据根目录（与 admin.ts 保持一致）
const TESTCASES_DIR = path.resolve(process.cwd(), "data", "testcases");

// 临时工作目录：优先使用 tmpfs（/dev/shm，内存级 IO），fallback 到本地磁盘
// 优先级：CODEARENA_WORK_DIR 环境变量 > /dev/shm/codearena-judge > data/judge-work
// 在机械硬盘服务器上，把 judge-work 放到 /dev/shm 可显著提升编译/运行速度（10x+）
const WORK_DIR = process.env.CODEARENA_WORK_DIR
  || (fs.existsSync("/dev/shm") ? "/dev/shm/codearena-judge" : path.resolve(process.cwd(), "data", "judge-work"));

// 镜像配置
const IMAGE_CONFIG: Record<string, {
  image: string;
  compile?: { cmd: string[]; output: string };
  run: { cmd: string[]; workdir: string };
  ext: string;
}> = {
  "C++": {
    image: "gcc:14-bookworm",
    // -O0：不优化，编译速度最快（约比 -O2 快 2-3 倍），且调试友好
    // 实际运行速度差异对 OJ 判题影响很小（题目的算法复杂度才是关键）
    compile: {
      cmd: ["g++", "-O0", "-std=c++17", "-o", "/work/main", "/work/main.cpp", "-lm"],
      output: "/work/main",
    },
    run: { cmd: ["/work/main"], workdir: "/work" },
    ext: "cpp",
  },
  Python: {
    image: "python:3.12-slim-bookworm",
    run: { cmd: ["python3", "/work/main.py"], workdir: "/work" },
    ext: "py",
  },
  Java: {
    image: "openjdk:21-slim",
    compile: {
      cmd: ["javac", "-d", "/work", "/work/Main.java"],
      output: "/work/Main.class",
    },
    run: { cmd: ["java", "-cp", "/work", "Main"], workdir: "/work" },
    ext: "java",
  },
  JavaScript: {
    image: "node:22-bookworm-slim",
    run: { cmd: ["node", "/work/main.js"], workdir: "/work" },
    ext: "js",
  },
};

// 源代码文件名（Java 强制 Main.java）
function sourceFilename(language: string, ext: string): string {
  if (language === "Java") return "Main.java";
  return `main.${ext}`;
}

// ============ 主判题入口（按引擎分发） ============
export async function judgeCode(input: JudgeInput): Promise<JudgeResult> {
  const engine = input.judgeEngine ?? "docker";
  if (engine === "local_sandbox") return judgeWithLocalSandbox(input);
  if (engine === "wasm") return judgeWithWasm(input);
  return judgeWithDocker(input);
}

// ============ Docker 引擎判题（默认） ============
async function judgeWithDocker(input: JudgeInput): Promise<JudgeResult> {
  const createdAt = Date.now();
  const totalCases = input.testCases.length;
  const baseResult: Omit<JudgeResult, "status" | "passedCases" | "time" | "memory" | "errorMessage"> = {
    id: input.submissionId,
    problemId: input.problemId,
    userId: input.userId,
    language: input.language,
    totalCases,
    createdAt,
    contestId: input.contestId,
  };

  // 1. 校验语言
  const cfg = IMAGE_CONFIG[input.language];
  if (!cfg) {
    return { ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0, errorMessage: `不支持的语言：${input.language}` };
  }

  // 2. 代码基础校验
  if (!input.code || input.code.trim().length < 2) {
    return { ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0, errorMessage: "代码为空或过短" };
  }

  if (totalCases === 0) {
    return { ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0, errorMessage: "题目没有测试数据" };
  }

  // 3. 从预热池中获取容器（互斥访问，避免并发冲突）
  let wc: WarmContainer;
  try {
    wc = await acquireContainer(input.language);
  } catch (e) {
    return { ...baseResult, status: "RE", passedCases: 0, time: 0, memory: 0, errorMessage: `容器获取失败：${(e as Error).message}` };
  }

  try {
    // 4. 写入用户代码到工作目录（预热容器已有自己的工作目录）
    const srcFile = sourceFilename(input.language, cfg.ext);
    try {
      fs.writeFileSync(path.join(wc.hostWorkDir, srcFile), input.code, "utf8");
    } catch (e) {
      return { ...baseResult, status: "RE", passedCases: 0, time: 0, memory: 0, errorMessage: `写入代码失败：${(e as Error).message}` };
    }

    // 读取内存采集模式（一次提交只读一次，避免每个测试点都查 DB）
    const memoryMode = await getJudgeMemoryMode();

    // 工具函数：检测容器是否已死（exec 返回 404 "Docker exec 异常"）
    // 当 warm pool 容器被外部清理或 OOM 退出时，docker exec 会返回 HTTP 404。
    // 此时需要 rebuild 容器后重试一次，避免误报 CE。
    const isContainerDead = (r: RunOnceResult): boolean =>
      r.exitCode === -1 && typeof r.stderr === "string" && r.stderr.includes("Docker exec 异常");

    // 工具函数：重建容器后重新写入源代码（createWarmContainer 会清空 workdir）
    // 用于编译/运行阶段检测到容器已死时的恢复流程
    const rebuildAndRewriteSource = async (): Promise<void> => {
      wc = await rebuildWarmContainer(input.language);
      // createWarmContainer 会清空 hostWorkDir，需重新写入源代码
      const srcFile = sourceFilename(input.language, cfg.ext);
      fs.writeFileSync(path.join(wc.hostWorkDir, srcFile), input.code, "utf8");
    };

    // 5. 编译（若有）
    if (cfg.compile) {
      // C++ 专用：根据 o2Enabled 选择 -O0 或 -O2
      // 默认 -O0（编译速度最快，调试友好）
      // 用户开启 O2 时用 -O2（运行速度更快，但编译稍慢）
      let compileCmd = cfg.compile.cmd;
      if (input.language === "C++" && input.o2Enabled) {
        compileCmd = cfg.compile.cmd.map((arg) =>
          arg === "-O0" ? "-O2" : arg
        );
      }
      let compileResult = await execInContainer({
        container: wc.container,
        cmd: compileCmd,
        stdin: "",
        workDir: wc.containerWorkDir,
        timeLimitMs: 30000, // 编译给 30 秒
        memoryMode: "none", // 编译阶段不采集内存
      });
      // 容器已死：重建容器、重写源代码、重试编译一次
      if (isContainerDead(compileResult)) {
        try {
          await rebuildAndRewriteSource();
          compileResult = await execInContainer({
            container: wc.container,
            cmd: compileCmd,
            stdin: "",
            workDir: wc.containerWorkDir,
            timeLimitMs: 30000,
            memoryMode: "none",
          });
        } catch (e) {
          return { ...baseResult, status: "RE", passedCases: 0, time: 0, memory: 0, errorMessage: `容器重建失败：${(e as Error).message}` };
        }
      }
      if (compileResult.exitCode !== 0) {
        const compileError = compileResult.stderr || compileResult.stdout || "编译失败（无错误输出）";
        const trimmed = compileError.length > 4000 ? compileError.slice(0, 4000) + "\n... (truncated)" : compileError;
        return { ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0, errorMessage: trimmed };
      }
    }

    // 5.5 SPJ 校验器编译（若启用）
    // 校验器为 C++ 程序，使用 testlib 风格，编译到 /work/spj_checker
    // 运行时接收 3 个参数：<input_file> <user_output_file> <expected_answer_file>
    // 退出码 0 = AC，非 0 = WA
    let spjReady = false;
    if (input.spjEnabled && input.spjChecker) {
      // 写入校验器源代码到工作目录
      try {
        fs.writeFileSync(path.join(wc.hostWorkDir, "spj_checker.cpp"), input.spjChecker, "utf8");
      } catch (e) {
        return { ...baseResult, status: "RE", passedCases: 0, time: 0, memory: 0, errorMessage: `写入 SPJ 校验器失败：${(e as Error).message}` };
      }
      // 编译校验器（-O2 优化，提升比对速度）
      const spjCompileCmd = ["g++", "-O2", "-std=c++17", "-o", "/work/spj_checker", "/work/spj_checker.cpp", "-lm"];
      let spjCompileResult = await execInContainer({
        container: wc.container,
        cmd: spjCompileCmd,
        stdin: "",
        workDir: wc.containerWorkDir,
        timeLimitMs: 30000,
        memoryMode: "none",
      });
      // 容器已死：重建后重试
      if (isContainerDead(spjCompileResult)) {
        try {
          await rebuildAndRewriteSource();
          // 重新编译用户代码
          if (cfg.compile) {
            let compileCmd2 = cfg.compile.cmd;
            if (input.language === "C++" && input.o2Enabled) {
              compileCmd2 = cfg.compile.cmd.map((arg) => arg === "-O0" ? "-O2" : arg);
            }
            const recompileResult = await execInContainer({
              container: wc.container,
              cmd: compileCmd2,
              stdin: "",
              workDir: wc.containerWorkDir,
              timeLimitMs: 30000,
              memoryMode: "none",
            });
            if (recompileResult.exitCode !== 0) {
              return { ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0, errorMessage: `容器重建后重编译用户代码失败` };
            }
          }
          // 重新写入并编译 SPJ 校验器
          fs.writeFileSync(path.join(wc.hostWorkDir, "spj_checker.cpp"), input.spjChecker, "utf8");
          spjCompileResult = await execInContainer({
            container: wc.container,
            cmd: spjCompileCmd,
            stdin: "",
            workDir: wc.containerWorkDir,
            timeLimitMs: 30000,
            memoryMode: "none",
          });
        } catch (e) {
          return { ...baseResult, status: "RE", passedCases: 0, time: 0, memory: 0, errorMessage: `SPJ 编译阶段容器重建失败：${(e as Error).message}` };
        }
      }
      if (spjCompileResult.exitCode !== 0) {
        const spjErr = spjCompileResult.stderr || spjCompileResult.stdout || "SPJ 校验器编译失败";
        const trimmed = spjErr.length > 4000 ? spjErr.slice(0, 4000) + "\n... (truncated)" : spjErr;
        return { ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0, errorMessage: `SPJ 校验器编译失败：\n${trimmed}` };
      }
      spjReady = true;
    }

    // 6. 串行运行所有测试点
    // 必须串行：warm pool 每种语言只有一个容器，多个 exec 共享同一容器会互相干扰
    // （文件系统、CPU 时间片、wrapper 进程的 stdin 临时文件等）
    // 单次 exec 开销：wrapper 启动 ~5ms + 程序运行 + 2 次 memory.peak 读取 ~4ms
    // 5 个测试点 × (100ms 程序 + 10ms 开销) ≈ 550ms
    let passedCases = 0;
    let maxTime = 0;
    let maxMemory = 0;
    let firstFailStatus: SubmissionStatus | null = null;
    let firstFailError = "";
    const casesDetail: JudgeCaseDetail[] = [];
    // 是否已遇到失败点（失败点之后的测试点标记为 SKIPPED，跳过执行节省时间）
    let hasFailed = false;

    for (const tc of input.testCases) {
      // 失败后的测试点直接标记 SKIPPED，不再执行（节省判题时间）
      if (hasFailed) {
        casesDetail.push({ index: tc.index, status: "SKIPPED", time: 0, memory: 0 });
        continue;
      }

      let runResult = await execInContainer({
        container: wc.container,
        cmd: cfg.run.cmd,
        stdin: tc.input,
        workDir: wc.containerWorkDir,
        timeLimitMs: input.timeLimit,
        memoryMode,
      });

      // 容器已死（docker exec 404）：重建容器、重写源代码、重新编译、重试本测试点一次
      // 后续测试点继续使用重建后的容器，正常执行
      if (isContainerDead(runResult)) {
        try {
          await rebuildAndRewriteSource();
          // 重新编译（新容器的工作目录被清空，可执行文件已丢失）
          if (cfg.compile) {
            let compileCmd = cfg.compile.cmd;
            if (input.language === "C++" && input.o2Enabled) {
              compileCmd = cfg.compile.cmd.map((arg) =>
                arg === "-O0" ? "-O2" : arg
              );
            }
            const recompileResult = await execInContainer({
              container: wc.container,
              cmd: compileCmd,
              stdin: "",
              workDir: wc.containerWorkDir,
              timeLimitMs: 30000,
              memoryMode: "none",
            });
            if (recompileResult.exitCode !== 0) {
              // 重编译失败：本测试点标记为 RE，后续测试点 SKIPPED
              if (firstFailStatus === null) {
                firstFailStatus = "RE";
                firstFailError = `容器重建后重编译失败：${(recompileResult.stderr || recompileResult.stdout).slice(0, 500)}`;
                hasFailed = true;
              }
              casesDetail.push({ index: tc.index, status: "RE", time: 0, memory: 0 });
              continue;
            }
          }
          // 重试本测试点（用重试结果替换原结果，走下面的统一判定逻辑）
          runResult = await execInContainer({
            container: wc.container,
            cmd: cfg.run.cmd,
            stdin: tc.input,
            workDir: wc.containerWorkDir,
            timeLimitMs: input.timeLimit,
            memoryMode,
          });
        } catch (e) {
          // 重建失败：本测试点标记为 RE
          if (firstFailStatus === null) {
            firstFailStatus = "RE";
            firstFailError = `容器重建失败：${(e as Error).message}`;
            hasFailed = true;
          }
          casesDetail.push({ index: tc.index, status: "RE", time: 0, memory: 0 });
          continue;
        }
      }

      // 取最大资源消耗
      if (runResult.timeMs > maxTime) maxTime = runResult.timeMs;
      if (runResult.memoryKB > maxMemory) maxMemory = runResult.memoryKB;

      // 判定本测试点状态
      let caseStatus: JudgeCaseDetail["status"];
      if (runResult.timedOut) {
        caseStatus = "TLE";
        if (firstFailStatus === null) {
          firstFailStatus = "TLE";
          firstFailError = `测试点 #${tc.index}：运行超时（限制 ${input.timeLimit}ms）`;
          hasFailed = true;
        }
      } else if (runResult.oomKilled) {
        caseStatus = "MLE";
        if (firstFailStatus === null) {
          firstFailStatus = "MLE";
          firstFailError = `测试点 #${tc.index}：内存超限（限制 ${input.memoryLimit}MB）`;
          hasFailed = true;
        }
      } else if (runResult.exitCode !== 0) {
        caseStatus = "RE";
        if (firstFailStatus === null) {
          firstFailStatus = "RE";
          const stderr = (runResult.stderr || "").slice(0, 500);
          firstFailError = `测试点 #${tc.index}：运行时错误（exit=${runResult.exitCode}）${stderr ? "\n" + stderr : ""}`;
          hasFailed = true;
        }
      } else if (spjReady) {
        // SPJ 模式：将输入、用户输出、期望答案写入临时文件，运行校验器
        const spjDir = path.join(wc.hostWorkDir, `spj_tc_${tc.index}`);
        try {
          fs.mkdirSync(spjDir, { recursive: true });
          fs.writeFileSync(path.join(spjDir, "input.txt"), tc.input, "utf8");
          fs.writeFileSync(path.join(spjDir, "user_output.txt"), runResult.stdout, "utf8");
          fs.writeFileSync(path.join(spjDir, "expected.txt"), tc.expected, "utf8");
        } catch (e) {
          caseStatus = "RE";
          if (firstFailStatus === null) {
            firstFailStatus = "RE";
            firstFailError = `测试点 #${tc.index}：SPJ 临时文件写入失败：${(e as Error).message}`;
            hasFailed = true;
          }
          casesDetail.push({ index: tc.index, status: caseStatus, time: runResult.timeMs, memory: runResult.memoryKB });
          continue;
        }
        // 运行 SPJ 校验器：/work/spj_checker input.txt user_output.txt expected.txt
        const containerSpjDir = `${wc.containerWorkDir}/spj_tc_${tc.index}`;
        const spjResult = await execInContainer({
          container: wc.container,
          cmd: ["/work/spj_checker", `${containerSpjDir}/input.txt`, `${containerSpjDir}/user_output.txt`, `${containerSpjDir}/expected.txt`],
          stdin: "",
          workDir: wc.containerWorkDir,
          timeLimitMs: 10000, // SPJ 校验器给 10 秒
          memoryMode: "none",
        });
        if (spjResult.exitCode === 0) {
          caseStatus = "AC";
          passedCases++;
        } else {
          caseStatus = "WA";
          if (firstFailStatus === null) {
            firstFailStatus = "WA";
            const spjMsg = (spjResult.stderr || spjResult.stdout || "").slice(0, 500);
            firstFailError = `测试点 #${tc.index}：SPJ 判定答案错误（exit=${spjResult.exitCode}）${spjMsg ? "\n" + spjMsg : ""}`;
            hasFailed = true;
          }
        }
        // 清理临时文件
        try { fs.rmSync(spjDir, { recursive: true, force: true }); } catch { /* ignore */ }
      } else {
        const actual = normalizeOutput(runResult.stdout);
        const expected = normalizeOutput(tc.expected);
        if (actual === expected) {
          caseStatus = "AC";
          passedCases++;
        } else {
          caseStatus = "WA";
          if (firstFailStatus === null) {
            firstFailStatus = "WA";
            firstFailError = `测试点 #${tc.index}：答案错误\n期望：\n${tc.expected.slice(0, 500)}\n实际：\n${runResult.stdout.slice(0, 500)}`;
            hasFailed = true;
          }
        }
      }

      casesDetail.push({
        index: tc.index,
        status: caseStatus,
        time: runResult.timeMs,
        memory: runResult.memoryKB,
      });
    }

    // 7. 决定最终状态
    let status: SubmissionStatus;
    if (passedCases === totalCases) {
      status = "AC";
    } else if (firstFailStatus !== null) {
      status = firstFailStatus;
    } else {
      status = "WA";
    }

    return {
      ...baseResult,
      status,
      passedCases,
      time: maxTime,
      memory: maxMemory,
      errorMessage: status === "AC" ? undefined : firstFailError,
      casesDetail,
    };
  } finally {
    // 8. 释放容器（清理工作目录，唤醒下一个等待者）
    releaseContainer(wc);
  }
}

// ============ Docker 单次运行 ============
interface RunOnceResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  timeMs: number;
  memoryKB: number;
  timedOut: boolean;
  oomKilled: boolean;
}

// 在已存在的容器中执行命令（用于复用容器场景）
interface ExecInContainerParams {
  container: Docker.Container;
  cmd: string[];
  stdin: string;
  workDir?: string;
  timeLimitMs: number;
  memoryMode: string; // "none" | "cgroup_delta" | "vmhwm"
}

async function execInContainer(params: ExecInContainerParams): Promise<RunOnceResult> {
  // 根据内存采集模式分发到不同实现
  if (params.memoryMode === "vmhwm") {
    return execWithWrapper(params, /*useVmHwm*/ true);
  }
  if (params.memoryMode === "cgroup_delta") {
    return execWithWrapper(params, /*useVmHwm*/ false);
  }
  return execDirect(params);
}

// ===== 模式 1: none —— 直接 docker exec，不采集内存（最快） =====
async function execDirect(params: ExecInContainerParams): Promise<RunOnceResult> {
  const start = Date.now();
  const result: RunOnceResult = {
    exitCode: -1,
    stdout: "",
    stderr: "",
    timeMs: 0,
    memoryKB: 0,
    timedOut: false,
    oomKilled: false,
  };

  // ===== 直接 docker exec（最快方案） =====
  // 直接运行用户程序，stdin 通过 docker stream 传递，不套 shell wrapper。
  // 超时由 Node 端 stream.destroy() 处理（docker exec 连接断开后进程会被清理）。
  // 内存不采集（memoryKB = 0），优先保证判题速度。
  // 实测：5 测试点 ~30ms（vs shell wrapper 方案 2000ms+）

  try {
    const exec = await params.container.exec({
      Cmd: params.cmd,
      AttachStdin: true,
      AttachStdout: true,
      AttachStderr: true,
      WorkingDir: params.workDir ?? "/work",
    });

    const stream = await exec.start({ hijack: true });

    // 写入 stdin 并关闭 stdin 方向（stdout/stderr 仍可接收）
    if (params.stdin) {
      stream.write(params.stdin);
    }
    stream.end();

    // 分流收集
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    const stdout = new Writable({ write(c, _e, cb) { stdoutChunks.push(c); cb(); } });
    const stderr = new Writable({ write(c, _e, cb) { stderrChunks.push(c); cb(); } });
    params.container.modem.demuxStream(stream, stdout, stderr);

    // 超时：Node 端销毁流，docker exec 连接断开，容器内进程随之终止
    let timedOut = false;
    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      try { stream.destroy(); } catch { /* ignore */ }
    }, params.timeLimitMs);

    await new Promise<void>((resolve) => {
      stream.on("end", () => resolve());
      stream.on("close", () => resolve());
      stream.on("error", () => resolve());
    });
    clearTimeout(timeoutHandle);

    result.stdout = Buffer.concat(stdoutChunks).toString("utf8");
    result.stderr = Buffer.concat(stderrChunks).toString("utf8");
    result.timeMs = Date.now() - start;
    result.timedOut = timedOut;

    // 获取退出码
    try {
      const info = await exec.inspect();
      result.exitCode = info.ExitCode ?? -1;
    } catch {
      result.exitCode = timedOut ? 137 : -1;
    }
    result.oomKilled = !timedOut && result.exitCode === 137;
  } catch (e) {
    result.stderr = `Docker exec 异常：${(e as Error).message}`;
    result.timeMs = Date.now() - start;
  }

  return result;
}

// ===== 模式 2 & 3: cgroup_delta / vmhwm —— shell wrapper 采集内存 =====
// 关键性能修复：不 wait $KILLER（killer 在 sleep，wait 会阻塞 2 秒）
// 直接 kill $KILLER 杀掉 killer 子进程即可，避免延迟
async function execWithWrapper(params: ExecInContainerParams, useVmHwm: boolean): Promise<RunOnceResult> {
  const start = Date.now();
  const result: RunOnceResult = {
    exitCode: -1,
    stdout: "",
    stderr: "",
    timeMs: 0,
    memoryKB: 0,
    timedOut: false,
    oomKilled: false,
  };

  // stdin 编码为 base64，避免 shell 转义问题
  const stdinBase64 = Buffer.from(params.stdin ?? "", "utf8").toString("base64");
  // 后台杀手的超时：比 timeLimitMs 多 1 秒，确保 Node 端销毁流前 kill 用户程序
  const killerSec = Math.max(1, ((params.timeLimitMs + 1000) / 1000)).toFixed(2);

  // 构建 wrapper 脚本
  // 输出协议：程序 stdout 原样输出，wrapper 向 stderr 写入元数据：
  //   __EXIT__:<code>\n__MEM__:<kb>
  const wrapperScript = useVmHwm
    ? `STDIN_FILE=/tmp/.judge_stdin_$$
echo '${stdinBase64}' | base64 -d > "$STDIN_FILE"

# 后台运行用户程序
"${params.cmd.join('" "')}" < "$STDIN_FILE" &
PID=$!
rm -f "$STDIN_FILE"

# 后台杀手：超时后 SIGKILL（不 wait，避免阻塞）
( sleep ${killerSec}; kill -KILL "$PID" 2>/dev/null; ) &
KILLER=$!

# 轮询 VmHWM（sleep 0.01 避免占满 CPU，对程序速度影响 <10%）
MAX_KB=0
while kill -0 "$PID" 2>/dev/null; do
  if [ -f "/proc/$PID/status" ]; then
    H=$(grep "^VmHWM:" "/proc/$PID/status" 2>/dev/null | awk '{print $2}')
    if [ -n "$H" ] && [ "$H" -gt "$MAX_KB" ]; then
      MAX_KB=$H
    fi
  fi
  sleep 0.01
done

# 等待程序退出并获取退出码（2>/dev/null 屏蔽非零退出码）
wait "$PID" 2>/dev/null
EXIT=$?

# 直接 kill killer（不 wait，避免阻塞 2 秒）
kill "$KILLER" 2>/dev/null

echo "__EXIT__:$EXIT" >&2
echo "__MEM__:$MAX_KB" >&2`
    : `STDIN_FILE=/tmp/.judge_stdin_$$
echo '${stdinBase64}' | base64 -d > "$STDIN_FILE"

# 读取运行前的 cgroup 内存峰值作为 baseline
BASE=$(cat /sys/fs/cgroup/memory.peak 2>/dev/null || echo 0)

# 后台运行用户程序
"${params.cmd.join('" "')}" < "$STDIN_FILE" &
PID=$!
rm -f "$STDIN_FILE"

# 后台杀手：超时后 SIGKILL（不 wait，避免阻塞）
( sleep ${killerSec}; kill -KILL "$PID" 2>/dev/null; ) &
KILLER=$!

# 等待程序退出（不轮询，让程序独占 CPU）
wait "$PID" 2>/dev/null
EXIT=$?

# 直接 kill killer（不 wait，避免阻塞 2 秒）
kill "$KILLER" 2>/dev/null

# 读取运行后的 cgroup 内存峰值，差值即本次程序峰值
PEAK=$(cat /sys/fs/cgroup/memory.peak 2>/dev/null || echo 0)
if [ "$PEAK" -gt "$BASE" ]; then
  MEM=$((PEAK - BASE))
else
  MEM=0
fi

echo "__EXIT__:$EXIT" >&2
echo "__MEM__:$MEM" >&2`;

  try {
    const exec = await params.container.exec({
      Cmd: ["sh", "-c", wrapperScript],
      AttachStdin: false,
      AttachStdout: true,
      AttachStderr: true,
      WorkingDir: params.workDir ?? "/work",
    });

    const stream = await exec.start({ hijack: true });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    const stdout = new Writable({ write(c, _e, cb) { stdoutChunks.push(c); cb(); } });
    const stderr = new Writable({ write(c, _e, cb) { stderrChunks.push(c); cb(); } });
    params.container.modem.demuxStream(stream, stdout, stderr);

    // 超时兜底：wrapper 内部已有杀手，这里再设流超时防止异常
    let timedOut = false;
    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      try { stream.destroy(); } catch { /* ignore */ }
    }, params.timeLimitMs + 2000);

    await new Promise<void>((resolve) => {
      stream.on("end", () => resolve());
      stream.on("close", () => resolve());
      stream.on("error", () => resolve());
    });
    clearTimeout(timeoutHandle);

    result.stdout = Buffer.concat(stdoutChunks).toString("utf8");
    const rawStderr = Buffer.concat(stderrChunks).toString("utf8");

    // 从 stderr 解析 __EXIT__、__MEM__ 标记
    const exitMatch = rawStderr.match(/__EXIT__:(-?\d+)/);
    const memMatch = rawStderr.match(/__MEM__:(\d+)/);
    const exitCode = exitMatch ? parseInt(exitMatch[1], 10) : -1;
    const memoryKB = memMatch ? parseInt(memMatch[1], 10) : 0;

    const cleanStderr = rawStderr
      .replace(/__EXIT__:-?\d+\n?/, "")
      .replace(/__MEM__:\d+\n?/, "")
      .trim();

    result.exitCode = timedOut ? 137 : exitCode;
    result.timedOut = timedOut;
    result.stderr = cleanStderr;
    result.timeMs = Date.now() - start;
    result.memoryKB = memoryKB;
    result.oomKilled = !timedOut && exitCode === 137;
  } catch (e) {
    result.stderr = `Docker exec 异常：${(e as Error).message}`;
    result.timeMs = Date.now() - start;
  }

  return result;
}


// ============ 预热容器池 ============
// 每种语言一个长运行容器，复用执行多次提交
// 使用 Promise 队列实现互斥访问，避免并发冲突
interface WarmContainer {
  container: Docker.Container;
  language: string;
  hostWorkDir: string;
  containerWorkDir: string;
  queue: Array<() => void>;
  busy: boolean;
}

const warmContainers = new Map<string, WarmContainer>();
let warmPoolInitPromise: Promise<void> | null = null;

function langSlug(language: string): string {
  return language.toLowerCase().replace("+", "p").replace("#", "sharp");
}

// 创建一个预热容器（每个语言独占一个，工作目录绑定到主机）
async function createWarmContainer(language: string): Promise<WarmContainer> {
  const cfg = IMAGE_CONFIG[language];
  if (!cfg) throw new Error(`不支持的语言: ${language}`);

  const hostWorkDir = path.resolve(WORK_DIR, `warm-${langSlug(language)}`);
  fs.mkdirSync(hostWorkDir, { recursive: true });
  // 清空目录内容（保留目录本身）
  for (const f of fs.readdirSync(hostWorkDir)) {
    try {
      fs.rmSync(path.join(hostWorkDir, f), { recursive: true, force: true });
    } catch { /* ignore */ }
  }

  const containerWorkDir = "/work";
  const memoryLimitMB = 512; // 预热容器给 512MB（Playground 用户代码本身不需要太多）

  // CPU 限制：从 site_config 读取 judge_cpu_cores（支持小数，如 0.5 核 = 5% CPU on 10 核服务器）
  // Docker CpuQuota 单位微秒，1 核 = 100000；0.5 核 = 50000
  const cpuCores = await getJudgeCpuCores();
  const cpuQuota = Math.max(1000, Math.round(cpuCores * 100000));
  const cpuPeriod = 100000;

  const container = await docker.createContainer({
    Image: cfg.image,
    Cmd: ["sleep", "infinity"], // 永久保活
    WorkingDir: containerWorkDir,
    Labels: { "codearena-judge": "true", "codearena-lang": language },
    HostConfig: {
      Binds: [`${hostWorkDir}:${containerWorkDir}`],
      Memory: memoryLimitMB * 1024 * 1024,
      MemorySwap: memoryLimitMB * 1024 * 1024,
      CpuQuota: cpuQuota,
      CpuPeriod: cpuPeriod,
      PidsLimit: 100,
      NetworkMode: "none",
      AutoRemove: false,
    },
    OpenStdin: true,
    HostConfigUlimit: [
      { Name: "nproc", Soft: 32, Hard: 64 },
      { Name: "fsize", Soft: 64 * 1024 * 1024, Hard: 64 * 1024 * 1024 },
      // 限制单进程 CPU 时间：60 秒（防止死循环占满 CPU）
      { Name: "cpu", Soft: 60, Hard: 60 },
    ],
  } as Docker.ContainerCreateOptions);

  await container.start();

  console.log(`[warm-pool] ${language} 容器创建完成 (CPU=${cpuCores} core, quota=${cpuQuota}, mem=${memoryLimitMB}MB)`);

  return {
    container,
    language,
    hostWorkDir,
    containerWorkDir,
    queue: [],
    busy: false,
  };
}

// 获取或重建指定语言的预热容器
// 优化：跳过每次 inspect 健康检查（约 100-300ms 开销），只在 exec 失败时重建
async function getOrRecreateWarmContainer(language: string): Promise<WarmContainer> {
  let wc = warmContainers.get(language);

  if (wc) {
    // 快速路径：直接返回缓存的容器（不每次都 inspect）
    // 容器健康检查由 exec 失败时的异常处理兜底
    return wc;
  }

  // 没有缓存，创建新的
  wc = await createWarmContainer(language);
  warmContainers.set(language, wc);
  return wc;
}

// 当 exec 失败时调用：清理旧容器并重建
async function rebuildWarmContainer(language: string): Promise<WarmContainer> {
  const old = warmContainers.get(language);
  if (old) {
    try { await old.container.remove({ force: true }); } catch { /* ignore */ }
  }
  const wc = await createWarmContainer(language);
  warmContainers.set(language, wc);
  return wc;
}

// 获取容器的独占访问权（互斥锁）
async function acquireContainer(language: string): Promise<WarmContainer> {
  const wc = await getOrRecreateWarmContainer(language);

  if (!wc.busy) {
    wc.busy = true;
    return wc;
  }

  // 已被占用，加入队列等待
  await new Promise<void>((resolve) => {
    wc.queue.push(resolve);
  });
  // 此时已经获得锁，wc.busy 仍是 true 状态（在 release 中保持）
  return wc;
}

// 释放容器的独占访问权
function releaseContainer(wc: WarmContainer): void {
  // 清理工作目录内容（保留目录本身）
  try {
    for (const f of fs.readdirSync(wc.hostWorkDir)) {
      try {
        fs.rmSync(path.join(wc.hostWorkDir, f), { recursive: true, force: true });
      } catch { /* ignore */ }
    }
  } catch { /* ignore */ }

  // 唤醒队列中的下一个等待者
  const next = wc.queue.shift();
  if (next) {
    next();
    // busy 保持 true，直接交接给下一个
  } else {
    wc.busy = false;
  }
}

// 获取当前 warm pool 中所有容器 ID（包括正在使用和空闲的）
// 用作定时清理的白名单：即使容器已 Exited（OOM/异常），只要还在 warmContainers Map 中，
// 就不能被定时清理删除——否则下次 acquireContainer 拿到的是已删除容器，exec 会 404。
// 容器的真正清理由 rebuildWarmContainer 负责（exec 失败时触发重建）。
export function getActiveContainerIds(): string[] {
  const ids: string[] = [];
  for (const wc of warmContainers.values()) {
    try {
      if (wc.container.id) ids.push(wc.container.id);
    } catch { /* container 已失效，跳过 */ }
  }
  return ids;
}

// 清理遗留的判题容器（孤儿容器）
// 用途：
//   1. initWarmPool 启动时调用一次（includeRunning=true，清理上次进程遗留的所有容器）
//   2. judge-worker 定时调用（includeRunning=false + excludeIds=活跃白名单，安全清理）
// 实现说明：用 docker CLI 而非 docker.listContainers()，因为本服务器的 Docker Engine
// API 在带 filters 参数时返回不全（只返回 1 个，实际有 13 个），CLI 不受此 bug 影响。
//   - Running：上次进程被 SIGKILL 时未及时销毁的活跃容器
//   - Exited：因 OOM/异常退出产生的死容器，不清理会持续累积（docker rm 才能真正释放）
//
// 安全策略（定时清理模式）：
//   - includeRunning=false：只清理 Exited 状态容器，绝不杀正在运行的容器
//   - excludeIds：即使容器 Exited，只要在 warm pool Map 中（可能下次判题要用），也跳过
//   这样即使定时清理时机不巧（容器刚好在 OOM 和 rebuild 之间），也不会误删
export function cleanupOrphanedContainers(options?: {
  includeRunning?: boolean;
  excludeIds?: string[];
}): { removed: number; running: number; stopped: number; skipped: number } {
  const includeRunning = options?.includeRunning ?? true;
  // 白名单：长格式（full ID）和短格式（12 字符）都要匹配，因为 docker ps -aq 返回短 ID，
  // 而 dockerode container.id 是完整 ID
  const excludeSet = new Set<string>();
  for (const id of options?.excludeIds ?? []) {
    excludeSet.add(id);
    if (id.length > 12) excludeSet.add(id.slice(0, 12));
  }

  try {
    // 列出所有带 codearena-judge=true 标签的容器（含运行中和已停止的）
    const output = execSync(
      'docker ps -aq --filter label=codearena-judge=true',
      { encoding: "utf8", timeout: 10_000 },
    ).trim();
    if (!output) return { removed: 0, running: 0, stopped: 0, skipped: 0 };

    const allIds = output.split("\n").filter(Boolean);
    // 统计运行中/已停止的数量（用于日志），并根据 includeRunning 决定要删除哪些
    let running = 0;
    let stopped = 0;
    let skipped = 0;
    const idsToRemove: string[] = [];
    for (const id of allIds) {
      // 白名单检查（优先于状态检查，确保 warm pool 容器绝不被清理）
      if (excludeSet.has(id)) {
        skipped++;
        continue;
      }
      try {
        const state = execSync(
          `docker inspect --format "{{.State.Status}}" ${id}`,
          { encoding: "utf8", timeout: 5_000 },
        ).trim();
        if (state === "running") {
          running++;
          // 定时清理模式（includeRunning=false）下，跳过 Running 容器，
          // 因为它们很可能是 warm pool 中正在判题的活跃容器
          if (includeRunning) idsToRemove.push(id);
        } else {
          stopped++;
          idsToRemove.push(id); // Exited 状态的总是清理（除非在白名单中，已在上面跳过）
        }
      } catch { /* inspect 失败，跳过这个容器 */ }
    }

    if (idsToRemove.length === 0) {
      // 没有需要清理的（可能是定时清理模式下所有容器都在运行或被白名单排除）
      return { removed: 0, running, stopped, skipped };
    }

    console.log(
      `[warm-pool] 发现 ${allIds.length} 个判题容器（运行中 ${running}，已停止 ${stopped}，白名单跳过 ${skipped}），本次将清理 ${idsToRemove.length} 个...`,
    );
    // 批量强制删除（-f 会先 stop 再 rm，对 Running 和 Exited 都适用）
    execSync(`docker rm -f ${idsToRemove.join(" ")}`, {
      encoding: "utf8",
      timeout: 30_000,
      stdio: ["ignore", "ignore", "ignore"], // 丢弃 stderr 避免噪音
    });
    console.log(`[warm-pool] 容器清理完成（移除 ${idsToRemove.length} 个）`);
    return { removed: idsToRemove.length, running, stopped, skipped };
  } catch (e) {
    console.warn(`[warm-pool] 清理旧容器失败（忽略）:`, (e as Error).message);
    return { removed: 0, running: 0, stopped: 0, skipped: 0 };
  }
}

// 初始化预热池（服务启动时调用一次）
export async function initWarmPool(): Promise<void> {
  if (warmPoolInitPromise) return warmPoolInitPromise;
  warmPoolInitPromise = (async () => {
    const languages = Object.keys(IMAGE_CONFIG);
    console.log(`[warm-pool] 预创建 ${languages.length} 个容器...`);

    // 清理上次进程遗留的旧判题容器
    cleanupOrphanedContainers();

    await Promise.all(languages.map(async (lang) => {
      try {
        const wc = await createWarmContainer(lang);
        warmContainers.set(lang, wc);
        console.log(`[warm-pool] ${lang} 容器就绪 (id=${wc.container.id.slice(0, 12)})`);
      } catch (e) {
        console.error(`[warm-pool] ${lang} 容器创建失败:`, (e as Error).message);
      }
    }));

    console.log(`[warm-pool] 初始化完成，共 ${warmContainers.size}/${languages.length} 个容器就绪`);
  })();
  return warmPoolInitPromise;
}

// 重建所有预热容器（管理员修改 CPU 配置后调用）
// 等待所有正在执行的任务完成（队列排空），然后销毁旧容器，按新配置重建
export async function rebuildAllWarmContainers(): Promise<{
  rebuilt: string[];
  failed: { language: string; error: string }[];
  cpuCores: number;
}> {
  // 先刷新缓存，确保读到最新配置
  invalidateJudgeCpuCoresCache();
  const cpuCores = await getJudgeCpuCores();
  console.log(`[warm-pool] 开始重建所有容器，目标 CPU=${cpuCores} 核`);

  const languages = Array.from(warmContainers.keys());
  const rebuilt: string[] = [];
  const failed: { language: string; error: string }[] = [];

  // 串行处理：等每个容器空闲后销毁重建
  for (const lang of languages) {
    const old = warmContainers.get(lang);
    if (old) {
      // 等待容器空闲（最多等 30 秒）
      const waitStart = Date.now();
      while (old.busy && Date.now() - waitStart < 30_000) {
        await new Promise((r) => setTimeout(r, 200));
      }
      // 强制销毁旧容器
      try { await old.container.remove({ force: true }); } catch { /* ignore */ }
      warmContainers.delete(lang);
    }
    try {
      const wc = await createWarmContainer(lang);
      warmContainers.set(lang, wc);
      rebuilt.push(lang);
    } catch (e) {
      failed.push({ language: lang, error: (e as Error).message });
      console.error(`[warm-pool] ${lang} 容器重建失败:`, (e as Error).message);
    }
  }

  console.log(`[warm-pool] 重建完成: 成功 ${rebuilt.length}/${languages.length}，失败 ${failed.length}`);
  return { rebuilt, failed, cpuCores };
}

// ============ 输出规范化 ============
// 统一行尾、去除首尾空白、去除行尾多余空格
function normalizeOutput(s: string): string {
  return s
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.replace(/\s+$/g, ""))
    .join("\n")
    .replace(/\n+$/g, "")
    .trim();
}

// ============ 本地工具链配置（非 Docker） ============
// 使用服务器原生编译器/解释器，通过 rlimit + 降权 + 超时 + 内存监控实现沙箱
const LOCAL_CONFIG: Record<string, {
  compile?: { cmd: (workDir: string) => string[]; output: string };
  run: (workDir: string) => string[];
  ext: string;
}> = {
  "C++": {
    compile: {
      cmd: (wd) => ["g++", "-O0", "-std=c++17", "-o", path.join(wd, "main"), path.join(wd, "main.cpp"), "-lm"],
      output: "main",
    },
    run: (wd) => [path.join(wd, "main")],
    ext: "cpp",
  },
  Python: {
    run: (wd) => ["python3", path.join(wd, "main.py")],
    ext: "py",
  },
  Java: {
    compile: {
      cmd: (wd) => ["javac", "-d", wd, path.join(wd, "Main.java")],
      output: "Main.class",
    },
    run: (wd) => ["java", "-cp", wd, "Main"],
    ext: "java",
  },
  JavaScript: {
    run: (wd) => ["node", path.join(wd, "main.js")],
    ext: "js",
  },
};

// 本地沙箱工作目录
const LOCAL_SANDBOX_DIR = path.resolve(WORK_DIR, "local-sandbox");

// nobody 用户 uid/gid（Linux 固定值 65534）
const NOBODY_UID = 65534;
const NOBODY_GID = 65534;

// 检测当前进程是否以 root 运行（决定能否降权）
function isRunningAsRoot(): boolean {
  try {
    return process.getuid?.() === 0;
  } catch {
    return false;
  }
}

// 本地沙箱单次运行结果（与 RunOnceResult 兼容）
interface LocalRunResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  timeMs: number;
  memoryKB: number;
  timedOut: boolean;
  oomKilled: boolean;
}

// 在本地沙箱中运行一个命令（带超时、内存限制、降权）
async function runLocalSandbox(
  cmd: string[],
  stdin: string,
  workDir: string,
  timeLimitMs: number,
  memoryLimitMB: number,
): Promise<LocalRunResult> {
  const { spawn } = await import("child_process");
  const start = Date.now();
  const result: LocalRunResult = {
    exitCode: -1, stdout: "", stderr: "",
    timeMs: 0, memoryKB: 0, timedOut: false, oomKilled: false,
  };

  const isRoot = isRunningAsRoot();
  const child = spawn(cmd[0], cmd.slice(1), {
    cwd: workDir,
    stdio: ["pipe", "pipe", "pipe"],
    env: {
      PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
      HOME: workDir,
      LANG: "C.UTF-8",
      LC_ALL: "C.UTF-8",
    },
    // root 运行时降权到 nobody，非 root 时使用当前用户
    ...(isRoot ? { uid: NOBODY_UID, gid: NOBODY_GID } : {}),
  });

  // 写入 stdin
  try {
    child.stdin.write(stdin);
    child.stdin.end();
  } catch { /* ignore */ }

  let stdoutBuf = "";
  let stderrBuf = "";
  child.stdout.on("data", (d: Buffer) => { stdoutBuf += d.toString(); });
  child.stderr.on("data", (d: Buffer) => { stderrBuf += d.toString(); });

  // 超时杀手
  let timedOut = false;
  const killer = setTimeout(() => {
    timedOut = true;
    try { child.kill("SIGKILL"); } catch { /* ignore */ }
  }, timeLimitMs);

  // 内存监控：轮询 /proc/<pid>/status 的 VmRSS
  let maxMemoryKB = 0;
  let oomKilled = false;
  const memLimitKB = memoryLimitMB * 1024;
  const memMonitor = setInterval(() => {
    try {
      // 读取子进程及其所有子进程的 VmRSS（用户代码可能 fork 子进程）
      const status = fs.readFileSync(`/proc/${child.pid}/status`, "utf8");
      const match = status.match(/VmRSS:\s+(\d+)/);
      if (match) {
        const rss = parseInt(match[1]); // KB
        if (rss > maxMemoryKB) maxMemoryKB = rss;
        if (rss > memLimitKB) {
          oomKilled = true;
          try { child.kill("SIGKILL"); } catch { /* ignore */ }
        }
      }
    } catch { /* 进程可能已退出 */ }
  }, 50);

  // 等待进程退出
  await new Promise<void>((resolve) => {
    child.on("exit", () => resolve());
    child.on("error", () => resolve());
  });

  clearTimeout(killer);
  clearInterval(memMonitor);

  result.timeMs = Date.now() - start;
  result.stdout = stdoutBuf;
  result.stderr = stderrBuf;
  result.memoryKB = maxMemoryKB;
  result.timedOut = timedOut;
  result.oomKilled = oomKilled;
  // SIGKILL 退出码为 null → 记为 -1（非 0），但 timedOut/oomKilled 标志已区分原因
  result.exitCode = child.exitCode ?? -1;

  return result;
}

// ============ 本地沙箱引擎判题 ============
async function judgeWithLocalSandbox(input: JudgeInput): Promise<JudgeResult> {
  const createdAt = Date.now();
  const totalCases = input.testCases.length;
  const baseResult: Omit<JudgeResult, "status" | "passedCases" | "time" | "memory" | "errorMessage"> = {
    id: input.submissionId,
    problemId: input.problemId,
    userId: input.userId,
    language: input.language,
    totalCases,
    createdAt,
    contestId: input.contestId,
  };

  // 1. 校验语言
  const cfg = LOCAL_CONFIG[input.language];
  if (!cfg) {
    return { ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0, errorMessage: `本地沙箱不支持的语言：${input.language}` };
  }

  // 2. 代码基础校验
  if (!input.code || input.code.trim().length < 2) {
    return { ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0, errorMessage: "代码为空或过短" };
  }
  if (totalCases === 0) {
    return { ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0, errorMessage: "题目没有测试数据" };
  }

  // 3. 创建隔离工作目录
  const workDir = path.resolve(LOCAL_SANDBOX_DIR, `judge-${input.submissionId}-${Date.now()}`);
  try {
    fs.mkdirSync(workDir, { recursive: true });
  } catch (e) {
    return { ...baseResult, status: "RE", passedCases: 0, time: 0, memory: 0, errorMessage: `创建工作目录失败：${(e as Error).message}` };
  }

  try {
    // 写入用户源代码
    const srcFile = input.language === "Java" ? "Main.java" : `main.${cfg.ext}`;
    fs.writeFileSync(path.join(workDir, srcFile), input.code, "utf8");

    // root 运行时需要让 nobody 可读写工作目录
    if (isRunningAsRoot()) {
      try { fs.chmodSync(workDir, 0o777); } catch { /* ignore */ }
    }

    // 4. 编译（若有）
    if (cfg.compile) {
      let compileCmd = cfg.compile.cmd(workDir);
      // C++ -O2 开关
      if (input.language === "C++" && input.o2Enabled) {
        compileCmd = compileCmd.map((arg) => (arg === "-O0" ? "-O2" : arg));
      }
      const compileResult = await runLocalSandbox(compileCmd, "", workDir, 30000, 1024);
      if (compileResult.exitCode !== 0) {
        const compileError = compileResult.stderr || compileResult.stdout || "编译失败（无错误输出）";
        const trimmed = compileError.length > 4000 ? compileError.slice(0, 4000) + "\n... (truncated)" : compileError;
        return { ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0, errorMessage: trimmed };
      }
    }

    // 5. SPJ 校验器编译（若启用）
    let spjReady = false;
    let spjCheckerPath = "";
    if (input.spjEnabled && input.spjChecker) {
      const spjSrc = path.join(workDir, "spj_checker.cpp");
      fs.writeFileSync(spjSrc, input.spjChecker, "utf8");
      spjCheckerPath = path.join(workDir, "spj_checker");
      const spjCompileResult = await runLocalSandbox(
        ["g++", "-O2", "-std=c++17", "-o", spjCheckerPath, spjSrc, "-lm"],
        "", workDir, 30000, 1024,
      );
      if (spjCompileResult.exitCode !== 0) {
        const spjErr = spjCompileResult.stderr || spjCompileResult.stdout || "SPJ 校验器编译失败";
        const trimmed = spjErr.length > 4000 ? spjErr.slice(0, 4000) + "\n... (truncated)" : spjErr;
        return { ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0, errorMessage: `SPJ 校验器编译失败：\n${trimmed}` };
      }
      spjReady = true;
    }

    // 6. 串行运行测试点
    let passedCases = 0;
    let maxTime = 0;
    let maxMemory = 0;
    let firstFailStatus: SubmissionStatus | null = null;
    let firstFailError = "";
    const casesDetail: JudgeCaseDetail[] = [];
    let hasFailed = false;

    for (const tc of input.testCases) {
      if (hasFailed) {
        casesDetail.push({ index: tc.index, status: "SKIPPED", time: 0, memory: 0 });
        continue;
      }

      const runCmd = cfg.run(workDir);
      const runResult = await runLocalSandbox(runCmd, tc.input, workDir, input.timeLimit, input.memoryLimit);

      if (runResult.timeMs > maxTime) maxTime = runResult.timeMs;
      if (runResult.memoryKB > maxMemory) maxMemory = runResult.memoryKB;

      let caseStatus: JudgeCaseDetail["status"];
      if (runResult.timedOut) {
        caseStatus = "TLE";
        if (firstFailStatus === null) {
          firstFailStatus = "TLE";
          firstFailError = `测试点 #${tc.index}：运行超时（限制 ${input.timeLimit}ms）`;
          hasFailed = true;
        }
      } else if (runResult.oomKilled) {
        caseStatus = "MLE";
        if (firstFailStatus === null) {
          firstFailStatus = "MLE";
          firstFailError = `测试点 #${tc.index}：内存超限（限制 ${input.memoryLimit}MB）`;
          hasFailed = true;
        }
      } else if (runResult.exitCode !== 0) {
        caseStatus = "RE";
        if (firstFailStatus === null) {
          firstFailStatus = "RE";
          const stderr = (runResult.stderr || "").slice(0, 500);
          firstFailError = `测试点 #${tc.index}：运行时错误（exit=${runResult.exitCode}）${stderr ? "\n" + stderr : ""}`;
          hasFailed = true;
        }
      } else if (spjReady) {
        // SPJ 模式：写临时文件，运行校验器
        const spjDir = path.join(workDir, `spj_tc_${tc.index}`);
        try {
          fs.mkdirSync(spjDir, { recursive: true });
          fs.writeFileSync(path.join(spjDir, "input.txt"), tc.input, "utf8");
          fs.writeFileSync(path.join(spjDir, "user_output.txt"), runResult.stdout, "utf8");
          fs.writeFileSync(path.join(spjDir, "expected.txt"), tc.expected, "utf8");
          if (isRunningAsRoot()) {
            try { fs.chmodSync(spjDir, 0o777); } catch { /* ignore */ }
          }
        } catch (e) {
          caseStatus = "RE";
          if (firstFailStatus === null) {
            firstFailStatus = "RE";
            firstFailError = `测试点 #${tc.index}：SPJ 临时文件写入失败：${(e as Error).message}`;
            hasFailed = true;
          }
          casesDetail.push({ index: tc.index, status: caseStatus, time: runResult.timeMs, memory: runResult.memoryKB });
          continue;
        }
        const spjResult = await runLocalSandbox(
          [spjCheckerPath, path.join(spjDir, "input.txt"), path.join(spjDir, "user_output.txt"), path.join(spjDir, "expected.txt")],
          "", workDir, 10000, 512,
        );
        if (spjResult.exitCode === 0) {
          caseStatus = "AC";
          passedCases++;
        } else {
          caseStatus = "WA";
          if (firstFailStatus === null) {
            firstFailStatus = "WA";
            const spjMsg = (spjResult.stderr || spjResult.stdout || "").slice(0, 500);
            firstFailError = `测试点 #${tc.index}：SPJ 判定答案错误（exit=${spjResult.exitCode}）${spjMsg ? "\n" + spjMsg : ""}`;
            hasFailed = true;
          }
        }
        try { fs.rmSync(spjDir, { recursive: true, force: true }); } catch { /* ignore */ }
      } else {
        const actual = normalizeOutput(runResult.stdout);
        const expected = normalizeOutput(tc.expected);
        if (actual === expected) {
          caseStatus = "AC";
          passedCases++;
        } else {
          caseStatus = "WA";
          if (firstFailStatus === null) {
            firstFailStatus = "WA";
            firstFailError = `测试点 #${tc.index}：答案错误\n期望：\n${tc.expected.slice(0, 500)}\n实际：\n${runResult.stdout.slice(0, 500)}`;
            hasFailed = true;
          }
        }
      }

      casesDetail.push({
        index: tc.index,
        status: caseStatus,
        time: runResult.timeMs,
        memory: runResult.memoryKB,
      });
    }

    // 7. 决定最终状态
    let status: SubmissionStatus;
    if (passedCases === totalCases) {
      status = "AC";
    } else if (firstFailStatus !== null) {
      status = firstFailStatus;
    } else {
      status = "WA";
    }

    return {
      ...baseResult,
      status,
      passedCases,
      time: maxTime,
      memory: maxMemory,
      errorMessage: status === "AC" ? undefined : firstFailError,
      casesDetail,
    };
  } finally {
    // 8. 清理工作目录
    try { fs.rmSync(workDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

// ============ WASM 引擎判题 ============
// 使用 wasmtime 运行 WASM 模块，C++ 通过 clang --target=wasm32-wasi 编译
// 其他语言暂不支持，返回 CE 错误
async function judgeWithWasm(input: JudgeInput): Promise<JudgeResult> {
  const createdAt = Date.now();
  const totalCases = input.testCases.length;
  const baseResult: Omit<JudgeResult, "status" | "passedCases" | "time" | "memory" | "errorMessage"> = {
    id: input.submissionId,
    problemId: input.problemId,
    userId: input.userId,
    language: input.language,
    totalCases,
    createdAt,
    contestId: input.contestId,
  };

  // 1. 代码基础校验
  if (!input.code || input.code.trim().length < 2) {
    return { ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0, errorMessage: "代码为空或过短" };
  }
  if (totalCases === 0) {
    return { ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0, errorMessage: "题目没有测试数据" };
  }

  // 2. 检查 wasmtime 是否可用
  let wasmtimePath: string;
  try {
    wasmtimePath = execSync("which wasmtime 2>/dev/null", { encoding: "utf8" }).trim();
    if (!wasmtimePath) throw new Error("not found");
  } catch {
    return {
      ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0,
      errorMessage: "WASM 引擎不可用：服务器未安装 wasmtime。请安装 wasmtime（如 `curl https://wasmtime.dev/install.sh -sSf | bash`）后重试。",
    };
  }

  // 3. 仅支持 C++（通过 clang 编译到 wasm32-wasi）
  if (input.language !== "C++") {
    return {
      ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0,
      errorMessage: `WASM 引擎暂不支持 ${input.language}，目前仅支持 C++（通过 clang --target=wasm32-wasi 编译）。`,
    };
  }

  // 4. 检查 clang 是否支持 wasm32-wasi target
  let clangPath: string;
  let wasiSysroot: string | undefined;
  try {
    clangPath = execSync("which clang++ 2>/dev/null", { encoding: "utf8" }).trim();
    if (!clangPath) throw new Error("clang++ not found");
    // 查找 wasi-sysroot
    const candidates = [
      "/usr/lib/wasi-sysroot",
      "/opt/wasi-sysroot",
      process.env.WASI_SYSROOT || "",
    ].filter(Boolean);
    wasiSysroot = candidates.find((p) => fs.existsSync(p));
    if (!wasiSysroot) {
      return {
        ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0,
        errorMessage: "WASM 引擎不可用：未找到 wasi-sysroot。请安装 wasi-libc（如 `apt install wasi-libc` 或设置 WASI_SYSROOT 环境变量）。",
      };
    }
  } catch {
    return {
      ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0,
      errorMessage: "WASM 引擎不可用：服务器未安装 clang++。请安装 clang 后重试。",
    };
  }

  // 5. 创建工作目录
  const workDir = path.resolve(WORK_DIR, "wasm", `judge-${input.submissionId}-${Date.now()}`);
  try {
    fs.mkdirSync(workDir, { recursive: true });
  } catch (e) {
    return { ...baseResult, status: "RE", passedCases: 0, time: 0, memory: 0, errorMessage: `创建工作目录失败：${(e as Error).message}` };
  }

  try {
    // 写入用户代码
    const srcFile = path.join(workDir, "main.cpp");
    fs.writeFileSync(srcFile, input.code, "utf8");
    const wasmFile = path.join(workDir, "main.wasm");

    // 6. 编译到 WASM
    const o2Flag = input.o2Enabled ? "-O2" : "-O0";
    const compileCmd = [
      clangPath, o2Flag, "--target=wasm32-wasi",
      `--sysroot=${wasiSysroot}`,
      "-o", wasmFile, srcFile, "-lm",
    ];
    const compileResult = await runLocalSandbox(compileCmd, "", workDir, 30000, 1024);
    if (compileResult.exitCode !== 0) {
      const compileError = compileResult.stderr || compileResult.stdout || "编译失败（无错误输出）";
      const trimmed = compileError.length > 4000 ? compileError.slice(0, 4000) + "\n... (truncated)" : compileError;
      return { ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0, errorMessage: trimmed };
    }

    // 7. SPJ 校验器（WASM 模式暂不支持 SPJ，因为校验器也是 C++ 需要编译到 wasm）
    if (input.spjEnabled && input.spjChecker) {
      return {
        ...baseResult, status: "CE", passedCases: 0, time: 0, memory: 0,
        errorMessage: "WASM 引擎暂不支持 SPJ 特殊评测。请切换到 Docker 或本地沙箱引擎。",
      };
    }

    // 8. 串行运行测试点
    let passedCases = 0;
    let maxTime = 0;
    let maxMemory = 0;
    let firstFailStatus: SubmissionStatus | null = null;
    let firstFailError = "";
    const casesDetail: JudgeCaseDetail[] = [];
    let hasFailed = false;

    for (const tc of input.testCases) {
      if (hasFailed) {
        casesDetail.push({ index: tc.index, status: "SKIPPED", time: 0, memory: 0 });
        continue;
      }

      // wasmtime 运行 wasm：--dir 限制文件访问，--max-memory 限制内存
      const memLimitBytes = input.memoryLimit * 1024 * 1024;
      const runCmd = [
        wasmtimePath,
        "--dir", workDir,
        "--max-memory", String(memLimitBytes),
        "--wasm-features=wasi",
        wasmFile,
      ];
      const runResult = await runLocalSandbox(runCmd, tc.input, workDir, input.timeLimit, input.memoryLimit);

      if (runResult.timeMs > maxTime) maxTime = runResult.timeMs;
      if (runResult.memoryKB > maxMemory) maxMemory = runResult.memoryKB;

      let caseStatus: JudgeCaseDetail["status"];
      if (runResult.timedOut) {
        caseStatus = "TLE";
        if (firstFailStatus === null) {
          firstFailStatus = "TLE";
          firstFailError = `测试点 #${tc.index}：运行超时（限制 ${input.timeLimit}ms）`;
          hasFailed = true;
        }
      } else if (runResult.oomKilled) {
        caseStatus = "MLE";
        if (firstFailStatus === null) {
          firstFailStatus = "MLE";
          firstFailError = `测试点 #${tc.index}：内存超限（限制 ${input.memoryLimit}MB）`;
          hasFailed = true;
        }
      } else if (runResult.exitCode !== 0) {
        caseStatus = "RE";
        if (firstFailStatus === null) {
          firstFailStatus = "RE";
          const stderr = (runResult.stderr || "").slice(0, 500);
          firstFailError = `测试点 #${tc.index}：运行时错误（exit=${runResult.exitCode}）${stderr ? "\n" + stderr : ""}`;
          hasFailed = true;
        }
      } else {
        const actual = normalizeOutput(runResult.stdout);
        const expected = normalizeOutput(tc.expected);
        if (actual === expected) {
          caseStatus = "AC";
          passedCases++;
        } else {
          caseStatus = "WA";
          if (firstFailStatus === null) {
            firstFailStatus = "WA";
            firstFailError = `测试点 #${tc.index}：答案错误\n期望：\n${tc.expected.slice(0, 500)}\n实际：\n${runResult.stdout.slice(0, 500)}`;
            hasFailed = true;
          }
        }
      }

      casesDetail.push({
        index: tc.index,
        status: caseStatus,
        time: runResult.timeMs,
        memory: runResult.memoryKB,
      });
    }

    // 9. 决定最终状态
    let status: SubmissionStatus;
    if (passedCases === totalCases) {
      status = "AC";
    } else if (firstFailStatus !== null) {
      status = firstFailStatus;
    } else {
      status = "WA";
    }

    return {
      ...baseResult,
      status,
      passedCases,
      time: maxTime,
      memory: maxMemory,
      errorMessage: status === "AC" ? undefined : firstFailError,
      casesDetail,
    };
  } finally {
    // 10. 清理工作目录
    try { fs.rmSync(workDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

// ============ 读取题目测试数据 ============
export function loadTestCasesFromDisk(problemId: number): { index: number; input: string; expected: string }[] {
  const dir = path.join(TESTCASES_DIR, String(problemId));
  if (!fs.existsSync(dir)) {
    return [];
  }
  const files = fs.readdirSync(dir);
  const indexMap = new Map<number, { input: string; expected: string }>();
  for (const f of files) {
    const m = f.match(/^(\d+)\.(in|ans)$/);
    if (!m) continue;
    const idx = Number(m[1]);
    const type = m[2];
    if (!indexMap.has(idx)) {
      indexMap.set(idx, { input: "", expected: "" });
    }
    const item = indexMap.get(idx)!;
    const content = fs.readFileSync(path.join(dir, f), "utf8");
    if (type === "in") item.input = content;
    else item.expected = content;
  }
  return Array.from(indexMap.entries())
    .map(([index, v]) => ({ index, input: v.input, expected: v.expected }))
    .sort((a, b) => a.index - b.index);
}

// ============ 自定义运行（不判题，不入库） ============
// Playground 专用：使用无锁通道 + 唯一文件名，允许并发执行
export interface RunCodeInput {
  language: string;
  code: string;
  stdin: string;
  timeLimitMs?: number;
  memoryLimitMB?: number;
}

export interface RunCodeResult {
  ok: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
  timeMs: number;
  memoryKB: number;
  timedOut: boolean;
  oomKilled: boolean;
  errorMessage?: string;
}

// 生成唯一任务 ID（用于隔离并发请求的文件）
function uniqueId(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function runCode(input: RunCodeInput): Promise<RunCodeResult> {
  const result: RunCodeResult = {
    ok: false,
    exitCode: -1,
    stdout: "",
    stderr: "",
    timeMs: 0,
    memoryKB: 0,
    timedOut: false,
    oomKilled: false,
  };

  // 1. 校验语言
  const cfg = IMAGE_CONFIG[input.language as keyof typeof IMAGE_CONFIG];
  if (!cfg) {
    return { ...result, errorMessage: `不支持的语言：${input.language}` };
  }

  // 2. 代码基础校验
  if (!input.code || input.code.trim().length < 2) {
    return { ...result, errorMessage: "代码为空或过短" };
  }

  const timeLimitMs = input.timeLimitMs ?? 5000;

  // 3. 获取预热容器（无锁，仅确保容器存在）
  let wc: WarmContainer;
  try {
    wc = await getOrRecreateWarmContainer(input.language);
  } catch (e) {
    return { ...result, errorMessage: `容器获取失败：${(e as Error).message}` };
  }

  // 工具函数：如果 exec 返回 "Docker exec 异常"（容器可能已死），重建并重试一次
  const execWithRetry = async (params: {
    cmd: string[];
    stdin: string;
    workDir: string;
    timeLimitMs: number;
  }): Promise<RunOnceResult> => {
    const r = await execInContainer({
      container: wc.container,
      cmd: params.cmd,
      stdin: params.stdin,
      workDir: params.workDir,
      timeLimitMs: params.timeLimitMs,
      memoryMode: "none", // playground 不采集内存
    });
    // 检测容器异常（exitCode=-1 + stderr 包含异常标记）
    if (r.exitCode === -1 && r.stderr.includes("Docker exec 异常")) {
      try {
        wc = await rebuildWarmContainer(input.language);
        return await execInContainer({
          container: wc.container,
          cmd: params.cmd,
          stdin: params.stdin,
          workDir: params.workDir,
          timeLimitMs: params.timeLimitMs,
          memoryMode: "none",
        });
      } catch {
        return r; // 重建失败，返回原始错误
      }
    }
    return r;
  };

  // 4. 为本次运行生成唯一文件名，避免并发冲突
  //    目录结构：/work/run-<id>/main.cpp + /work/run-<id>/main（可执行）
  const taskId = uniqueId();
  const taskDir = `run-${taskId}`;
  const hostTaskDir = path.join(wc.hostWorkDir, taskDir);
  const containerTaskDir = `${wc.containerWorkDir}/${taskDir}`;
  try {
    fs.mkdirSync(hostTaskDir, { recursive: true });
  } catch (e) {
    return { ...result, errorMessage: `创建任务目录失败：${(e as Error).message}` };
  }

  // 异步清理定时器（5 分钟后兜底清理，防止异常遗漏）
  const cleanupTimer = setTimeout(() => {
    try {
      fs.rmSync(hostTaskDir, { recursive: true, force: true });
    } catch { /* ignore */ }
  }, 5 * 60 * 1000);

  try {
    // 5. 写入用户代码到任务子目录
    const srcFile = sourceFilename(input.language, cfg.ext);
    try {
      fs.writeFileSync(path.join(hostTaskDir, srcFile), input.code, "utf8");
    } catch (e) {
      return { ...result, errorMessage: `写入代码失败：${(e as Error).message}` };
    }

    // 6. 编译（若有）—— 在任务子目录中编译
    if (cfg.compile) {
      // 替换编译命令中的路径，使其指向任务子目录
      const compileCmd = cfg.compile.cmd.map((arg) => {
        if (arg === "/work/main.cpp") return `${containerTaskDir}/main.cpp`;
        if (arg === "/work/Main.java") return `${containerTaskDir}/Main.java`;
        if (arg === "/work/main") return `${containerTaskDir}/main`;
        if (arg === "/work") return containerTaskDir;
        return arg;
      });
      const compileResult = await execWithRetry({
        cmd: compileCmd,
        stdin: "",
        workDir: containerTaskDir,
        timeLimitMs: 30000,
      });
      if (compileResult.exitCode !== 0) {
        const compileError = compileResult.stderr || compileResult.stdout || "编译失败（无错误输出）";
        const trimmed = compileError.length > 4000 ? compileError.slice(0, 4000) + "\n... (truncated)" : compileError;
        return { ...result, errorMessage: trimmed };
      }
    }

    // 7. 运行一次（使用用户提供的 stdin）
    const runCmd = cfg.run.cmd.map((arg) => {
      if (arg === "/work/main") return `${containerTaskDir}/main`;
      if (arg === "/work/main.py") return `${containerTaskDir}/main.py`;
      if (arg === "/work/main.js") return `${containerTaskDir}/main.js`;
      if (arg === "/work") return containerTaskDir;
      if (arg === "Main") return "Main"; // Java 类名保持不变
      return arg;
    });
    const runResult = await execWithRetry({
      cmd: runCmd,
      stdin: input.stdin,
      workDir: containerTaskDir,
      timeLimitMs,
    });

    // stdout 截断到 64KB
    const MAX_OUT = 64 * 1024;
    let stdout = runResult.stdout;
    if (stdout.length > MAX_OUT) stdout = stdout.slice(0, MAX_OUT) + "\n... (truncated)";
    let stderr = runResult.stderr;
    if (stderr.length > MAX_OUT) stderr = stderr.slice(0, MAX_OUT) + "\n... (truncated)";

    return {
      ok: true,
      exitCode: runResult.exitCode,
      stdout,
      stderr,
      timeMs: runResult.timeMs,
      memoryKB: runResult.memoryKB,
      timedOut: runResult.timedOut,
      oomKilled: runResult.oomKilled,
    };
  } finally {
    clearTimeout(cleanupTimer);
    // 同步清理任务目录
    try {
      fs.rmSync(hostTaskDir, { recursive: true, force: true });
    } catch { /* ignore */ }
  }
}
