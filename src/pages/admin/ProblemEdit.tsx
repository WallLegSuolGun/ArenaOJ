import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowLeft, Save, Loader2, AlertTriangle, Check, FileCode2,
  Upload, Download, Trash2, FileArchive, FileText, Info,
  Plus, X, Tag as TagIcon, EyeOff, Lock, Users, Cpu,
} from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { api } from "@/lib/api";
import { useModal } from "@/components/ui/Modal";
import type { Problem, Difficulty, Team } from "@/types";
import { Card } from "@/components/ui/Card";
import { DifficultyTag } from "@/components/ui/Tags";
import { cn } from "@/lib/utils";
import MarkdownEditor from "@/components/ui/MarkdownEditor";

interface TestcaseItem {
  index: number;
  inputSize: number;
  answerSize: number;
}

// SPJ 校验器模板（C++）
// 约定：argv[1]=输入文件, argv[2]=用户输出, argv[3]=期望答案
// 退出码 0 = AC，非 0 = WA
const SPJ_TEMPLATE = `#include <bits/stdc++.h>
using namespace std;

// SPJ 校验器模板
// 参数：argv[1]=输入文件, argv[2]=用户输出, argv[3]=期望答案
// 返回 0 = AC，非 0 = WA

int main(int argc, char* argv[]) {
    if (argc < 4) {
        fprintf(stderr, "Usage: checker <input> <user_output> <expected>\\n");
        return 1;
    }
    ifstream fin(argv[1]);    // 输入文件
    ifstream fout(argv[2]);   // 用户输出
    ifstream fans(argv[3]);   // 期望答案

    if (!fin || !fout || !fans) {
        fprintf(stderr, "无法打开文件\\n");
        return 1;
    }

    // ===== 示例：读取用户输出和期望答案，逐行比对 =====
    // 根据题目需求修改以下逻辑
    string userLine, expectedLine;
    while (getline(fout, userLine)) {
        if (!getline(fans, expectedLine)) {
            // 用户输出比期望答案多
            return 1; // WA
        }
        // 去除行末空白后比较
        // 也可以用其他比较逻辑（如浮点容差、忽略大小写等）
        if (userLine != expectedLine) {
            return 1; // WA
        }
    }
    // 检查用户输出是否比期望答案少
    if (getline(fans, expectedLine)) {
        return 1; // WA
    }

    return 0; // AC
}
`;

