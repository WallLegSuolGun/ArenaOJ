import { useEffect, useRef, useState } from "react";
import { useParams, Link, useNavigate, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft, ChevronRight, Play, Send, RotateCcw,
  Clock, HardDrive, CheckCircle2, XCircle, AlertCircle, Loader2, Terminal,
  Save, Download, Upload, Copy, Settings, Check, FileCode2, Code2,
  Star, EyeOff, Globe, Lock, X, Users,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import { useModal } from "@/components/ui/Modal";
import type { Problem, Submission, Language } from "@/types";
import { DifficultyTag, StatusPill } from "@/components/ui/Tags";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import CodeEditor, { DEFAULT_SNIPPETS } from "@/components/problem/CodeEditor";
import CommunityPanel from "@/components/problem/CommunityPanel";
import { cn, formatDateTime, formatNumber, useIsMobile } from "@/lib/utils";
import Markdown from "@/components/ui/Markdown";

const FILE_EXTENSIONS: Record<Language, string> = {
  "C++": "cpp",
  Python: "py",
  Java: "java",
  JavaScript: "js",
};

// ============ 草稿本地存储 ============
const DRAFT_KEY_PREFIX = "codearena-draft";

function draftKey(problemId: number, language: Language): string {
  return `${DRAFT_KEY_PREFIX}:${problemId}:${language}`;
}

function loadDraft(problemId: number, language: Language): { code: string; savedAt: number } | null {
  try {
    const raw = localStorage.getItem(draftKey(problemId, language));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed.code !== "string") return null;
    return { code: parsed.code, savedAt: Number(parsed.savedAt) || 0 };
  } catch {
    return null;
  }
}

function saveDraft(problemId: number, language: Language, code: string): number {
  const savedAt = Date.now();
  try {
    localStorage.setItem(draftKey(problemId, language), JSON.stringify({ code, savedAt }));
  } catch {
    // localStorage 满了或被禁用，静默失败
  }
  return savedAt;
}

function clearDraft(problemId: number, language: Language): void {
  try {
    localStorage.removeItem(draftKey(problemId, language));
  } catch {
    // 静默失败
  }
}

export default function ProblemDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const contestCtx = searchParams.get("contest"); // 非空 = 比赛模式
  const problemId = Number(id);
  const modal = useModal();
  const [problem, setProblem] = useState<Problem | null>(null);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState("");
  const [language, setLanguage] = useState<Language>("C++");
  // 管理员允许的提交语言（用于过滤可选语言下拉）
  const [allowedLanguages, setAllowedLanguages] = useState<Language[]>(["C++", "Python", "Java", "JavaScript"]);

  useEffect(() => {
    api.getAllowedLanguages().then((list) => {
      setAllowedLanguages(list as Language[]);
      // 如果当前默认语言不在允许列表中，切到第一个允许的
      if (list.length > 0 && !list.includes(language)) {
        setLanguage(list[0] as Language);
      }
    });
  }, []);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const { currentUser, submitCode, currentSubmission, isSubmitting, editorSettings, setEditorSettings, isAuthenticated, clearCurrentSubmission } = useAppStore();
  // 测评进行中：提交请求中、或提交已返回但判题状态仍为 Pending/Judging
  // 在此期间禁用"提交"按钮，避免用户在测评结果出来前重复提交
  const isJudging = isSubmitting
    || (currentSubmission !== null
        && (currentSubmission.status === "Pending" || currentSubmission.status === "Judging"));
  // 自定义运行状态
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<{
    ok: boolean;
    exitCode: number;
    stdout: string;
    stderr: string;
    timeMs: number;
    memoryKB: number;
    timedOut: boolean;
    oomKilled: boolean;
    errorMessage?: string;
  } | null>(null);
  const [customInput, setCustomInput] = useState("");
  const [showRunPanel, setShowRunPanel] = useState(false);
  // 测评结果关闭状态：用户点击关闭后隐藏，下次提交自动重新显示
  const [judgeResultHidden, setJudgeResultHidden] = useState(false);
  // 是否显示测评结果面板（用于缩小编辑器高度让结果直接可见）
  const showJudgeResult = !!currentSubmission && !judgeResultHidden;

  // 草稿状态
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const [showSavedToast, setShowSavedToast] = useState(false);
  const [showCopiedToast, setShowCopiedToast] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  // 收藏状态（仅登录用户）
  const [isFavorited, setIsFavorited] = useState(false);
  const [favoritePending, setFavoritePending] = useState(false);
  // 提交是否公开（他人可查看代码）
  const [isPublicSubmit, setIsPublicSubmit] = useState(false);
  // C++ 专用：是否开启 -O2 优化（仅对 C++ 生效，其他语言忽略）
  const [o2Enabled, setO2Enabled] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedDraftForRef = useRef<string>(""); // 已经加载过草稿的 problemId:language

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const p = await api.getProblem(problemId);
        setProblem(p);
        setIsFavorited(!!p.isFavorited);
        const subs = await api.getSubmissions({ problemId, limit: 10 });
        setSubmissions(subs);
      } finally {
        setLoading(false);
      }
    })();
    // 切换题目时清除上一题的提交结果，避免 AC 庆祝动画在新题目上重复播放
    clearCurrentSubmission();
  }, [problemId]); // eslint-disable-line react-hooks/exhaustive-deps

  // 新的提交结果到来时，自动重新显示测评结果面板
  useEffect(() => {
    if (currentSubmission) {
      setJudgeResultHidden(false);
    }
  }, [currentSubmission]);

  // 提交 AC 后刷新题目数据，使 userStatus 更新为 "AC"
  // 这样 CommunityPanel 的 hasAc prop 变为 true，用户即可撰写题解
  useEffect(() => {
    if (!currentSubmission || !problem) return;
    // 仅处理当前题目的提交，且状态为 AC 时才刷新
    if (currentSubmission.problemId === problem.id && currentSubmission.status === "AC") {
      (async () => {
        try {
          const p = await api.getProblem(problem.id);
          setProblem(p);
        } catch {
          // 刷新失败不影响 AC 结果展示
        }
      })();
    }
  }, [currentSubmission?.status, currentSubmission?.problemId, problem?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 切换收藏
  const handleToggleFavorite = async () => {
    if (!isAuthenticated) {
      await modal.alert({ message: "请先登录后再收藏题目", variant: "info" });
      return;
    }
    if (!problem) return;
    const wasFavorited = isFavorited;
    setIsFavorited(!wasFavorited);
    setFavoritePending(true);
    try {
      if (wasFavorited) {
        await api.unfavoriteProblem(problem.id);
      } else {
        await api.favoriteProblem(problem.id);
      }
    } catch (e) {
      // 回滚
      setIsFavorited(wasFavorited);
      await modal.alert({ message: `操作失败：${(e as Error).message}`, variant: "danger" });
    } finally {
      setFavoritePending(false);
    }
  };

  // 加载草稿：当题目加载完成、且当前语言没有加载过草稿时
  useEffect(() => {
    if (!problem || !problemId) return;
    const ref = `${problemId}:${language}`;
    if (loadedDraftForRef.current === ref) return;
    loadedDraftForRef.current = ref;

    const draft = loadDraft(problemId, language);
    if (draft && draft.code) {
      setCode(draft.code);
      setDraftSavedAt(draft.savedAt);
    } else {
      // 没有草稿，保持空白，不再自动填充示例代码
      setCode("");
      setDraftSavedAt(null);
    }
  }, [problem, problemId, language]);

  // 切换语言时也要加载该语言的草稿
  const handleLanguageSwitch = (lang: Language) => {
    if (lang === language) return;
    // 先保存当前语言的草稿
    if (code && problemId) {
      const savedAt = saveDraft(problemId, language, code);
      setDraftSavedAt(savedAt);
    }
    setLanguage(lang);
    // 加载目标语言的草稿
    const draft = loadDraft(problemId, lang);
    if (draft && draft.code) {
      setCode(draft.code);
      setDraftSavedAt(draft.savedAt);
    } else {
      // 无草稿保持空白，不再自动填充示例代码
      setCode("");
      setDraftSavedAt(null);
    }
    loadedDraftForRef.current = `${problemId}:${lang}`;
  };

  // 自动保存草稿（debounce 1.5 秒）
  useEffect(() => {
    if (!problemId || !code) return;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(() => {
      const savedAt = saveDraft(problemId, language, code);
      setDraftSavedAt(savedAt);
    }, 1500);
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, [code, problemId, language]);

  const handleManualSave = () => {
    if (!problemId) return;
    const savedAt = saveDraft(problemId, language, code);
    setDraftSavedAt(savedAt);
    setShowSavedToast(true);
    setTimeout(() => setShowSavedToast(false), 1500);
  };

  const handleDownload = () => {
    const ext = FILE_EXTENSIONS[language];
    const filename = `problem-${problemId}.${ext}`;
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result ?? "");
      setCode(text);
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setShowCopiedToast(true);
      setTimeout(() => setShowCopiedToast(false), 1500);
    } catch {
      // 退化方案：选中 textarea
      const textarea = document.createElement("textarea");
      textarea.value = code;
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand("copy");
        setShowCopiedToast(true);
        setTimeout(() => setShowCopiedToast(false), 1500);
      } catch {
        await modal.alert({ message: "复制失败，请手动选择代码复制", variant: "danger" });
      }
      document.body.removeChild(textarea);
    }
  };

  const handleReset = async () => {
    const ok = await modal.confirm({
      title: "重置代码",
      message: "确认重置代码为默认模板？当前未保存的修改将丢失。",
      confirmText: "重置",
      variant: "warning",
    });
    if (!ok) return;
    setCode(DEFAULT_SNIPPETS[language] ?? "");
    if (problemId) clearDraft(problemId, language);
    setDraftSavedAt(null);
  };

  const handleSubmit = async () => {
    if (!currentUser || !problem) return;
    // 测评进行中时禁止重复提交
    if (isJudging) return;
    // 仅 C++ 语言传递 o2 参数，其他语言忽略
    await submitCode(problem.id, code, language, undefined, isPublicSubmit, language === "C++" ? o2Enabled : undefined);
    // 刷新提交列表
    const subs = await api.getSubmissions({ problemId, limit: 10 });
    setSubmissions(subs);
  };

  // ============ 代码查看 Modal（点击 AC 提交查看代码） ============
  // 业务规则：
  //   - AC 提交可查看（公开提交：所有人可看；私有提交：仅作者本人或管理员可看）
  //   - 后端会做权限校验，前端无需重复判断
  //   - 非 AC 提交按钮置灰，不可点击
  const [codeView, setCodeView] = useState<{
    loading: boolean;
    error?: string;
    sub?: Submission;
  } | null>(null);

  const handleViewSubmission = async (id: string) => {
    setCodeView({ loading: true });
    try {
      const sub = await api.getSubmission(id);
      setCodeView({ loading: false, sub });
    } catch (e) {
      const msg = (e as Error).message || "查看失败";
      // 后端对私有提交返回 403 + PRIVATE code，这里给出友好提示
      if (msg.includes("未公开") || msg.includes("PRIVATE")) {
        setCodeView({ loading: false, error: "该提交未公开，仅作者本人和管理员可查看代码" });
      } else {
        setCodeView({ loading: false, error: msg });
      }
    }
  };

  const handleRun = async () => {
    if (!isAuthenticated) {
      await modal.alert({ message: "请先登录后再运行代码", variant: "info" });
      return;
    }
    if (!code || code.trim().length < 2) {
      await modal.alert({ message: "请先输入代码", variant: "warning" });
      return;
    }
    // 若用户没填自定义输入，默认用第一组样例输入
    const stdin = customInput.trim().length > 0
      ? customInput
      : (problem?.samples?.[0]?.input ?? "");
    setRunning(true);
    setRunResult(null);
    setShowRunPanel(true);
    try {
      const r = await api.runCode({
        language,
        code,
        stdin,
        timeLimitMs: problem?.timeLimit,
        memoryLimitMB: problem?.memoryLimit,
      });
      setRunResult(r);
    } catch (e) {
      setRunResult({
        ok: false,
        exitCode: -1,
        stdout: "",
        stderr: "",
        timeMs: 0,
        memoryKB: 0,
        timedOut: false,
        oomKilled: false,
        errorMessage: (e as Error).message,
      });
    } finally {
      setRunning(false);
    }
  };

  if (loading) {
    return (
      <div className="container mx-auto max-w-7xl px-4 py-20">
        <div className="animate-pulse space-y-4">
          <div className="h-10 bg-ink-elevated w-1/3" />
          <div className="h-80 bg-ink-elevated" />
        </div>
      </div>
    );
  }

  if (!problem) {
    return (
      <div className="container mx-auto max-w-7xl px-4 py-20 text-center">
        <p className="font-mono text-bone-faint">// PROBLEM NOT FOUND</p>
      </div>
    );
  }

  return (
    <div className="container mx-auto max-w-[1600px] px-4 lg:px-6 py-6">
      {/* 隐藏的文件上传 input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".cpp,.cc,.cxx,.h,.hpp,.py,.java,.js,.m,.ts,.txt"
        onChange={handleFileUpload}
        className="hidden"
      />

      {/* 面包屑 */}
      <div className="flex items-center gap-2 mb-4 font-mono text-xs text-bone-faint">
        {contestCtx ? (
          <>
            <Link to={`/contests/${contestCtx}`} className="hover:text-lime flex items-center gap-1">
              <ArrowLeft className="w-3 h-3" />
              比赛
            </Link>
            <ChevronRight className="w-3 h-3" />
            <span className="text-bone">#{problem.id.toString().padStart(4, "0")}</span>
          </>
        ) : (
          <>
            <Link to="/problems" className="hover:text-lime flex items-center gap-1">
              <ArrowLeft className="w-3 h-3" />
              题库
            </Link>
            <ChevronRight className="w-3 h-3" />
            <span className="text-bone">#{problem.id.toString().padStart(4, "0")}</span>
          </>
        )}
      </div>

      <div className="grid lg:grid-cols-2 gap-6 lg:h-[calc(100vh-140px)] min-h-0">
        {/* 左侧 - 题目描述 */}
        <div className="lg:overflow-y-auto lg:pr-2 space-y-4 lg:min-h-0 lg:max-h-full">
          <Card className="p-5">
            {/* 头部 */}
            <div className="flex items-start justify-between mb-4 pb-4 border-b border-ink-border">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <span className="font-mono text-xs text-bone-faint">
                    #{problem.id.toString().padStart(4, "0")}
                  </span>
                  <DifficultyTag difficulty={problem.difficulty} />
                  {problem.isHidden && (
                    <span
                      title="隐藏题目：仅管理员和已报名包含该题目的进行中比赛的普通用户可见和提交"
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-flame/15 border border-flame/40 text-flame font-mono text-[9px] uppercase tracking-wider"
                    >
                      <EyeOff className="w-2.5 h-2.5" />
                      HIDDEN
                    </span>
                  )}
                  {problem.teamId != null && (
                    <Link
                      to={`/teams/${problem.teamId}`}
                      title={problem.teamVisibility === "team_only" ? "团队私有题目（仅团队成员可见）" : "团队公开题目"}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-aqua/15 border border-aqua/40 text-aqua font-mono text-[9px] uppercase tracking-wider hover:bg-aqua/25 transition-colors"
                    >
                      <Users className="w-2.5 h-2.5" />
                      {problem.teamVisibility === "team_only" ? "TEAM ONLY" : "TEAM"}
                    </Link>
                  )}
                  {problem.userStatus === "AC" && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-status-ac/15 border border-status-ac/40 text-status-ac font-mono text-[9px] uppercase tracking-wider">
                      <CheckCircle2 className="w-2.5 h-2.5" />
                      SOLVED
                    </span>
                  )}
                  {problem.userStatus === "Tried" && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-status-wa/15 border border-status-wa/40 text-status-wa font-mono text-[9px] uppercase tracking-wider">
                      TRIED
                    </span>
                  )}
                </div>
                <h1 className="font-display font-bold text-2xl text-bone mb-0.5">
                  {problem.title}
                </h1>
                <p className="font-mono text-xs text-bone-faint">{problem.titleEn}</p>
              </div>
              <div className="flex items-start gap-3 flex-shrink-0">
                <div className="text-right">
                  <div className="font-display text-xl text-lime font-bold">
                    {problem.acceptance.toFixed(1)}%
                  </div>
                  <div className="font-mono text-[10px] text-bone-faint uppercase tracking-wider">
                    AC Rate
                  </div>
                </div>
                {/* 收藏按钮 */}
                {isAuthenticated && (
                  <button
                    onClick={handleToggleFavorite}
                    disabled={favoritePending}
                    title={isFavorited ? "取消收藏" : "收藏题目"}
                    className={cn(
                      "p-2 border transition-colors disabled:opacity-50",
                      isFavorited
                        ? "border-lime/40 bg-lime/10 text-lime"
                        : "border-ink-border text-bone-faint hover:border-lime/30 hover:text-lime",
                    )}
                  >
                    {favoritePending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Star className={cn("w-4 h-4", isFavorited && "fill-lime")} />
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* 限制信息 */}
            <div className="grid grid-cols-2 gap-3 mb-5">
              <div className="flex items-center gap-2 px-3 py-2 bg-ink-base border border-ink-border">
                <Clock className="w-3.5 h-3.5 text-lime" />
                <span className="font-mono text-xs text-bone-muted">
                  时间限制: <span className="text-bone">{problem.timeLimit}ms</span>
                </span>
              </div>
              <div className="flex items-center gap-2 px-3 py-2 bg-ink-base border border-ink-border">
                <HardDrive className="w-3.5 h-3.5 text-aqua" />
                <span className="font-mono text-xs text-bone-muted">
                  内存限制: <span className="text-bone">{problem.memoryLimit}MB</span>
                </span>
              </div>
            </div>

            {/* 标签 */}
            <div className="flex flex-wrap gap-1.5 mb-5">
              {problem.tags.map((tag) => (
                <span key={tag} className="tag-chip">{tag}</span>
              ))}
            </div>

            {/* 描述 */}
            <div className="prose-content">
              <h3 className="section-title mb-2">题目描述</h3>
              <Markdown className="text-sm text-bone leading-relaxed">
                {problem.description}
              </Markdown>
            </div>

            {/* 输入输出 */}
            <div className="mt-5">
              <h3 className="section-title mb-2">输入格式</h3>
              <p className="text-sm text-bone-muted font-mono whitespace-pre-wrap">
                {problem.inputFormat}
              </p>
            </div>
            <div className="mt-4">
              <h3 className="section-title mb-2">输出格式</h3>
              <p className="text-sm text-bone-muted font-mono whitespace-pre-wrap">
                {problem.outputFormat}
              </p>
            </div>

            {/* 样例 */}
            <div className="mt-5">
              <h3 className="section-title mb-3">样例</h3>
              <div className="space-y-3">
                {problem.samples.map((s, i) => (
                  <div key={i} className="grid sm:grid-cols-2 gap-3">
                    <SampleBlock label={`样例输入 #${i + 1}`} content={s.input} />
                    <SampleBlock label={`样例输出 #${i + 1}`} content={s.output} accent />
                  </div>
                ))}
              </div>
            </div>

            {/* 提示 */}
            {problem.hint && (
              <div className="mt-5 p-3 bg-flame/5 border-l-2 border-flame">
                <h3 className="section-title mb-2 !text-flame">提示</h3>
                <Markdown className="text-sm text-bone-muted leading-relaxed">
                  {problem.hint}
                </Markdown>
              </div>
            )}

            {/* 统计 */}
            <div className="mt-6 pt-4 border-t border-ink-border grid grid-cols-3 gap-4 text-center">
              <Stat label="总提交" value={formatNumber(problem.totalSubmissions)} />
              <Stat label="AC 数" value={formatNumber(problem.acSubmissions)} />
              <Stat label="通过率" value={`${problem.acceptance.toFixed(1)}%`} accent />
            </div>
          </Card>

          {/* 最近提交 */}
          <Card className="p-4">
            <h3 className="section-title mb-3">最近提交</h3>
            {submissions.length === 0 ? (
              <p className="text-center py-6 font-mono text-xs text-bone-faint">
                // 暂无提交记录
              </p>
            ) : (
              <div className="space-y-1">
                {submissions.slice(0, 5).map((s) => (
                  <button
                    key={s.id}
                    onClick={() => handleViewSubmission(s.id)}
                    disabled={s.status !== "AC"}
                    className={cn(
                      "w-full flex items-center gap-3 px-2 py-2 text-xs font-mono transition-colors text-left",
                      s.status === "AC"
                        ? "hover:bg-lime/10 cursor-pointer"
                        : "opacity-60 cursor-not-allowed",
                    )}
                    title={s.status === "AC" ? "点击查看 AC 代码" : "仅 AC 提交可查看代码"}
                  >
                    <StatusIcon status={s.status} />
                    <span className="text-bone-muted flex-1 truncate">
                      {s.username}
                    </span>
                    <span className="text-bone-faint">{s.language}</span>
                    <span className="text-bone-faint">{formatDateTime(s.createdAt)}</span>
                    {s.status === "AC" && (
                      <Code2 className="w-3 h-3 text-lime/60" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* 右侧 - 编辑器（lg 屏幕与左侧题面同高，小屏保持 720px 最小高度） */}
        <div className="flex flex-col gap-3 min-h-[720px] lg:min-h-0 lg:h-full">
          {/* 编辑器头部 - 主工具栏（语言 + 运行 + 提交） */}
          <Card className="p-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs uppercase tracking-wider text-bone-faint">LANGUAGE:</span>
                <div className="flex gap-1">
                  {allowedLanguages.map((lang) => (
                    <button
                      key={lang}
                      onClick={() => handleLanguageSwitch(lang)}
                      className={cn(
                        "px-2.5 py-1 text-xs font-mono border transition-all",
                        language === lang
                          ? "bg-lime/15 border-lime/40 text-lime"
                          : "border-ink-border text-bone-muted hover:border-lime/30 hover:text-bone",
                      )}
                    >
                      {lang}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {/* 公开提交开关：开启后他人可查看你的代码 */}
                {currentUser && (
                  <button
                    type="button"
                    onClick={() => setIsPublicSubmit((v) => !v)}
                    title={isPublicSubmit ? "公开提交：他人可查看你的代码" : "私有提交：仅自己和管理员可查看代码"}
                    className={cn(
                      "inline-flex items-center gap-1 px-2 py-1.5 font-mono text-[10px] uppercase tracking-wider border transition-colors",
                      isPublicSubmit
                        ? "border-aqua/40 bg-aqua/10 text-aqua"
                        : "border-ink-border text-bone-faint hover:border-aqua/30 hover:text-aqua",
                    )}
                  >
                    {isPublicSubmit ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                    {isPublicSubmit ? "公开" : "私有"}
                  </button>
                )}
                {/* C++ 专用：-O2 优化开关 */}
                {language === "C++" && (
                  <button
                    type="button"
                    onClick={() => setO2Enabled((v) => !v)}
                    title={o2Enabled ? "O2 优化已开启：编译使用 -O2，运行更快但编译稍慢" : "O2 优化已关闭：使用 -O0 编译，编译最快"}
                    className={cn(
                      "inline-flex items-center gap-1 px-2 py-1.5 font-mono text-[10px] uppercase tracking-wider border transition-colors",
                      o2Enabled
                        ? "border-lime/40 bg-lime/10 text-lime"
                        : "border-ink-border text-bone-faint hover:border-lime/30 hover:text-lime",
                    )}
                  >
                    -O{o2Enabled ? "2" : "0"}
                  </button>
                )}
                <Button variant="ghost" icon={RotateCcw} onClick={handleReset} className="!py-1.5 !px-3 !text-xs" title="重置为默认代码">
                  重置
                </Button>
                <Button
                  variant="ghost"
                  icon={running ? Loader2 : Play}
                  loading={running}
                  onClick={handleRun}
                  className="!py-1.5 !px-3 !text-xs"
                  title="运行 (Ctrl+Shift+Enter)"
                >
                  运行
                </Button>
                <Button
                  variant="primary"
                  icon={isJudging ? Loader2 : Send}
                  loading={isJudging}
                  onClick={handleSubmit}
                  disabled={!currentUser || isJudging}
                  className="!py-1.5 !px-4 !text-xs"
                  title={isJudging ? "测评进行中，请等待结果" : "提交 (Ctrl+Enter)"}
                >
                  {isJudging ? "测评中" : "提交"}
                </Button>
              </div>
            </div>
          </Card>

          {/* 编辑器附属工具栏 */}
          <Card className="px-3 py-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1">
                {/* 草稿状态 */}
                <div className="flex items-center gap-1.5 mr-2 text-[10px] font-mono text-bone-faint">
                  <FileCode2 className="w-3 h-3" />
                  {draftSavedAt ? (
                    <span>草稿已保存 {formatRelativeTime(draftSavedAt)}</span>
                  ) : (
                    <span>草稿自动保存中...</span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <ToolButton
                  onClick={handleManualSave}
                  title="保存草稿 (Ctrl+S)"
                  icon={showSavedToast ? Check : Save}
                  iconClass={showSavedToast ? "text-lime" : ""}
                  label={showSavedToast ? "已保存" : "保存"}
                />
                <ToolButton
                  onClick={handleDownload}
                  title="下载代码文件"
                  icon={Download}
                  label="下载"
                />
                <ToolButton
                  onClick={handleUploadClick}
                  title="上传代码文件"
                  icon={Upload}
                  label="上传"
                />
                <ToolButton
                  onClick={handleCopy}
                  title="复制代码"
                  icon={showCopiedToast ? Check : Copy}
                  iconClass={showCopiedToast ? "text-lime" : ""}
                  label={showCopiedToast ? "已复制" : "复制"}
                />
                <ToolButton
                  onClick={() => setShowSettings((s) => !s)}
                  title="编辑器设置"
                  icon={Settings}
                  iconClass={showSettings ? "text-lime" : ""}
                  label="设置"
                  active={showSettings}
                />
              </div>
            </div>

            {/* 编辑器设置面板 */}
            <AnimatePresence>
              {showSettings && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="mt-3 pt-3 border-t border-ink-border grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    <SettingItem label="字号">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditorSettings({ fontSize: Math.max(10, editorSettings.fontSize - 1) })}
                          className="w-6 h-6 border border-ink-border text-bone hover:border-lime/40 hover:text-lime text-sm"
                        >
                          −
                        </button>
                        <span className="font-mono text-xs text-bone w-6 text-center">{editorSettings.fontSize}</span>
                        <button
                          type="button"
                          onClick={() => setEditorSettings({ fontSize: Math.min(24, editorSettings.fontSize + 1) })}
                          className="w-6 h-6 border border-ink-border text-bone hover:border-lime/40 hover:text-lime text-sm"
                        >
                          +
                        </button>
                      </div>
                    </SettingItem>
                    <SettingItem label="Tab 宽度">
                      <select
                        value={editorSettings.tabSize}
                        onChange={(e) => setEditorSettings({ tabSize: Number(e.target.value) })}
                        className="bg-ink-base border border-ink-border px-2 py-1 font-mono text-xs text-bone focus:outline-none focus:border-lime/40"
                      >
                        <option value={2}>2</option>
                        <option value={4}>4</option>
                        <option value={8}>8</option>
                      </select>
                    </SettingItem>
                    <SettingItem label="行号">
                      <Toggle
                        checked={editorSettings.lineNumbers}
                        onChange={(v) => setEditorSettings({ lineNumbers: v })}
                      />
                    </SettingItem>
                    <SettingItem label="自动换行">
                      <Toggle
                        checked={editorSettings.wordWrap}
                        onChange={(v) => setEditorSettings({ wordWrap: v })}
                      />
                    </SettingItem>
                    <SettingItem label="小地图">
                      <Toggle
                        checked={editorSettings.minimap}
                        onChange={(v) => setEditorSettings({ minimap: v })}
                      />
                    </SettingItem>
                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={() => {
                          setEditorSettings({
                            fontSize: 13,
                            lineNumbers: true,
                            wordWrap: false,
                            tabSize: 4,
                            minimap: false,
                          });
                        }}
                        className="font-mono text-[10px] text-bone-faint hover:text-lime transition-colors"
                      >
                        ↺ 恢复默认
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 font-mono text-[10px] text-bone-faint">
                    快捷键：<kbd className="px-1 py-0.5 bg-ink-base border border-ink-border text-bone-muted">Ctrl+S</kbd> 保存草稿 · <kbd className="px-1 py-0.5 bg-ink-base border border-ink-border text-bone-muted">Ctrl+Enter</kbd> 提交 · <kbd className="px-1 py-0.5 bg-ink-base border border-ink-border text-bone-muted">Ctrl+Shift+Enter</kbd> 运行
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </Card>

          {/* 编辑器 */}
          <Card
            className={cn(
              "overflow-hidden flex flex-col transition-all duration-300",
              // 有测评结果/运行面板时缩小编辑器高度（占右侧栏一半），让结果直接显示在屏幕内
              // 无结果时占满剩余空间
              showJudgeResult || showRunPanel
                ? "h-1/2 min-h-[320px] flex-shrink-0"
                : "flex-1 min-h-[480px]",
            )}
          >
            <CodeEditor
              value={code}
              onChange={setCode}
              language={language}
              onSubmit={handleSubmit}
              onRun={handleRun}
              onSave={handleManualSave}
              height="100%"
            />
          </Card>

          {/* 自定义运行面板 */}
          <AnimatePresence>
            {showRunPanel && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="flex-1 min-h-0 overflow-y-auto"
              >
                <Card className="overflow-hidden">
                  {/* 标题栏 */}
                  <div className="flex items-center justify-between border-b border-ink-border px-4 py-2">
                    <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint">
                      <Terminal className="w-3 h-3 text-lime" />
                      自定义运行 / RUN
                    </div>
                    <button
                      onClick={() => setShowRunPanel(false)}
                      className="font-mono text-[10px] text-bone-faint hover:text-bone"
                    >
                      ✕ 关闭
                    </button>
                  </div>

                  {/* 自定义输入 */}
                  <div className="grid md:grid-cols-2 gap-px bg-ink-border">
                    <div className="bg-ink-panel">
                      <div className="px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-bone-faint border-b border-ink-border">
                        STDIN （空则用样例 1）
                      </div>
                      <textarea
                        value={customInput}
                        onChange={(e) => setCustomInput(e.target.value)}
                        placeholder={"可填自定义输入\n留空则用第一组样例输入"}
                        className="w-full bg-transparent px-3 py-2 font-mono text-xs text-bone min-h-[100px] focus:outline-none resize-y"
                      />
                    </div>
                    <div className="bg-ink-panel">
                      <div className="px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-bone-faint border-b border-ink-border flex items-center justify-between">
                        <span>STDOUT / STDERR</span>
                        {runResult && (
                          <span className="flex items-center gap-2 text-[10px]">
                            <span className={runResult.exitCode === 0 ? "text-lime" : "text-flame"}>
                              EXIT {runResult.exitCode}
                            </span>
                            <span className="text-bone-faint">{runResult.timeMs}ms</span>
                            <span className="text-bone-faint">{Math.round(runResult.memoryKB / 1024)}MB</span>
                          </span>
                        )}
                      </div>
                      <div className="px-3 py-2 font-mono text-xs min-h-[100px] max-h-[260px] overflow-auto">
                        {running ? (
                          <div className="flex items-center gap-2 text-bone-faint">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            运行中...
                          </div>
                        ) : runResult ? (
                          <>
                            {runResult.errorMessage ? (
                              <pre className="whitespace-pre-wrap text-flame">{runResult.errorMessage}</pre>
                            ) : (
                              <>
                                {runResult.stdout && (
                                  <pre className="whitespace-pre-wrap text-bone">{runResult.stdout}</pre>
                                )}
                                {runResult.stderr && (
                                  <pre className="whitespace-pre-wrap text-magenta mt-2">{runResult.stderr}</pre>
                                )}
                                {runResult.timedOut && (
                                  <pre className="whitespace-pre-wrap text-flame mt-2">[TLE] 运行超时</pre>
                                )}
                                {runResult.oomKilled && (
                                  <pre className="whitespace-pre-wrap text-flame mt-2">[MLE] 内存超限</pre>
                                )}
                                {!runResult.stdout && !runResult.stderr && !runResult.timedOut && !runResult.oomKilled && (
                                  <pre className="whitespace-pre-wrap text-bone-faint">(无输出)</pre>
                                )}
                              </>
                            )}
                          </>
                        ) : (
                          <pre className="whitespace-pre-wrap text-bone-faint">(尚未运行)</pre>
                        )}
                      </div>
                    </div>
                  </div>
                </Card>
              </motion.div>
            )}
          </AnimatePresence>

          {/* 判题结果 */}
          <AnimatePresence>
            {showJudgeResult && currentSubmission && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="flex-1 min-h-0 overflow-y-auto"
              >
                <JudgeResult
                  submission={currentSubmission}
                  onClose={() => setJudgeResultHidden(true)}
                />
              </motion.div>
            )}
          </AnimatePresence>
          {/* 关闭状态下显示一个紧凑的"重新打开"按钮，方便用户再次查看结果 */}
          {currentSubmission && judgeResultHidden && (
            <button
              onClick={() => setJudgeResultHidden(false)}
              className="w-full px-3 py-2 border border-ink-border bg-ink-elevated hover:border-lime/40 hover:text-lime transition-colors flex items-center justify-center gap-2 font-mono text-[10px] uppercase tracking-wider text-bone-muted"
              title="显示测评结果"
            >
              <Terminal className="w-3 h-3" />
              显示测评结果
              <span className="text-bone-faint">
                · {currentSubmission.status} · {currentSubmission.time}ms
              </span>
            </button>
          )}
        </div>
      </div>

      {/* ============ 讨论区 / 题解区（比赛模式下隐藏，避免与比赛无关） ============ */}
      {!contestCtx && (
        <div className="mt-6">
          <CommunityPanel problemId={problem.id} hasAc={problem.userStatus === "AC"} />
        </div>
      )}

      {/* ============ 代码查看 Modal（点击 AC 提交查看代码） ============ */}
      <AnimatePresence>
        {codeView && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-[100] bg-ink-base/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setCodeView(null)}
          >
            <motion.div
              initial={{ scale: 0.95, y: 10, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.95, y: 10, opacity: 0 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              onClick={(e) => e.stopPropagation()}
              className="bg-ink-elevated border border-ink-border w-full max-w-3xl shadow-2xl max-h-[85vh] flex flex-col"
            >
              {/* Header */}
              <div className="flex items-start gap-3 px-5 py-4 border-b border-ink-border flex-shrink-0">
                <div className="w-9 h-9 flex items-center justify-center shrink-0 bg-lime/10">
                  <Code2 className="w-4 h-4 text-lime" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-mono text-[10px] uppercase tracking-ultra-wide text-bone-muted">
                    AC SUBMISSION CODE
                  </div>
                  {codeView.sub ? (
                    <h3 className="font-display font-bold text-base text-bone mt-0.5">
                      {codeView.sub.username}
                      <span className="ml-2 text-bone-faint font-mono text-xs">
                        · {codeView.sub.language} · {codeView.sub.time}ms · {Math.round(codeView.sub.memory / 1024)}MB
                      </span>
                    </h3>
                  ) : (
                    <h3 className="font-display font-bold text-base text-bone mt-0.5">
                      {codeView.loading ? "加载中..." : "查看失败"}
                    </h3>
                  )}
                </div>
                <button
                  onClick={() => setCodeView(null)}
                  className="text-bone-faint hover:text-bone transition-colors shrink-0"
                  aria-label="关闭"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-auto">
                {codeView.loading ? (
                  <div className="flex items-center justify-center py-12">
                    <Loader2 className="w-5 h-5 text-lime animate-spin" />
                  </div>
                ) : codeView.error ? (
                  <div className="px-5 py-8 text-center">
                    <AlertCircle className="w-5 h-5 text-amber-500 mx-auto mb-2" />
                    <p className="font-mono text-xs text-bone-muted">{codeView.error}</p>
                  </div>
                ) : codeView.sub ? (
                  <pre className="px-5 py-4 text-xs font-mono text-bone whitespace-pre-wrap break-all bg-ink-base/40">
                    {codeView.sub.code || "// 无代码内容"}
                  </pre>
                ) : null}
              </div>

              {/* Footer */}
              <div className="px-5 py-3 border-t border-ink-border flex items-center justify-end gap-2 flex-shrink-0">
                {codeView.sub?.code && (
                  <button
                    onClick={() => {
                      if (codeView.sub?.code) {
                        navigator.clipboard.writeText(codeView.sub.code).then(() => {
                          setShowCopiedToast(true);
                          setTimeout(() => setShowCopiedToast(false), 1500);
                        });
                      }
                    }}
                    className="px-3 py-1.5 font-mono text-xs border border-ink-border bg-ink-base text-bone-muted hover:text-bone hover:border-lime/40 transition-all flex items-center gap-1.5"
                  >
                    <Copy className="w-3 h-3" /> 复制
                  </button>
                )}
                <button
                  onClick={() => setCodeView(null)}
                  className="px-4 py-1.5 font-mono text-xs font-bold bg-lime hover:bg-lime/90 text-ink-base transition-all"
                >
                  关闭
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ============ 附属组件 ============

function ToolButton({
  onClick,
  title,
  icon: Icon,
  iconClass,
  label,
  active,
}: {
  onClick: () => void;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  iconClass?: string;
  label: string;
  active?: boolean;
}) {
  // 云竖屏手机 / 移动端：隐藏文字 label，只保留图标（节省横向空间）
  const isMobile = useIsMobile(768);
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        "inline-flex items-center gap-1 px-2 py-1 font-mono text-[11px] border transition-all",
        // 移动端加大触摸区域：px-2.5 py-1.5
        isMobile && "!px-2.5 !py-1.5",
        active
          ? "border-lime/40 bg-lime/10 text-lime"
          : "border-ink-border text-bone-muted hover:border-lime/30 hover:text-bone hover:bg-white/5",
      )}
    >
      <Icon className={cn("w-3.5 h-3.5", isMobile && "w-4 h-4", iconClass)} />
      {!isMobile && <span>{label}</span>}
    </button>
  );
}

function SettingItem({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">{label}</span>
      {children}
    </div>
  );
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={cn(
        "relative w-9 h-5 border transition-colors",
        checked ? "bg-lime/20 border-lime/40" : "bg-ink-base border-ink-border",
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 w-3.5 h-3.5 transition-all",
          checked ? "left-4 bg-lime" : "left-0.5 bg-bone-muted",
        )}
      />
    </button>
  );
}

function formatRelativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  if (diff < 5000) return "刚刚";
  if (diff < 60000) return `${Math.floor(diff / 1000)} 秒前`;
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
  return `${Math.floor(diff / 86400000)} 天前`;
}

function SampleBlock({ label, content, accent }: { label: string; content: string; accent?: boolean }) {
  return (
    <div>
      <span className={cn("font-mono text-[10px] uppercase tracking-ultra-wide mb-1.5 block", accent ? "text-lime" : "text-bone-faint")}>
        {label}
      </span>
      <pre className={cn(
        "p-3 bg-ink-base border text-xs font-mono whitespace-pre-wrap",
        accent ? "border-lime/30 text-lime" : "border-ink-border text-bone-muted",
      )}>
        {content}
      </pre>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div>
      <div className={cn("font-display font-bold text-lg", accent ? "text-lime" : "text-bone")}>
        {value}
      </div>
      <div className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">{label}</div>
    </div>
  );
}

function StatusIcon({ status }: { status: Submission["status"] }) {
  if (status === "AC") return <CheckCircle2 className="w-3.5 h-3.5 text-status-ac" />;
  if (status === "Pending" || status === "Judging") return <Loader2 className="w-3.5 h-3.5 text-status-pending animate-spin" />;
  if (status === "WA" || status === "RE" || status === "CE" || status === "MLE") return <XCircle className="w-3.5 h-3.5 text-status-wa" />;
  return <AlertCircle className="w-3.5 h-3.5 text-status-tle" />;
}

function JudgeResult({ submission, onClose }: { submission: Submission; onClose?: () => void }) {
  const isSuccess = submission.status === "AC";
  // AC 时触发彩带动画
  const [confetti, setConfetti] = useState<{ id: number; left: number; delay: number; color: string; rotation: number }[]>([]);
  useEffect(() => {
    if (!isSuccess) return;
    // 生成 30 个彩带元素
    const colors = ["#a3e635", "#ec4899", "#06b6d4", "#f97316", "#fbbf24", "#ffffff"];
    const pieces = Array.from({ length: 30 }, (_, i) => ({
      id: i,
      left: Math.random() * 100,
      delay: Math.random() * 0.5,
      color: colors[Math.floor(Math.random() * colors.length)],
      rotation: Math.random() * 360,
    }));
    setConfetti(pieces);
    const t = setTimeout(() => setConfetti([]), 4000);
    return () => clearTimeout(t);
  }, [isSuccess]);
  return (
    <Card className={cn("p-4 relative overflow-visible", isSuccess && "shadow-glow-lime border-lime/40")}>
      {/* AC 彩带动画 */}
      {isSuccess && confetti.length > 0 && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {confetti.map((c) => (
            <motion.div
              key={c.id}
              initial={{ y: -20, x: 0, opacity: 1, rotate: c.rotation }}
              animate={{ y: "120vh", opacity: [1, 1, 0], rotate: c.rotation + 720 }}
              transition={{ duration: 4, delay: c.delay, ease: "easeIn" }}
              style={{
                position: "absolute",
                left: `${c.left}%`,
                top: 0,
                width: "8px",
                height: "12px",
                backgroundColor: c.color,
                borderRadius: "1px",
              }}
            />
          ))}
        </div>
      )}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <StatusPill status={submission.status} />
          <span className="font-mono text-[10px] text-bone-faint">
            {formatDateTime(submission.createdAt)}
          </span>
        </div>
        {/* 关闭按钮：避免测评结果占用过多编辑器空间 */}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-bone-faint hover:text-bone hover:border-ink-border border border-transparent transition-colors"
            title="关闭测评结果"
            aria-label="关闭测评结果"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <div className="grid grid-cols-4 gap-3 text-center">
        <div>
          <div className="font-display text-lg text-bone font-bold">
            {submission.passedCases}/{submission.totalCases}
          </div>
          <div className="font-mono text-[10px] text-bone-faint uppercase">用例通过</div>
        </div>
        <div>
          <div className="font-display text-lg text-lime font-bold">{submission.time}ms</div>
          <div className="font-mono text-[10px] text-bone-faint uppercase">耗时</div>
        </div>
        <div>
          <div className="font-display text-lg text-aqua font-bold">
            {(submission.memory / 1024).toFixed(1)}MB
          </div>
          <div className="font-mono text-[10px] text-bone-faint uppercase">内存</div>
        </div>
        <div>
          <div className="font-display text-lg text-bone font-bold">{submission.language}</div>
          <div className="font-mono text-[10px] text-bone-faint uppercase">语言</div>
        </div>
      </div>
      {isSuccess && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-3 pt-3 border-t border-lime/20 flex items-center justify-center text-lime font-mono text-xs uppercase tracking-wider"
        >
          ✓ ACCEPTED · CHALLENGE COMPLETE
        </motion.div>
      )}
      {!isSuccess && submission.errorMessage && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-3 pt-3 border-t border-magenta/20"
        >
          <div className="font-mono text-[10px] uppercase tracking-wider text-magenta mb-2">
            // ERROR DETAILS
          </div>
          <pre className="text-xs font-mono text-bone-muted whitespace-pre-wrap bg-ink-base border border-ink-border p-3 max-h-40 overflow-y-auto">
            {submission.errorMessage}
          </pre>
        </motion.div>
      )}

      {/* 测试点详情：每个测试点的耗时/内存/状态 */}
      {submission.casesDetail && submission.casesDetail.length > 0 && (
        <div className="mt-3 pt-3 border-t border-ink-border">
          <div className="font-mono text-[10px] uppercase tracking-wider text-bone-faint mb-2">
            // TEST CASES ({submission.casesDetail.length})
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
            {submission.casesDetail.map((c) => (
              <ProblemCaseCard key={c.index} detail={c} />
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

// 测评结果中的单测试点卡片
function ProblemCaseCard({ detail }: { detail: import("@/types").JudgeCaseDetail }) {
  const cfg = PROBLEM_CASE_CFG[detail.status];
  const Icon = cfg.icon;
  return (
    <div className={cn("border p-1.5 flex flex-col gap-1", cfg.boxClass)}>
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10px] text-bone-faint">#{detail.index}</span>
        <div className={cn("flex items-center gap-0.5 font-mono text-[10px] font-bold", cfg.textClass)}>
          <Icon className="w-3 h-3" />
          {detail.status}
        </div>
      </div>
      <div className="flex items-center gap-2 font-mono text-[10px] text-bone-muted">
        <span className="flex items-center gap-0.5" title="耗时">
          <Clock className="w-2.5 h-2.5" />
          {detail.status === "SKIPPED" ? "—" : `${detail.time}ms`}
        </span>
        <span className="flex items-center gap-0.5" title="内存">
          <HardDrive className="w-2.5 h-2.5" />
          {detail.status === "SKIPPED"
            ? "—"
            : detail.memory > 0
              ? detail.memory >= 1024
                ? `${(detail.memory / 1024).toFixed(2)}MB`
                : `${detail.memory}KB`
              : "—"}
        </span>
      </div>
    </div>
  );
}

const PROBLEM_CASE_CFG: Record<
  import("@/types").JudgeCaseDetail["status"],
  { icon: typeof CheckCircle2; boxClass: string; textClass: string }
> = {
  AC: { icon: CheckCircle2, boxClass: "border-status-ac/40 bg-status-ac/5", textClass: "text-status-ac" },
  WA: { icon: XCircle, boxClass: "border-status-wa/40 bg-status-wa/5", textClass: "text-status-wa" },
  TLE: { icon: Clock, boxClass: "border-status-tle/40 bg-status-tle/5", textClass: "text-status-tle" },
  MLE: { icon: HardDrive, boxClass: "border-status-mle/40 bg-status-mle/5", textClass: "text-status-mle" },
  RE: { icon: AlertCircle, boxClass: "border-status-re/40 bg-status-re/5", textClass: "text-status-re" },
  SKIPPED: { icon: EyeOff, boxClass: "border-ink-border bg-ink-base", textClass: "text-bone-faint" },
};