export default function ProblemEdit() {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { currentUser, isAuthenticated } = useAppStore();
  const modal = useModal();

  const isEdit = !!id && id !== "new";
  const problemId = isEdit ? Number(id) : null;

  // 表单状态
  const [form, setForm] = useState({
    title: "",
    titleEn: "",
    difficulty: "Easy" as Difficulty,
    description: "",
    inputFormat: "",
    outputFormat: "",
    hint: "",
    timeLimit: 1000,
    memoryLimit: 256,
    samples: [] as { input: string; output: string }[],
    tags: [] as string[],
    isHidden: false,
    // 团队归属
    teamId: null as number | null,
    teamVisibility: "public" as "public" | "team_only",
    // SPJ
    spjEnabled: false,
    spjChecker: "",
    // 判题引擎
    judgeEngine: "docker" as "docker" | "local_sandbox" | "wasm",
  });
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(isEdit);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  // 标签相关状态
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [tagsLoading, setTagsLoading] = useState(false);
  const [newTag, setNewTag] = useState("");
  const [newTagError, setNewTagError] = useState<string | null>(null);

  // 团队列表（管理员可管理的团队 + 所有公开团队）
  const [teamOptions, setTeamOptions] = useState<Team[]>([]);

  // 测试数据状态
  const [testcases, setTestcases] = useState<TestcaseItem[]>([]);
  const [testcasesLoading, setTestcasesLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  // 权限校验
  useEffect(() => {
    if (!isAuthenticated || !currentUser) {
      navigate("/login", { replace: true });
      return;
    }
    if (currentUser.role !== "admin") {
      navigate("/", { replace: true });
    }
  }, [isAuthenticated, currentUser, navigate]);

  // 编辑模式时加载题目
  useEffect(() => {
    if (!isEdit || !problemId) return;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const p = await api.adminGetProblem(problemId);
        setForm({
          title: p.title,
          titleEn: p.titleEn,
          difficulty: p.difficulty,
          description: p.description,
          inputFormat: p.inputFormat ?? "",
          outputFormat: p.outputFormat ?? "",
          hint: p.hint ?? "",
          timeLimit: p.timeLimit,
          memoryLimit: p.memoryLimit,
          samples: p.samples ?? [],
          tags: p.tags ?? [],
          isHidden: Boolean(p.isHidden),
          teamId: p.teamId ?? null,
          teamVisibility: (p.teamVisibility as "public" | "team_only") ?? "public",
          spjEnabled: Boolean(p.spjEnabled),
          spjChecker: p.spjChecker ?? "",
          judgeEngine: (p.judgeEngine ?? "docker") as "docker" | "local_sandbox" | "wasm",
        });
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    })();
  }, [isEdit, problemId]);

  // 加载测试数据列表（编辑模式）
  useEffect(() => {
    if (!isEdit || !problemId) return;
    loadTestcases();
  }, [isEdit, problemId]);

  // 加载已有标签列表（创建和编辑模式都需要）
  useEffect(() => {
    loadTags();
  }, []);

  // 加载团队列表（管理员可将题目归属到任意团队）
  useEffect(() => {
    api.getTeams({ pageSize: 200 })
      .then((res) => {
        if ("items" in res) setTeamOptions(res.items);
      })
      .catch(() => setTeamOptions([]));
  }, []);

  const loadTags = async () => {
    setTagsLoading(true);
    try {
      const tags = await api.adminGetTags();
      setAvailableTags(tags.map((t) => t.name));
    } catch {
      // 静默失败，标签输入仍可用
    } finally {
      setTagsLoading(false);
    }
  };

  const toggleTag = (tagName: string) => {
    setForm((f) => {
      const isSelected = f.tags.includes(tagName);
      return {
        ...f,
        tags: isSelected
          ? f.tags.filter((t) => t !== tagName)
          : [...f.tags, tagName],
      };
    });
  };

  const handleAddNewTag = () => {
    const name = newTag.trim();
    if (!name) return;
    // 不允许重复
    if (form.tags.includes(name)) {
      setNewTagError("已选中该标签");
      setTimeout(() => setNewTagError(null), 2000);
      return;
    }
    // 加入可选列表（如果不存在）+ 选中
    if (!availableTags.includes(name)) {
      setAvailableTags((prev) => [...prev, name]);
    }
    setForm((f) => ({ ...f, tags: [...f.tags, name] }));
    setNewTag("");
    setNewTagError(null);
  };

  const loadTestcases = async () => {
    if (!problemId) return;
    setTestcasesLoading(true);
    try {
      const data = await api.adminGetTestcases(problemId);
      setTestcases(data.testcases);
    } catch (e) {
      // 静默失败，可能还没创建
    } finally {
      setTestcasesLoading(false);
    }
  };

  const update = (key: keyof typeof form, value: any) => {
    setForm((f) => ({ ...f, [key]: value }));
  };

  const handleSave = async () => {
    if (!form.title.trim() || !form.description.trim()) {
      setError("标题和描述必填");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        title: form.title.trim(),
        titleEn: form.titleEn.trim() || form.title.trim(),
        difficulty: form.difficulty,
        description: form.description,
        inputFormat: form.inputFormat,
        outputFormat: form.outputFormat,
        hint: form.hint,
        timeLimit: Number(form.timeLimit) || 1000,
        memoryLimit: Number(form.memoryLimit) || 256,
        samples: form.samples,
        tags: form.tags,
        isHidden: form.isHidden,
        teamId: form.teamId,
        teamVisibility: form.teamVisibility,
        spjEnabled: form.spjEnabled,
        spjChecker: form.spjEnabled ? form.spjChecker : "",
        judgeEngine: form.judgeEngine,
      };
      let savedProblem: Problem;
      if (isEdit && problemId) {
        savedProblem = await api.adminUpdateProblem(problemId, payload);
      } else {
        savedProblem = await api.adminCreateProblem(payload);
        // 创建成功后跳转到编辑页（这样可以马上上传测试数据）
        navigate(`/admin/problems/${savedProblem.id}/edit`, { replace: true });
        return;
      }
      setSavedAt(Date.now());
      setTimeout(() => setSavedAt(null), 2500);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleUploadTestcases = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !problemId) return;
    setUploading(true);
    setUploadError(null);
    setUploadSuccess(null);
    try {
      const result = await api.adminUploadTestcases(problemId, file);
      setUploadSuccess(`成功上传 ${result.count} 组测试数据`);
      await loadTestcases();
      setTimeout(() => setUploadSuccess(null), 3000);
    } catch (err) {
      setUploadError((err as Error).message);
    } finally {
      setUploading(false);
      // 清空 input，便于下次重新选择同一文件
      e.target.value = "";
    }
  };

  const handleDeleteTestcases = async () => {
    if (!problemId) return;
    const ok = await modal.confirm({
      title: "删除测试数据",
      message: "确认删除全部测试数据？此操作不可撤销。",
      confirmText: "全部删除",
      variant: "danger",
    });
    if (!ok) return;
    setUploading(true);
    setUploadError(null);
    try {
      await api.adminDeleteTestcases(problemId);
      setTestcases([]);
      setUploadSuccess("已删除全部测试数据");
      setTimeout(() => setUploadSuccess(null), 2500);
    } catch (e) {
      setUploadError((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const handleDownloadTestcases = () => {
    if (!problemId) return;
    const url = api.adminGetTestcasesDownloadUrl(problemId);
    const token = (window as any).__getAdminToken?.() ?? localStorage.getItem("codearena-storage");
    // 通过创建 a 标签下载（浏览器会自动带上 cookie；但 admin 用 Authorization header，
    // 这里需要 fetch 后转 blob）
    (async () => {
      try {
        const stored = localStorage.getItem("codearena-storage");
        const tk = stored ? JSON.parse(stored)?.state?.token : null;
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${tk}` },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = `problem-${problemId}-testcases.zip`;
        a.click();
        URL.revokeObjectURL(blobUrl);
      } catch (e) {
        setUploadError(`下载失败：${(e as Error).message}`);
      }
    })();
  };

  if (!currentUser || currentUser.role !== "admin") {
    return (
      <div className="container mx-auto max-w-7xl px-4 lg:px-6 py-20">
        <div className="flex flex-col items-center gap-3 text-bone-muted">
          <Loader2 className="w-5 h-5 animate-spin text-lime" />
          <span className="font-mono text-xs uppercase tracking-ultra-wide">权限校验中...</span>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="container mx-auto max-w-5xl px-4 lg:px-6 py-8">
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-5 h-5 animate-spin text-lime" />
        </div>
      </div>
    );
  }

  const formatSize = (bytes: number) => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
  };

  return (
    <div className="container mx-auto max-w-5xl px-4 lg:px-6 py-8">
      {/* 头部 */}
      <div className="mb-6">
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-bone-muted hover:text-lime transition-colors mb-4"
        >
          <ArrowLeft className="w-3 h-3" />
          返回管理控制台
        </Link>
        <div className="flex items-center gap-3 mb-2">
          <FileCode2 className="w-4 h-4 text-lime" />
          <span className="font-mono text-xs uppercase tracking-ultra-wide text-bone-muted">
            {isEdit ? `EDIT PROBLEM #${problemId}` : "CREATE PROBLEM"}
          </span>
        </div>
        <h1 className="font-display font-bold text-3xl md:text-4xl text-bone">
          {isEdit ? "编辑题目" : "新建题目"}
        </h1>
      </div>

      {/* 主表单 */}
      <Card className="p-6 mb-6 space-y-5">
        {error && (
          <div className="flex items-center gap-2 p-3 border border-magenta/40 bg-magenta/10 text-magenta text-xs font-mono">
            <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="标题（中文）*">
            <input
              type="text"
              value={form.title}
              onChange={(e) => update("title", e.target.value)}
              className="input-field"
              placeholder="例如：A+B Problem"
            />
          </Field>
          <Field label="标题（英文）">
            <input
              type="text"
              value={form.titleEn}
              onChange={(e) => update("titleEn", e.target.value)}
              className="input-field"
              placeholder="A Plus B Problem"
            />
          </Field>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <Field label="难度">
            <select
              value={form.difficulty}
              onChange={(e) => update("difficulty", e.target.value as Difficulty)}
              className="input-field"
            >
              <option value="Beginner">入门</option>
              <option value="EasyMinus">普及-</option>
              <option value="Easy">普及</option>
              <option value="MediumMinus">提高-</option>
              <option value="Medium">提高</option>
              <option value="Hard">省选</option>
              <option value="Expert">NOI</option>
            </select>
          </Field>
          <Field label="时间限制 (ms)">
            <input
              type="number"
              value={form.timeLimit}
              onChange={(e) => update("timeLimit", e.target.value)}
              className="input-field"
            />
          </Field>
          <Field label="内存限制 (MB)">
            <input
              type="number"
              value={form.memoryLimit}
              onChange={(e) => update("memoryLimit", e.target.value)}
              className="input-field"
            />
          </Field>
        </div>

        {/* 隐藏题目开关：开启后该题仅管理员和参加包含该题目的进行中比赛的普通用户可见和提交 */}
        <div className="flex items-start gap-3 p-3 border border-ink-border bg-ink-base/50">
          <button
            type="button"
            onClick={() => update("isHidden", !form.isHidden)}
            className={cn(
              "relative w-10 h-5 border flex-shrink-0 mt-0.5 transition-colors",
              form.isHidden ? "bg-flame/20 border-flame/40" : "bg-ink-base border-ink-border",
            )}
            aria-label="切换隐藏状态"
          >
            <span
              className={cn(
                "absolute top-0.5 w-3.5 h-3.5 transition-all",
                form.isHidden ? "left-5 bg-flame" : "left-0.5 bg-bone-muted",
              )}
            />
          </button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-0.5">
              {form.isHidden ? (
                <EyeOff className="w-3.5 h-3.5 text-flame" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-bone-faint" />
              )}
              <span className="font-mono text-xs uppercase tracking-wider text-bone">
                隐藏题目 / HIDDEN
              </span>
            </div>
            <p className="font-mono text-[11px] text-bone-faint leading-relaxed">
              开启后该题目在题库中默认不可见，仅<span className="text-lime">管理员</span>和<span className="text-lime">已报名包含该题目的进行中比赛</span>的普通用户可以查看与提交。
              适合作为比赛专用题目，避免赛前泄露。
            </p>
          </div>
        </div>

        {/* 团队归属：将题目归属到某个团队，并设置可见性 */}
        <div className="p-3 border border-ink-border bg-ink-base/50 space-y-3">
          <div className="flex items-center gap-2">
            <Users className="w-3.5 h-3.5 text-aqua" />
            <span className="font-mono text-xs uppercase tracking-wider text-bone">
              团队归属 / TEAM
            </span>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-mono text-[10px] uppercase tracking-wider text-bone-faint mb-1.5">
                所属团队
              </label>
              <select
                value={form.teamId ?? ""}
                onChange={(e) => update("teamId", e.target.value ? Number(e.target.value) : null)}
                className="input-field"
              >
                <option value="">无（全局题目）</option>
                {teamOptions.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}（#{t.id}）
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-mono text-[10px] uppercase tracking-wider text-bone-faint mb-1.5">
                团队可见性
              </label>
              <select
                value={form.teamVisibility}
                onChange={(e) => update("teamVisibility", e.target.value)}
                disabled={form.teamId == null}
                className="input-field disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <option value="public">公开（全网可见）</option>
                <option value="team_only">仅团队成员可见</option>
              </select>
            </div>
          </div>
          <p className="font-mono text-[11px] text-bone-faint leading-relaxed">
            将题目归属到团队后，可设为<span className="text-aqua">仅团队成员可见</span>（私有题库），或<span className="text-lime">公开</span>（全网可见但归属该团队）。管理员始终可见所有题目。
          </p>
        </div>

        {/* SPJ（Special Judge）开关与校验器代码 */}
        <div className="p-3 border border-ink-border bg-ink-base/50 space-y-3">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => update("spjEnabled", !form.spjEnabled)}
              className={cn(
                "relative w-10 h-5 border flex-shrink-0 mt-0.5 transition-colors",
                form.spjEnabled ? "bg-lime/20 border-lime/40" : "bg-ink-base border-ink-border",
              )}
              aria-label="切换 SPJ"
            >
              <span
                className={cn(
                  "absolute top-0.5 w-3.5 h-3.5 transition-all",
                  form.spjEnabled ? "left-5 bg-lime" : "left-0.5 bg-bone-muted",
                )}
              />
            </button>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-0.5">
                <FileCode2 className="w-3.5 h-3.5 text-lime" />
                <span className="font-mono text-xs uppercase tracking-wider text-bone">
                  SPJ 特殊评测 / SPECIAL JUDGE
                </span>
              </div>
              <p className="font-mono text-[11px] text-bone-faint leading-relaxed">
                开启后使用自定义 C++ 校验器代替文本比对。校验器接收 3 个参数：<code className="text-lime">&lt;input&gt; &lt;user_output&gt; &lt;expected&gt;</code>，退出码 <span className="text-lime">0</span> = AC，非 0 = WA。
              </p>
            </div>
          </div>

          {form.spjEnabled && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">
                  校验器代码（C++）
                </label>
                <button
                  type="button"
                  onClick={() => update("spjChecker", SPJ_TEMPLATE)}
                  className="font-mono text-[10px] text-aqua hover:text-lime transition-colors"
                >
                  载入模板
                </button>
              </div>
              <textarea
                value={form.spjChecker}
                onChange={(e) => update("spjChecker", e.target.value)}
                placeholder="// 点击「载入模板」获取示例校验器代码"
                className="w-full h-64 bg-ink-base border border-ink-border focus:border-lime/40 focus:outline-none p-3 font-mono text-xs text-bone resize-y"
                spellCheck={false}
              />
              <div className="flex items-start gap-2 p-2 bg-aqua/5 border border-aqua/20">
                <Info className="w-3 h-3 text-aqua flex-shrink-0 mt-0.5" />
                <div className="font-mono text-[10px] text-bone-muted leading-relaxed">
                  <div className="text-bone mb-1">校验器约定：</div>
                  <div className="text-bone-faint space-y-0.5">
                    <div>• 参数：<span className="text-lime">argv[1]</span>=输入文件，<span className="text-lime">argv[2]</span>=用户输出，<span className="text-lime">argv[3]</span>=期望答案</div>
                    <div>• 用 <code className="text-lime">freopen</code> 重定向读取文件，或用 <code className="text-lime">ifstream</code> 打开</div>
                    <div>• 返回 <span className="text-lime">0</span> 表示 AC（通过），返回非 0 表示 WA（错误）</div>
                    <div>• 校验器超时 10 秒，编译上限 30 秒，使用 -O2 优化</div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 判题引擎选择 */}
        <div className="p-3 border border-ink-border bg-ink-base/50 space-y-3">
          <div className="flex items-start gap-3">
            <Cpu className="w-3.5 h-3.5 text-aqua flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-0.5">
                <span className="font-mono text-xs uppercase tracking-wider text-bone">
                  判题引擎 / JUDGE ENGINE
                </span>
              </div>
              <p className="font-mono text-[11px] text-bone-faint leading-relaxed">
                选择判题方式。Docker 容器隔离最强；本地沙箱无需 Docker 启动快；WASM 默认禁用系统调用最安全。
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {([
              { value: "docker", label: "Docker 容器", desc: "容器隔离", color: "lime" },
              { value: "local_sandbox", label: "本地沙箱", desc: "进程降权", color: "aqua" },
              { value: "wasm", label: "WASM 运行时", desc: "仅 C++", color: "magenta" },
            ] as const).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => update("judgeEngine", opt.value)}
                className={cn(
                  "p-2.5 border text-left transition-colors",
                  form.judgeEngine === opt.value
                    ? "border-lime/40 bg-lime/10"
                    : "border-ink-border bg-ink-base hover:border-bone-faint",
                )}
              >
                <div className={cn(
                  "font-mono text-xs mb-0.5",
                  form.judgeEngine === opt.value ? "text-lime" : "text-bone-muted",
                )}>
                  {opt.label}
                </div>
                <div className="font-mono text-[10px] text-bone-faint">{opt.desc}</div>
              </button>
            ))}
          </div>

          {form.judgeEngine === "wasm" && (
            <div className="flex items-start gap-2 p-2 bg-flame/5 border border-flame/20">
              <Info className="w-3 h-3 text-flame flex-shrink-0 mt-0.5" />
              <div className="font-mono text-[10px] text-bone-muted leading-relaxed">
                WASM 模式仅支持 C++（通过 clang --target=wasm32-wasi 编译），不支持 SPJ。
                需服务器安装 wasmtime、clang++ 和 wasi-sysroot。
              </div>
            </div>
          )}
          {form.judgeEngine === "local_sandbox" && (
            <div className="flex items-start gap-2 p-2 bg-aqua/5 border border-aqua/20">
              <Info className="w-3 h-3 text-aqua flex-shrink-0 mt-0.5" />
              <div className="font-mono text-[10px] text-bone-muted leading-relaxed">
                本地沙箱使用服务器原生编译器/解释器，通过降权（nobody）+ 超时 SIGKILL + VmRSS 内存监控实现隔离。
                需服务器安装 g++、python3、javac、node。
              </div>
            </div>
          )}
        </div>

        <Field label="标签（可多选，支持新增）">
          <div className="border border-ink-border bg-ink-base p-3 space-y-3">
            {/* 已选标签列表 */}
            {form.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pb-2.5 border-b border-ink-border">
                {form.tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono bg-lime/15 border border-lime/40 text-lime hover:bg-lime/25 transition-colors"
                  >
                    {tag}
                    <X className="w-2.5 h-2.5" />
                  </button>
                ))}
              </div>
            )}

            {/* 可选标签列表（点选） */}
            <div>
              {tagsLoading ? (
                <div className="flex items-center gap-2 text-bone-faint">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span className="font-mono text-[11px]">加载标签中...</span>
                </div>
              ) : availableTags.length === 0 ? (
                <p className="font-mono text-[11px] text-bone-faint">
                  // 暂无已有标签，请在下方输入新标签
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {availableTags.map((tag) => {
                    const selected = form.tags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        className={cn(
                          "inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono border transition-all",
                          selected
                            ? "bg-lime/15 border-lime/40 text-lime"
                            : "border-ink-border text-bone-muted hover:border-lime/30 hover:text-bone hover:bg-white/5",
                        )}
                      >
                        {selected && <Check className="w-2.5 h-2.5" />}
                        {tag}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 新增自定义标签 */}
            <div className="flex items-center gap-2 pt-2 border-t border-ink-border">
              <TagIcon className="w-3.5 h-3.5 text-bone-faint flex-shrink-0" />
              <input
                type="text"
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddNewTag();
                  }
                }}
                className="flex-1 bg-transparent font-mono text-xs text-bone placeholder:text-bone-faint focus:outline-none"
                placeholder="输入新标签名，回车添加"
              />
              <button
                type="button"
                onClick={handleAddNewTag}
                disabled={!newTag.trim()}
                className="btn-ghost !py-1 !px-2.5 !text-[11px] flex items-center gap-1 disabled:opacity-30"
              >
                <Plus className="w-3 h-3" />
                添加
              </button>
            </div>
            {newTagError && (
              <p className="font-mono text-[11px] text-magenta">{newTagError}</p>
            )}
          </div>
        </Field>

        <Field label="题目描述（支持 Markdown）*">
          <MarkdownEditor
            value={form.description}
            onChange={(v) => update("description", v)}
            minHeight="220px"
            placeholder={"## 题目描述\n\n输入两个整数 a 和 b，输出它们的和。\n\n## 输入格式\n\n两个整数 a 和 b (-10^9 <= a, b <= 10^9)"}
          />
        </Field>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="输入格式">
            <textarea
              value={form.inputFormat}
              onChange={(e) => update("inputFormat", e.target.value)}
              className="input-field min-h-[80px] font-mono text-xs"
            />
          </Field>
          <Field label="输出格式">
            <textarea
              value={form.outputFormat}
              onChange={(e) => update("outputFormat", e.target.value)}
              className="input-field min-h-[80px] font-mono text-xs"
            />
          </Field>
        </div>

        <Field label="提示（可选，支持 Markdown 多行）">
          <textarea
            value={form.hint}
            onChange={(e) => update("hint", e.target.value)}
            className="input-field min-h-[100px] font-mono text-xs"
            placeholder="可输入多行提示，支持 Markdown 语法..."
          />
        </Field>

        <Field label="样例">
          <div className="space-y-3">
            {form.samples.length === 0 && (
              <p className="font-mono text-[11px] text-bone-faint">// 暂无样例，点击下方按钮添加</p>
            )}
            {form.samples.map((sample, i) => (
              <div key={i} className="border border-ink-border bg-ink-base">
                <div className="flex items-center justify-between px-3 py-1.5 border-b border-ink-border bg-ink-panel">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-bone-muted">
                    样例 #{i + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = form.samples.filter((_, idx) => idx !== i);
                      update("samples", next);
                    }}
                    className="text-bone-faint hover:text-magenta transition-colors"
                    title="删除样例"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid md:grid-cols-2 gap-px bg-ink-border">
                  <div className="bg-ink-base">
                    <div className="px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-bone-faint border-b border-ink-border">
                      输入
                    </div>
                    <textarea
                      value={sample.input}
                      onChange={(e) => {
                        const next = form.samples.map((s, idx) =>
                          idx === i ? { ...s, input: e.target.value } : s,
                        );
                        update("samples", next);
                      }}
                      className="w-full bg-transparent px-2 py-1.5 font-mono text-xs text-bone focus:outline-none resize-y min-h-[60px]"
                      placeholder="1 2"
                    />
                  </div>
                  <div className="bg-ink-base">
                    <div className="px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-lime/70 border-b border-ink-border">
                      输出
                    </div>
                    <textarea
                      value={sample.output}
                      onChange={(e) => {
                        const next = form.samples.map((s, idx) =>
                          idx === i ? { ...s, output: e.target.value } : s,
                        );
                        update("samples", next);
                      }}
                      className="w-full bg-transparent px-2 py-1.5 font-mono text-xs text-bone focus:outline-none resize-y min-h-[60px]"
                      placeholder="3"
                    />
                  </div>
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() => {
                const next = [...form.samples, { input: "", output: "" }];
                update("samples", next);
              }}
              className="btn-ghost !py-1.5 !px-3 !text-[11px] flex items-center gap-1.5"
            >
              <Plus className="w-3 h-3" />
              添加样例
            </button>
          </div>
        </Field>

        {/* 操作按钮 */}
        <div className="flex items-center justify-end gap-3 pt-2 border-t border-ink-border">
          {savedAt && (
            <span className="font-mono text-xs text-lime flex items-center gap-1">
              <Check className="w-3 h-3" /> 已保存
            </span>
          )}
          <Link to="/admin" className="btn-ghost !py-2 !px-4 !text-xs">
            取消
          </Link>
          <button
            onClick={handleSave}
            disabled={saving}
            className="btn-primary !py-2 !px-4 !text-xs flex items-center gap-2 disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            {isEdit ? "保存修改" : "创建题目"}
          </button>
        </div>
      </Card>

      {/* 测试数据管理（仅编辑模式） */}
      {isEdit && problemId && (
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <FileArchive className="w-4 h-4 text-lime" />
              <h2 className="font-mono text-xs uppercase tracking-ultra-wide text-bone">
                测试数据 / TESTCASES
              </h2>
              <span className="font-mono text-[10px] text-bone-faint">
                {testcases.length} 组
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleDownloadTestcases}
                disabled={testcases.length === 0}
                className="btn-ghost !py-1.5 !px-3 !text-[11px] flex items-center gap-1.5 disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <Download className="w-3 h-3" />
                下载
              </button>
              <button
                onClick={handleDeleteTestcases}
                disabled={testcases.length === 0 || uploading}
                className="btn-ghost !py-1.5 !px-3 !text-[11px] flex items-center gap-1.5 text-magenta hover:!border-magenta/40 disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <Trash2 className="w-3 h-3" />
                清空
              </button>
            </div>
          </div>

          {/* 上传区 */}
          <div className="border border-dashed border-ink-border hover:border-lime/40 transition-colors p-6 mb-4">
            <label className="flex flex-col items-center gap-3 cursor-pointer">
              <div className="w-10 h-10 border border-lime/40 bg-lime/5 flex items-center justify-center">
                {uploading ? (
                  <Loader2 className="w-5 h-5 text-lime animate-spin" />
                ) : (
                  <Upload className="w-5 h-5 text-lime" />
                )}
              </div>
              <div className="text-center">
                <div className="font-mono text-xs text-bone mb-1">
                  {uploading ? "上传中..." : "点击选择 zip 文件"}
                </div>
                <div className="font-mono text-[10px] text-bone-faint">
                  ZIP 文件必须包含 1.in, 1.ans, 2.in, 2.ans, ...
                </div>
              </div>
              <input
                type="file"
                accept=".zip,application/zip"
                onChange={handleUploadTestcases}
                disabled={uploading}
                className="hidden"
              />
            </label>
          </div>

          {/* 规范提示 */}
          <div className="flex items-start gap-2 p-3 bg-ink-base/50 border border-ink-border mb-4">
            <Info className="w-3.5 h-3.5 text-aqua flex-shrink-0 mt-0.5" />
            <div className="font-mono text-[11px] text-bone-muted leading-relaxed">
              <div className="text-bone mb-1">ZIP 文件命名规范：</div>
              <div className="text-bone-faint space-y-0.5">
                <div>• zip 中只能包含 <span className="text-lime">N.in</span>（输入）和 <span className="text-lime">N.ans</span>（答案）文件</div>
                <div>• N 从 1 开始，必须连续（1, 2, 3, ...）</div>
                <div>• 每个编号必须同时有 .in 和 .ans 两个文件</div>
                <div>• 不允许子目录、隐藏文件、其他格式文件</div>
                <div>• 上传会覆盖原有测试数据</div>
              </div>
            </div>
          </div>

          {/* 上传消息 */}
          {uploadError && (
            <div className="flex items-center gap-2 p-3 mb-3 border border-magenta/40 bg-magenta/10 text-magenta text-xs font-mono">
              <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
              {uploadError}
            </div>
          )}
          {uploadSuccess && (
            <div className="flex items-center gap-2 p-3 mb-3 border border-lime/40 bg-lime/10 text-lime text-xs font-mono">
              <Check className="w-3.5 h-3.5 flex-shrink-0" />
              {uploadSuccess}
            </div>
          )}

          {/* 测试数据列表 */}
          {testcasesLoading ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="w-4 h-4 animate-spin text-lime" />
            </div>
          ) : testcases.length === 0 ? (
            <div className="text-center py-8">
              <FileText className="w-6 h-6 text-bone-faint mx-auto mb-2" />
              <p className="font-mono text-xs text-bone-muted">尚无测试数据</p>
              <p className="font-mono text-[10px] text-bone-faint mt-1">
                请先保存题目后上传 zip 文件
              </p>
            </div>
          ) : (
            <div className="border border-ink-border">
              <table className="w-full text-left">
                <thead className="bg-ink-base/50 border-b border-ink-border">
                  <tr>
                    <th className="px-3 py-2 font-mono text-[10px] uppercase tracking-wider text-bone-faint w-16">#</th>
                    <th className="px-3 py-2 font-mono text-[10px] uppercase tracking-wider text-bone-faint">输入文件</th>
                    <th className="px-3 py-2 font-mono text-[10px] uppercase tracking-wider text-bone-faint">答案文件</th>
                  </tr>
                </thead>
                <tbody>
                  {testcases.map((tc) => (
                    <tr key={tc.index} className="border-b border-ink-border/50 hover:bg-ink-base/30">
                      <td className="px-3 py-2 font-mono text-sm text-lime">{tc.index}</td>
                      <td className="px-3 py-2 font-mono text-xs text-bone-muted">
                        {tc.index}.in
                        <span className="text-bone-faint ml-2">({formatSize(tc.inputSize)})</span>
                      </td>
                      <td className="px-3 py-2 font-mono text-xs text-bone-muted">
                        {tc.index}.ans
                        <span className="text-bone-faint ml-2">({formatSize(tc.answerSize)})</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block font-mono text-[10px] uppercase tracking-wider text-bone-muted mb-1.5">
        {label}
      </label>
      {children}
    </div>
  );
}
