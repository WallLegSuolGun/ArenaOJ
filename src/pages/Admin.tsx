import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Shield, LayoutDashboard, FileCode2, Settings, Users as UsersIcon,
  Plus, Pencil, Trash2, X, Save, Check, AlertTriangle, Loader2, Tag,
  Trophy, Calendar, RefreshCw, Search, UserCog, EyeOff, Eye, Lock,
  Zap, Bot, Play, KeyRound, Activity, BrainCircuit, Info,
  Megaphone, ToggleLeft, ToggleRight, UserPlus, Mail,
  ClipboardCheck, ThumbsUp, ThumbsDown, RotateCcw,
} from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { api } from "@/lib/api";
import { useModal } from "@/components/ui/Modal";
import type { Problem, Difficulty, SiteConfig, Contest, ContestType, Team, CheatingAlert, CheatingAlertType, CheatingAlertStatus, CheatingSeverity, CheatingStats } from "@/types";
import { DifficultyTag } from "@/components/ui/Tags";
import { Card } from "@/components/ui/Card";
import Pagination from "@/components/ui/Pagination";
import { Dropdown, type DropdownOption } from "@/components/ui/Dropdown";
import { cn, formatDateTime } from "@/lib/utils";

type Tab = "dashboard" | "problems" | "contests" | "tags" | "config" | "users" | "anticheat" | "ai-detection" | "announcements" | "solution-review";

const TABS: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "dashboard", label: "仪表板", icon: LayoutDashboard },
  { id: "problems", label: "题目管理", icon: FileCode2 },
  { id: "contests", label: "比赛管理", icon: Trophy },
  { id: "tags", label: "标签", icon: Tag },
  { id: "config", label: "站点配置", icon: Settings },
  { id: "users", label: "用户管理", icon: UsersIcon },
  { id: "solution-review", label: "题解审核", icon: ClipboardCheck },
  { id: "anticheat", label: "防作弊", icon: Shield },
  { id: "ai-detection", label: "AI 检测", icon: Bot },
  { id: "announcements", label: "站点提醒", icon: Megaphone },
];

export default function Admin() {
  const navigate = useNavigate();
  const { currentUser, isAuthenticated } = useAppStore();
  const [tab, setTab] = useState<Tab>("dashboard");

  // 权限校验：未登录或非管理员直接跳走
  useEffect(() => {
    if (!isAuthenticated || !currentUser) {
      navigate("/login", { replace: true });
      return;
    }
    if (currentUser.role !== "admin") {
      navigate("/", { replace: true });
    }
  }, [isAuthenticated, currentUser, navigate]);

  if (!currentUser || currentUser.role !== "admin") {
    return (
      <div className="container mx-auto max-w-7xl px-4 lg:px-6 py-20">
        <div className="flex flex-col items-center gap-3 text-bone-muted">
          <Shield className="w-8 h-8 text-magenta animate-pulse" />
          <span className="font-mono text-sm uppercase tracking-ultra-wide">权限校验中...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto max-w-7xl px-4 lg:px-6 py-6 sm:py-8">
      {/* 头部 */}
      <div className="mb-6 sm:mb-8">
        <div className="flex items-center gap-3 mb-3">
          <Shield className="w-4 h-4 text-magenta" />
          <span className="font-mono text-xs uppercase tracking-ultra-wide text-bone-muted">
            ADMIN PANEL / 控制台
          </span>
        </div>
        <h1 className="font-display font-bold text-3xl sm:text-4xl md:text-5xl text-bone mb-2">
          管理<span className="text-magenta">/</span>控制台
        </h1>
        <p className="font-mono text-xs sm:text-sm text-bone-faint">
          // ACCESS GRANTED · 欢迎回来 <span className="text-lime">{currentUser.username}</span>
        </p>
      </div>

      {/* Tab 切换 */}
      <div className="flex flex-wrap gap-1 mb-6 sm:mb-8 border-b border-ink-border overflow-x-auto">
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "relative px-3 sm:px-4 py-2.5 font-mono text-xs uppercase tracking-wider transition-colors flex items-center gap-2 -mb-px border-b-2 whitespace-nowrap",
                active
                  ? "text-lime border-lime"
                  : "text-bone-muted border-transparent hover:text-bone hover:border-ink-border",
              )}
            >
              <t.icon className="w-3.5 h-3.5" />
              {t.label}
              {active && (
                <motion.div
                  layoutId="admin-tab-glow"
                  className="absolute inset-0 bg-lime/5 -z-10"
                />
              )}
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2 }}
        >
          {tab === "dashboard" && <DashboardPanel />}
          {tab === "problems" && <ProblemsPanel />}
          {tab === "contests" && <ContestsPanel />}
          {tab === "tags" && <TagsPanel />}
          {tab === "config" && <ConfigPanel />}
          {tab === "users" && <UsersPanel />}
          {tab === "anticheat" && <AnticheatPanel />}
          {tab === "ai-detection" && <AiDetectionPanel />}
          {tab === "announcements" && <AnnouncementsPanel />}
          {tab === "solution-review" && <SolutionReviewPanel />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

// ============ 仪表板 ============
function DashboardPanel() {
  const [stats, setStats] = useState<{
    problems: number;
    users: number;
    submissions: number;
    contests: number;
    todaySubmissions: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await api.adminGetDashboard();
        setStats(data);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <Loading />;
  if (error) return <ErrorBox message={error} />;
  if (!stats) return null;

  const cards = [
    { label: "题目总数", value: stats.problems, color: "text-lime", icon: FileCode2 },
    { label: "用户总数", value: stats.users, color: "text-aqua", icon: UsersIcon },
    { label: "提交总数", value: stats.submissions, color: "text-magenta", icon: Check },
    { label: "比赛总数", value: stats.contests, color: "text-flame", icon: Shield },
    { label: "今日提交", value: stats.todaySubmissions, color: "text-lime", icon: LayoutDashboard },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
      {cards.map((c) => (
        <Card key={c.label} className="p-4 sm:p-5 group hover:border-white/20">
          <div className="flex items-center justify-between mb-3">
            <c.icon className={cn("w-4 h-4", c.color)} />
            <span className="font-mono text-[9px] uppercase tracking-ultra-wide text-bone-faint">
              LIVE
            </span>
          </div>
          <div className={cn("font-display font-bold text-2xl sm:text-3xl mb-1", c.color)}>
            {c.value.toLocaleString()}
          </div>
          <div className="font-mono text-[10px] sm:text-[11px] uppercase tracking-wider text-bone-muted">
            {c.label}
          </div>
        </Card>
      ))}
    </div>
  );
}

// ============ 题目管理 ============
function ProblemsPanel() {
  const modal = useModal();
  const [problems, setProblems] = useState<Problem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [togglingHiddenId, setTogglingHiddenId] = useState<number | null>(null);
  const PAGE_SIZE = 20;

  const load = async (p: number, search?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminGetProblemsPaged({ page: p, pageSize: PAGE_SIZE, search: search || undefined });
      setProblems(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(page, searchQuery);
  }, [page, searchQuery]);

  // debounce 搜索输入：300ms 后触发查询
  useEffect(() => {
    const t = setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const handleDelete = async (id: number) => {
    const ok = await modal.confirm({
      title: "删除题目",
      message: `确认删除题目 #${id}？此操作不可撤销（含测试数据）。`,
      confirmText: "删除",
      variant: "danger",
    });
    if (!ok) return;
    try {
      await api.adminDeleteProblem(id);
      // 删除后重新拉取当前页
      load(page, searchQuery);
    } catch (e) {
      await modal.alert({ message: `删除失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  // 快速切换题目隐藏状态：开启后该题仅管理员和参加包含该题目的进行中比赛的普通用户可见和提交
  const handleToggleHidden = async (p: Problem) => {
    setTogglingHiddenId(p.id);
    const prev = !!p.isHidden;
    // 乐观更新
    setProblems((list) => list.map((x) => (x.id === p.id ? { ...x, isHidden: !prev } : x)));
    try {
      await api.adminUpdateProblem(p.id, { isHidden: !prev });
    } catch (e) {
      // 失败回滚
      setProblems((list) => list.map((x) => (x.id === p.id ? { ...x, isHidden: prev } : x)));
      await modal.alert({ message: `切换失败：${(e as Error).message}`, variant: "danger" });
    } finally {
      setTogglingHiddenId(null);
    }
  };

  const totalProblemPages = totalPages;
  const safeProblemPage = Math.min(page, totalProblemPages);
  const pagedProblems = problems;

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <span className="font-mono text-xs text-bone-muted hidden sm:inline">
          {searchQuery ? `// ${total} 条结果` : `// ${total} PROBLEMS`}
        </span>
        <div className="relative flex-1 sm:flex-none sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-bone-faint pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="搜索标题或英文标题..."
            className="input-field !pl-9 !py-2 !text-sm w-full"
          />
          {searchInput && (
            <button
              onClick={() => setSearchInput("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-bone-faint hover:text-bone transition-colors"
              aria-label="清除"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <Link
          to="/admin/problems/new"
          className="btn-primary !py-2 !px-4 !text-xs flex items-center gap-2 self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          新建题目
        </Link>
      </div>

      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox message={error} />
      ) : problems.length === 0 ? (
        <Card className="p-12 text-center">
          <FileCode2 className="w-8 h-8 text-bone-faint mx-auto mb-3" />
          <p className="font-mono text-sm text-bone-muted">
            {searchQuery ? "未找到匹配的题目" : "暂无题目，点击右上角新建"}
          </p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[640px]">
              <thead className="bg-ink-base/50 border-b border-ink-border">
                <tr>
                  <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint">#</th>
                  <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint">标题</th>
                  <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint">难度</th>
                  <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint hidden md:table-cell">提交</th>
                  <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint hidden md:table-cell">通过率</th>
                  <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint hidden lg:table-cell">状态</th>
                  <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {pagedProblems.map((p) => (
                  <tr key={p.id} className="border-b border-ink-border/50 hover:bg-ink-base/30 transition-colors">
                    <td className="px-4 py-3 font-mono text-sm text-bone-muted">{p.id}</td>
                    <td className="px-4 py-3">
                      <Link to={`/problems/${p.id}`} className="text-sm text-bone hover:text-lime transition-colors">
                        {p.title}
                      </Link>
                      <div className="font-mono text-[10px] text-bone-faint mt-0.5">{p.titleEn}</div>
                    </td>
                    <td className="px-4 py-3"><DifficultyTag difficulty={p.difficulty} /></td>
                    <td className="px-4 py-3 font-mono text-sm text-bone-muted hidden md:table-cell">
                      {p.totalSubmissions}
                    </td>
                    <td className="px-4 py-3 font-mono text-sm text-bone-muted hidden md:table-cell">
                      {p.totalSubmissions > 0
                        ? ((p.acSubmissions / p.totalSubmissions) * 100).toFixed(1) + "%"
                        : "—"}
                    </td>
                    <td className="px-4 py-3 hidden lg:table-cell">
                      <button
                        onClick={() => handleToggleHidden(p)}
                        disabled={togglingHiddenId === p.id}
                        title={p.isHidden ? "当前为隐藏，点击设为公开" : "当前为公开，点击设为隐藏"}
                        className={cn(
                          "inline-flex items-center gap-1.5 px-2 py-1 font-mono text-[10px] uppercase tracking-wider border transition-colors disabled:opacity-50",
                          p.isHidden
                            ? "border-flame/40 bg-flame/10 text-flame hover:bg-flame/20"
                            : "border-lime/30 bg-lime/5 text-lime hover:bg-lime/15",
                        )}
                      >
                        {togglingHiddenId === p.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : p.isHidden ? (
                          <EyeOff className="w-3 h-3" />
                        ) : (
                          <Eye className="w-3 h-3" />
                        )}
                        {p.isHidden ? "隐藏" : "公开"}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Link
                          to={`/admin/problems/${p.id}/edit`}
                          className="p-1.5 text-bone-muted hover:text-lime hover:bg-lime/10 transition-colors"
                          aria-label="编辑"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Link>
                        <button
                          onClick={() => handleDelete(p.id)}
                          className="p-1.5 text-bone-muted hover:text-magenta hover:bg-magenta/10 transition-colors"
                          aria-label="删除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalProblemPages > 1 && (
            <div className="px-4 py-3 border-t border-ink-border">
              <Pagination
                page={safeProblemPage}
                totalPages={totalProblemPages}
                onPageChange={setPage}
                label={`共 ${total} 题 · 第 ${safeProblemPage} / ${totalProblemPages} 页`}
              />
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

// ============ 比赛管理 ============
type ContestForm = {
  title: string;
  description: string;
  startTime: number; // ms
  endTime: number; // ms
  type: ContestType;
  accentColor: "lime" | "magenta" | "flame" | "aqua";
  organizer: string;
  problemIds: number[];
  // Rating 结算策略（管理员可配置）
  ratingEnabled: boolean;
  ratingKFactor: number;
  ratingAllowLoss: boolean;
  ratingMinGain: number;
  ratingMaxGain: number;
  ratingMaxLoss: number;
  // 团队归属（团队私有比赛）
  teamId: number | null;
  teamVisibility: "public" | "team_only";
  // 防作弊开关（默认开启）
  anticheatEnabled: boolean;
};

const EMPTY_FORM: ContestForm = {
  title: "",
  description: "",
  startTime: Date.now() + 60 * 60 * 1000,
  endTime: Date.now() + 3 * 60 * 60 * 1000,
  type: "Rated",
  accentColor: "lime",
  organizer: "",
  problemIds: [],
  // Rating 默认策略：关闭结算（练习赛），开启后使用竞技模式（允许扣减）
  ratingEnabled: false,
  ratingKFactor: 32,
  ratingAllowLoss: true,
  ratingMinGain: 0,
  ratingMaxGain: 200,
  ratingMaxLoss: 100,
  // 团队归属默认：全局公开比赛
  teamId: null,
  teamVisibility: "public",
  // 防作弊默认开启
  anticheatEnabled: true,
};

// 时间戳 <-> datetime-local 输入值（分钟精度）
function toDatetimeLocal(ms: number): string {
  const d = new Date(ms);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
function fromDatetimeLocal(s: string): number {
  return new Date(s).getTime();
}

function ContestsPanel() {
  const modal = useModal();
  const [contests, setContests] = useState<Contest[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // 编辑/创建表单
  const [editing, setEditing] = useState<Contest | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ContestForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const PAGE_SIZE = 15;
  // 题目 ID 输入框临时文本
  const [pidInput, setPidInput] = useState("");
  // 团队选项（管理员可将比赛归属到任意团队）
  const [teamOptions, setTeamOptions] = useState<Team[]>([]);

  // 加载团队列表（用于比赛归属选择）
  useEffect(() => {
    api.getTeams({ pageSize: 200 })
      .then((res) => {
        if ("items" in res) setTeamOptions(res.items);
      })
      .catch(() => setTeamOptions([]));
  }, []);

  const load = async (p: number, search?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminGetContestsPaged({ page: p, pageSize: PAGE_SIZE, search: search || undefined });
      setContests(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(page, searchQuery);
  }, [page, searchQuery]);

  // debounce 搜索输入：300ms 后触发查询
  useEffect(() => {
    const t = setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, startTime: Date.now() + 60 * 60 * 1000, endTime: Date.now() + 3 * 60 * 60 * 1000 });
    setPidInput("");
    setShowForm(true);
  };

  const openEdit = (c: Contest) => {
    setEditing(c);
    setForm({
      title: c.title,
      description: c.description,
      startTime: c.startTime,
      endTime: c.endTime,
      type: c.type,
      accentColor: c.accentColor,
      organizer: c.organizer,
      problemIds: [...c.problemIds],
      ratingEnabled: c.ratingEnabled ?? false,
      ratingKFactor: c.ratingKFactor ?? 32,
      ratingAllowLoss: c.ratingAllowLoss ?? true,
      ratingMinGain: c.ratingMinGain ?? 0,
      ratingMaxGain: c.ratingMaxGain ?? 200,
      ratingMaxLoss: c.ratingMaxLoss ?? 100,
      teamId: c.teamId ?? null,
      teamVisibility: (c.teamVisibility as "public" | "team_only") ?? "public",
      anticheatEnabled: c.anticheatEnabled ?? true,
    });
    setPidInput("");
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditing(null);
    setForm(EMPTY_FORM);
    setPidInput("");
  };

  const handleAddPid = () => {
    const trimmed = pidInput.trim();
    if (!trimmed) return;
    // 支持逗号/空格分隔
    const parts = trimmed.split(/[\s,，]+/).map((x) => Number(x)).filter((n) => !Number.isNaN(n) && n > 0);
    const next = [...form.problemIds];
    for (const p of parts) {
      if (!next.includes(p)) next.push(p);
    }
    setForm({ ...form, problemIds: next });
    setPidInput("");
  };

  const handleRemovePid = (pid: number) => {
    setForm({ ...form, problemIds: form.problemIds.filter((p) => p !== pid) });
  };

  const handleSave = async () => {
    if (!form.title.trim()) {
      await modal.alert({ message: "请填写比赛名称", variant: "warning" });
      return;
    }
    if (form.endTime <= form.startTime) {
      await modal.alert({ message: "结束时间必须晚于开始时间", variant: "warning" });
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = { ...form };
      if (editing) {
        await api.adminUpdateContest(editing.id, payload);
      } else {
        await api.adminCreateContest(payload);
      }
      closeForm();
      // 重新拉取当前页（新建则回第 1 页）
      load(editing ? page : 1, searchQuery);
      if (!editing) setPage(1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number, title: string) => {
    const ok = await modal.confirm({
      title: "删除比赛",
      message: `确认删除比赛「${title}」？此操作不可撤销。`,
      confirmText: "删除",
      variant: "danger",
    });
    if (!ok) return;
    try {
      await api.adminDeleteContest(id);
      // 若当前页删空且非第 1 页，回退一页；否则刷新当前页
      if (contests.length === 1 && page > 1) {
        setPage((p) => p - 1);
      } else {
        load(page, searchQuery);
      }
    } catch (e) {
      await modal.alert({ message: `删除失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  const handleSyncStatus = async () => {
    try {
      const r = await api.adminSyncContestStatus();
      await modal.alert({ message: `已同步 ${r.synced} 场比赛状态`, variant: "success" });
      load(page, searchQuery);
    } catch (e) {
      await modal.alert({ message: `同步失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  const handleSettle = async (c: Contest, force = false) => {
    const msg = force
      ? `确认强制重新结算「${c.title}」的 Rating？\n注意：强制结算不会回滚之前的 Rating 变化，而是基于当前 Rating 重新计算 Delta。`
      : `确认手动结算「${c.title}」的 Rating？`;
    const ok = await modal.confirm({
      title: force ? "强制重新结算" : "结算比赛 Rating",
      message: msg,
      confirmText: "结算",
      variant: force ? "danger" : "info",
    });
    if (!ok) return;
    try {
      const r = await api.adminSettleContest(c.id, force);
      if (r.settled) {
        await modal.alert({ message: `结算成功：共 ${r.participants} 名参赛者已更新 Rating`, variant: "success" });
      } else {
        const reasonMap: Record<string, string> = {
          contest_not_found: "比赛不存在",
          contest_not_ended: "比赛尚未结束",
          rating_disabled: "比赛未启用 Rating 结算",
          already_settled: "比赛已结算（可使用强制重新结算）",
        };
        await modal.alert({ message: `跳过结算：${reasonMap[r.skipped ?? ""] || r.skipped || "未知原因"}`, variant: "warning" });
      }
      load(page, searchQuery);
    } catch (e) {
      await modal.alert({ message: `结算失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  const totalContestPages = totalPages;
  const safeContestPage = Math.min(page, totalContestPages);
  const pagedContests = contests;

  if (loading && contests.length === 0) return <Loading />;
  if (error && contests.length === 0) return <ErrorBox message={error} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <span className="font-mono text-xs text-bone-muted hidden sm:inline">
          {searchQuery ? `// ${total} 条结果` : `// ${total} CONTESTS`}
        </span>
        <div className="relative flex-1 sm:flex-none sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-bone-faint pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="搜索比赛名称或组织者..."
            className="input-field !pl-9 !py-2 !text-sm w-full"
          />
          {searchInput && (
            <button
              onClick={() => setSearchInput("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-bone-faint hover:text-bone transition-colors"
              aria-label="清除"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={handleSyncStatus}
            className="btn-ghost !py-2 !px-3 !text-xs flex items-center gap-2"
            aria-label="同步状态"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">同步状态</span>
          </button>
          <button
            onClick={openCreate}
            className="btn-primary !py-2 !px-4 !text-xs flex items-center gap-2"
          >
            <Plus className="w-3.5 h-3.5" />
            新建比赛
          </button>
        </div>
      </div>

      {contests.length === 0 ? (
        <Card className="p-12 text-center">
          <Trophy className="w-8 h-8 text-bone-faint mx-auto mb-3" />
          <p className="font-mono text-sm text-bone-muted">
            {searchQuery ? "未找到匹配的比赛" : "暂无比赛，点击右上角新建"}
          </p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full text-left min-w-[720px]">
            <thead className="bg-ink-base/50 border-b border-ink-border">
              <tr>
                <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint">#</th>
                <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint">比赛名称</th>
                <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint hidden md:table-cell">时间</th>
                <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint">类型</th>
                <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint">状态</th>
                <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint hidden md:table-cell">题目</th>
                <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {pagedContests.map((c) => (
                <tr key={c.id} className="border-b border-ink-border/50 hover:bg-ink-base/30 transition-colors">
                  <td className="px-4 py-3 font-mono text-sm text-bone-muted">{c.id}</td>
                  <td className="px-4 py-3">
                    <Link to={`/contests/${c.id}`} className="text-sm text-bone hover:text-lime transition-colors">
                      {c.title}
                    </Link>
                    <div className="font-mono text-[10px] text-bone-faint mt-0.5">
                      by {c.organizer || "—"} · {c.participants} 人
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-bone-muted hidden md:table-cell">
                    <div className="flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-lime" />
                      {formatDateTime(c.startTime)}
                    </div>
                    <div className="text-bone-faint text-[10px] mt-0.5">→ {formatDateTime(c.endTime)}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={cn(
                      "inline-flex items-center px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider border",
                      c.type === "Rated" ? "border-flame/40 bg-flame/10 text-flame" :
                      c.type === "Unrated" ? "border-ink-border bg-ink-base text-bone-muted" :
                      "border-aqua/40 bg-aqua/10 text-aqua",
                    )}>
                      {c.type}
                    </span>
                    {c.ratingEnabled && (
                      <span className="ml-1 inline-flex items-center px-1.5 py-0.5 text-[9px] font-mono uppercase border border-lime/40 bg-lime/10 text-lime" title={c.ratingSettled ? "已结算" : "待结算"}>
                        {c.ratingSettled ? "✓rated" : "rated"}
                      </span>
                    )}
                    {c.anticheatEnabled === false && (
                      <span
                        className="ml-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[9px] font-mono uppercase border border-flame/40 bg-flame/10 text-flame"
                        title="管理员已关闭此比赛的防作弊检测"
                      >
                        <Shield className="w-2.5 h-2.5" /> no-ac
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={cn(
                      "inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider",
                      c.status === "ongoing" ? "text-lime" :
                      c.status === "upcoming" ? "text-aqua" : "text-bone-faint",
                    )}>
                      <span className={cn(
                        "w-1.5 h-1.5 rounded-full",
                        c.status === "ongoing" ? "bg-lime animate-pulse" :
                        c.status === "upcoming" ? "bg-aqua" : "bg-bone-faint",
                      )} />
                      {c.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-bone-muted hidden md:table-cell">
                    {c.problemIds.length}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      {c.ratingEnabled && c.status === "ended" && (
                        <button
                          onClick={() => handleSettle(c, c.ratingSettled === true)}
                          className={cn(
                            "p-1.5 transition-colors",
                            c.ratingSettled
                              ? "text-flame hover:text-flame hover:bg-flame/10"
                              : "text-lime hover:text-lime hover:bg-lime/10",
                          )}
                          aria-label={c.ratingSettled ? "强制重新结算" : "结算 Rating"}
                          title={c.ratingSettled ? "强制重新结算" : "结算 Rating"}
                        >
                          <Zap className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => openEdit(c)}
                        className="p-1.5 text-bone-muted hover:text-lime hover:bg-lime/10 transition-colors"
                        aria-label="编辑"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(c.id, c.title)}
                        className="p-1.5 text-bone-muted hover:text-magenta hover:bg-magenta/10 transition-colors"
                        aria-label="删除"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          {totalContestPages > 1 && (
            <div className="px-4 py-3 border-t border-ink-border">
              <Pagination
                page={safeContestPage}
                totalPages={totalContestPages}
                onPageChange={setPage}
                label={`共 ${total} 场比赛 · 第 ${safeContestPage} / ${totalContestPages} 页`}
              />
            </div>
          )}
        </Card>
      )}

      {/* 编辑/创建表单 */}
      <AnimatePresence>
        {showForm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-ink-base/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={closeForm}
          >
            <motion.div
              initial={{ scale: 0.95, y: 10 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-ink-elevated border border-ink-border w-full max-w-3xl max-h-[90vh] overflow-y-auto"
            >
              <div className="sticky top-0 bg-ink-elevated border-b border-ink-border px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-ultra-wide text-bone-muted">
                    {editing ? "EDIT CONTEST" : "NEW CONTEST"}
                  </div>
                  <h3 className="font-display font-bold text-lg sm:text-xl text-bone mt-1">
                    {editing ? "编辑比赛" : "新建比赛"}
                  </h3>
                </div>
                <button onClick={closeForm} className="text-bone-faint hover:text-bone transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 sm:p-6 space-y-5">
                {error && <ErrorBox message={error} />}

                {/* 基本信息 */}
                <div className="space-y-4">
                  <Field label="比赛名称 *">
                    <input
                      type="text"
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                      placeholder="例如：CodeArena Round #1"
                      className="input-field"
                    />
                  </Field>

                  <Field label="比赛描述 (支持 Markdown)">
                    <textarea
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      placeholder="比赛简介、规则、奖品等..."
                      rows={4}
                      className="input-field resize-y font-mono text-sm"
                    />
                  </Field>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="开始时间 *">
                      <input
                        type="datetime-local"
                        value={toDatetimeLocal(form.startTime)}
                        onChange={(e) => setForm({ ...form, startTime: fromDatetimeLocal(e.target.value) })}
                        className="input-field"
                      />
                    </Field>
                    <Field label="结束时间 *">
                      <input
                        type="datetime-local"
                        value={toDatetimeLocal(form.endTime)}
                        onChange={(e) => setForm({ ...form, endTime: fromDatetimeLocal(e.target.value) })}
                        className="input-field"
                      />
                    </Field>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Field label="比赛类型">
                      <div className="flex gap-1">
                        {(["Rated", "Unrated", "Practice"] as ContestType[]).map((t) => (
                          <button
                            key={t}
                            onClick={() => setForm({ ...form, type: t })}
                            className={cn(
                              "flex-1 px-2 py-1.5 font-mono text-xs border transition-colors",
                              form.type === t
                                ? "border-lime/40 bg-lime/10 text-lime"
                                : "border-ink-border text-bone-muted hover:text-bone hover:border-ink-border/80",
                            )}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </Field>
                    <Field label="强调色">
                      <div className="flex gap-1">
                        {(["lime", "magenta", "flame", "aqua"] as const).map((c) => (
                          <button
                            key={c}
                            onClick={() => setForm({ ...form, accentColor: c })}
                            className={cn(
                              "flex-1 h-8 border transition-all",
                              form.accentColor === c ? "border-bone" : "border-ink-border hover:border-bone-faint",
                            )}
                            style={{ background: `var(--color-${c}, ${c})` }}
                            aria-label={c}
                          />
                        ))}
                      </div>
                    </Field>
                    <Field label="组织者">
                      <input
                        type="text"
                        value={form.organizer}
                        onChange={(e) => setForm({ ...form, organizer: e.target.value })}
                        placeholder="组织者名称"
                        className="input-field"
                      />
                    </Field>
                  </div>
                </div>

                {/* 题目列表（仿洛谷：A, B, C...） */}
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-wider text-bone-muted mb-2">
                    比赛题目（按顺序显示为 A、B、C...）
                  </label>
                  <div className="flex gap-2 mb-2">
                    <input
                      type="text"
                      value={pidInput}
                      onChange={(e) => setPidInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddPid();
                        }
                      }}
                      placeholder="输入题目 ID，回车添加（支持 1, 2, 3 批量）"
                      className="input-field flex-1"
                    />
                    <button
                      onClick={handleAddPid}
                      className="btn-primary !py-2 !px-4 !text-xs flex items-center gap-2"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      添加
                    </button>
                  </div>
                  {form.problemIds.length === 0 ? (
                    <p className="font-mono text-xs text-bone-faint py-3 text-center border border-dashed border-ink-border">
                      // 暂未添加题目
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {form.problemIds.map((pid, i) => (
                        <div
                          key={pid}
                          className="flex items-center gap-3 px-3 py-2 bg-ink-base border border-ink-border hover:border-lime/30 group"
                        >
                          <span className="w-7 h-7 flex items-center justify-center bg-lime/15 border border-lime/40 text-lime font-mono text-xs font-bold">
                            {String.fromCharCode(65 + i)}
                          </span>
                          <Link
                            to={`/problems/${pid}`}
                            target="_blank"
                            className="text-sm text-bone hover:text-lime transition-colors flex-1"
                          >
                            题目 #{pid}
                          </Link>
                          <button
                            onClick={() => handleRemovePid(pid)}
                            className="text-bone-faint hover:text-magenta transition-colors"
                            aria-label="移除"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 团队归属（团队私有比赛） */}
                <div className="border border-ink-border bg-ink-base/40 p-4 space-y-3">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-bone-muted">
                      TEAM
                    </div>
                    <div className="text-sm text-bone mt-0.5">团队归属</div>
                    <div className="font-mono text-[10px] text-bone-faint mt-0.5">
                      将比赛归属到团队，可设为仅团队成员可见的团队私有比赛。
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <Field label="所属团队">
                      <select
                        value={form.teamId ?? ""}
                        onChange={(e) => setForm({ ...form, teamId: e.target.value ? Number(e.target.value) : null })}
                        className="input-field !py-1.5 !text-sm"
                      >
                        <option value="">无（全局公开比赛）</option>
                        {teamOptions.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}（#{t.id}）
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="团队可见性">
                      <select
                        value={form.teamVisibility}
                        onChange={(e) => setForm({ ...form, teamVisibility: e.target.value as "public" | "team_only" })}
                        disabled={form.teamId == null}
                        className="input-field !py-1.5 !text-sm disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <option value="public">公开（全网可见）</option>
                        <option value="team_only">仅团队成员可见</option>
                      </select>
                    </Field>
                  </div>
                </div>

                {/* 防作弊开关（管理员配置） */}
                <div className="border border-ink-border bg-ink-base/40 p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-mono text-[10px] uppercase tracking-wider text-bone-muted">
                        ANTICHEAT
                      </div>
                      <div className="text-sm text-bone mt-0.5">防作弊检测</div>
                      <div className="font-mono text-[10px] text-bone-faint mt-0.5">
                        开启后监控窗口失焦、IP/设备指纹、代码相似度、异常行为与 AI 检测。练习赛或友好赛可关闭。
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, anticheatEnabled: !form.anticheatEnabled })}
                      className={cn(
                        "relative w-12 h-6 rounded-full border transition-colors",
                        form.anticheatEnabled
                          ? "bg-lime/30 border-lime/50"
                          : "bg-ink-base border-ink-border",
                      )}
                      aria-label={form.anticheatEnabled ? "关闭防作弊" : "启用防作弊"}
                    >
                      <span
                        className={cn(
                          "absolute top-0.5 w-5 h-5 rounded-full transition-all",
                          form.anticheatEnabled
                            ? "left-6 bg-lime"
                            : "left-0.5 bg-bone-faint",
                        )}
                      />
                    </button>
                  </div>
                  {!form.anticheatEnabled && (
                    <div className="mt-3 pt-3 border-t border-ink-border font-mono text-[10px] text-flame/80 flex items-center gap-1.5">
                      <AlertTriangle className="w-3 h-3" />
                      防作弊已关闭：不会记录失焦事件，判题时跳过代码相似度/IP 异常等检测
                    </div>
                  )}
                </div>

                {/* Rating 结算策略（管理员配置） */}
                <div className="border border-ink-border bg-ink-base/40 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-mono text-[10px] uppercase tracking-wider text-bone-muted">
                        RATING POLICY
                      </div>
                      <div className="text-sm text-bone mt-0.5">Rating 结算策略</div>
                      <div className="font-mono text-[10px] text-bone-faint mt-0.5">
                        比赛结束后自动结算 Rating（Elo 多人扩展）。关闭则为练习赛，不结算。
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, ratingEnabled: !form.ratingEnabled })}
                      className={cn(
                        "relative w-12 h-6 rounded-full border transition-colors",
                        form.ratingEnabled
                          ? "bg-lime/30 border-lime/50"
                          : "bg-ink-base border-ink-border",
                      )}
                      aria-label={form.ratingEnabled ? "关闭结算" : "启用结算"}
                    >
                      <span
                        className={cn(
                          "absolute top-0.5 w-5 h-5 rounded-full transition-all",
                          form.ratingEnabled
                            ? "left-6 bg-lime"
                            : "left-0.5 bg-bone-faint",
                        )}
                      />
                  </button>
                  </div>

                  {form.ratingEnabled && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-ink-border">
                      <Field label="K 因子（变化幅度）">
                        <input
                          type="number"
                          min={1}
                          max={256}
                          value={form.ratingKFactor}
                          onChange={(e) => setForm({ ...form, ratingKFactor: Number(e.target.value) })}
                          className="input-field !py-1.5 !text-sm"
                        />
                      </Field>
                      <Field label="单次最大奖励">
                        <input
                          type="number"
                          min={1}
                          max={1000}
                          value={form.ratingMaxGain}
                          onChange={(e) => setForm({ ...form, ratingMaxGain: Number(e.target.value) })}
                          className="input-field !py-1.5 !text-sm"
                        />
                      </Field>
                      <Field label="单次最大扣减">
                        <input
                          type="number"
                          min={0}
                          max={1000}
                          value={form.ratingMaxLoss}
                          onChange={(e) => setForm({ ...form, ratingMaxLoss: Number(e.target.value) })}
                          className="input-field !py-1.5 !text-sm"
                        />
                      </Field>
                      <Field label="允许扣减 Rating">
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => setForm({ ...form, ratingAllowLoss: true })}
                            className={cn(
                              "flex-1 px-2 py-1.5 font-mono text-xs border transition-colors",
                              form.ratingAllowLoss
                                ? "border-flame/40 bg-flame/10 text-flame"
                                : "border-ink-border text-bone-muted hover:text-bone",
                            )}
                          >
                            竞技
                          </button>
                          <button
                            type="button"
                            onClick={() => setForm({ ...form, ratingAllowLoss: false })}
                            className={cn(
                              "flex-1 px-2 py-1.5 font-mono text-xs border transition-colors",
                              !form.ratingAllowLoss
                                ? "border-aqua/40 bg-aqua/10 text-aqua"
                                : "border-ink-border text-bone-muted hover:text-bone",
                            )}
                          >
                            友好
                          </button>
                        </div>
                      </Field>
                      <Field label="最小奖励（友好模式保底）">
                        <input
                          type="number"
                          min={0}
                          max={500}
                          value={form.ratingMinGain}
                          disabled={form.ratingAllowLoss}
                          className="input-field !py-1.5 !text-sm disabled:opacity-40"
                        />
                      </Field>
                      {editing?.ratingSettled && (
                        <div className="col-span-2 sm:col-span-3 mt-1 p-2 border border-flame/30 bg-flame/5 text-xs text-flame font-mono">
                          ⚠ 此比赛已结算 Rating（{editing.ratingSettledAt ? new Date(editing.ratingSettledAt).toLocaleString() : ""}）。修改策略后需手动重新结算才会生效。
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* 底部按钮 */}
              <div className="sticky bottom-0 bg-ink-elevated border-t border-ink-border px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-end gap-3">
                <button
                  onClick={closeForm}
                  className="btn-ghost !py-2 !px-4 !text-xs"
                >
                  取消
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="btn-primary !py-2 !px-4 !text-xs flex items-center gap-2 disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  {editing ? "保存修改" : "创建比赛"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ============ 通用组件 ============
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

// ============ 标签管理 ============
function TagsPanel() {
  const modal = useModal();
  const [tags, setTags] = useState<{ id: number; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.adminGetTags();
      setTags(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      await api.adminCreateTag(newName.trim());
      setNewName("");
      load();
    } catch (e) {
      await modal.alert({ message: `创建失败：${(e as Error).message}`, variant: "danger" });
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: number, name: string) => {
    const ok = await modal.confirm({
      title: "删除标签",
      message: `确认删除标签「${name}」？`,
      confirmText: "删除",
      variant: "danger",
    });
    if (!ok) return;
    try {
      await api.adminDeleteTag(id);
      setTags((list) => list.filter((t) => t.id !== id));
    } catch (e) {
      await modal.alert({ message: `删除失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  if (loading) return <Loading />;
  if (error) return <ErrorBox message={error} />;

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleCreate()}
            placeholder="新标签名"
            className="input-field flex-1"
          />
          <button
            onClick={handleCreate}
            disabled={creating || !newName.trim()}
            className="btn-primary !py-2 !px-4 !text-xs flex items-center gap-2 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            添加
          </button>
        </div>
      </Card>

      {tags.length === 0 ? (
        <Card className="p-8 text-center">
          <Tag className="w-6 h-6 text-bone-faint mx-auto mb-2" />
          <p className="font-mono text-sm text-bone-muted">暂无标签</p>
        </Card>
      ) : (
        <div className="flex flex-wrap gap-2">
          {tags.map((t) => (
            <div
              key={t.id}
              className="flex items-center gap-2 px-3 py-1.5 bg-ink-elevated border border-ink-border hover:border-magenta/40 group"
            >
              <span className="font-mono text-xs text-bone">{t.name}</span>
              <button
                onClick={() => handleDelete(t.id, t.name)}
                className="text-bone-faint hover:text-magenta transition-colors"
                aria-label="删除"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ============ 站点配置 ============
function ConfigPanel() {
  const [config, setConfig] = useState<SiteConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  // 判题容器重建相关状态
  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildResult, setRebuildResult] = useState<string | null>(null);
  const [cpuInput, setCpuInput] = useState("1.0");

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.adminGetConfig();
      setConfig(data);
      // 同步 CPU 输入框
      const raw = data.judge_cpu_cores;
      if (raw) {
        const parsed = parseFloat(raw);
        setCpuInput(Number.isFinite(parsed) ? String(parsed) : "1.0");
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    setError(null);
    try {
      await api.adminUpdateConfig(config);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  // 保存 CPU 核心数并触发重建（一步完成：保存配置 + 销毁旧容器 + 按新配置重建）
  const handleApplyCpu = async () => {
    if (!config) return;
    const parsed = parseFloat(cpuInput);
    if (!Number.isFinite(parsed) || parsed < 0.05 || parsed > 16) {
      setError("CPU 核心数无效，请输入 0.05 ~ 16 之间的数字（支持小数）");
      return;
    }
    setRebuilding(true);
    setError(null);
    setRebuildResult(null);
    try {
      // 1. 先保存到 site_config
      const newConfig = { ...config, judge_cpu_cores: String(parsed) };
      setConfig(newConfig);
      await api.adminUpdateConfig({ judge_cpu_cores: String(parsed) });
      // 2. 触发重建
      const r = await api.adminRebuildWarmPool();
      setRebuildResult(r.message);
      setTimeout(() => setRebuildResult(null), 5000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRebuilding(false);
    }
  };

  if (loading) return <Loading />;
  if (error) return <ErrorBox message={error} />;
  if (!config) return null;

  const fields: { key: keyof SiteConfig; label: string; type?: "text" | "boolean" | "number" }[] = [
    { key: "site_name", label: "站点名称" },
    { key: "site_tagline", label: "站点标语" },
    { key: "default_time_limit", label: "默认时间限制 (ms)", type: "number" },
    { key: "default_memory_limit", label: "默认内存限制 (MB)", type: "number" },
    { key: "enable_registration", label: "开放注册", type: "boolean" },
    { key: "allow_user_create_team", label: "允许普通用户创建团队", type: "boolean" },
    { key: "maintenance_mode", label: "维护模式", type: "boolean" },
  ];

  // ===== 允许的提交语言 =====
  const ALL_LANGS = ["C++", "Python", "Java", "JavaScript"] as const;
  const allowedLangsRaw = (config.allowed_languages ?? "C++,Python,Java,JavaScript").split(",").map((s) => s.trim());
  const toggleLang = (lang: string) => {
    const set = new Set(allowedLangsRaw.filter(Boolean));
    if (set.has(lang)) set.delete(lang);
    else set.add(lang);
    // 保持 ALL_LANGS 顺序
    const ordered = ALL_LANGS.filter((l) => set.has(l));
    setConfig({ ...config, allowed_languages: ordered.length > 0 ? ordered.join(",") : "C++,Python,Java,JavaScript" });
  };

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="space-y-4">
          {fields.map((f) => (
            <div key={f.key} className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3 sm:items-center">
              <label className="font-mono text-xs text-bone-muted">{f.label}</label>
              <div className="sm:col-span-2">
                {f.type === "boolean" ? (
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => setConfig({ ...config, [f.key]: config[f.key] === "true" ? "false" : "true" })}
                      className={cn(
                        "px-3 py-1 font-mono text-xs border transition-colors",
                        config[f.key] === "true"
                          ? "border-lime/40 bg-lime/10 text-lime"
                          : "border-ink-border bg-ink-base text-bone-muted",
                      )}
                    >
                      {config[f.key] === "true" ? "ON" : "OFF"}
                    </button>
                    <span className="font-mono text-[10px] text-bone-faint">
                      当前：{config[f.key] === "true" ? "已启用" : "已禁用"}
                    </span>
                  </div>
                ) : (
                  <input
                    type={f.type === "number" ? "number" : "text"}
                    value={config[f.key] ?? ""}
                    onChange={(e) => setConfig({ ...config, [f.key]: e.target.value })}
                    className="input-field"
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* 允许的提交语言（仅影响正式提交，不影响自由编辑区 Playground） */}
      <Card className="p-5">
        <div className="flex items-center justify-between mb-3 pb-3 border-b border-ink-border">
          <div>
            <h3 className="font-display font-bold text-sm text-bone">允许的提交语言</h3>
            <p className="font-mono text-[10px] text-bone-faint mt-0.5">
              控制题目正式提交可选语言（自由编辑区 Playground 不受限制）
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {ALL_LANGS.map((lang) => {
            const enabled = allowedLangsRaw.includes(lang);
            return (
              <button
                key={lang}
                onClick={() => toggleLang(lang)}
                className={cn(
                  "px-3 py-2 font-mono text-xs border transition-all flex items-center justify-center gap-1.5",
                  enabled
                    ? "border-lime/40 bg-lime/10 text-lime"
                    : "border-ink-border bg-ink-base text-bone-faint hover:border-lime/30 hover:text-bone-muted",
                )}
              >
                <span className={cn("w-1.5 h-1.5 rounded-full", enabled ? "bg-lime" : "bg-bone-faint/40")} />
                {lang}
              </button>
            );
          })}
        </div>
        <p className="font-mono text-[10px] text-bone-faint mt-3">
          当前允许：{allowedLangsRaw.filter(Boolean).join(" / ") || "（无，将默认全部允许）"}
        </p>
      </Card>

      {/* 判题容器 CPU 核心数（支持小数） */}
      <Card className="p-5">
        <div className="flex items-center justify-between mb-3 pb-3 border-b border-ink-border">
          <div>
            <h3 className="font-display font-bold text-sm text-bone">判题容器 CPU 核心数</h3>
            <p className="font-mono text-[10px] text-bone-faint mt-0.5">
              支持小数（如 0.5 = 半核，2 = 双核）· 修改后点击「应用并重建」按钮生效
            </p>
          </div>
          <span className="font-mono text-[10px] text-bone-faint">范围 0.05 ~ 16</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="font-mono text-[10px] text-bone-muted mb-1 block">核心数（支持小数）</label>
            <input
              type="number"
              min={0.05}
              max={16}
              step={0.05}
              value={cpuInput}
              onChange={(e) => setCpuInput(e.target.value)}
              className="input-field font-mono"
              placeholder="1.0"
            />
          </div>
          <div className="sm:col-span-2 flex items-end gap-2 flex-wrap">
            <button
              onClick={handleApplyCpu}
              disabled={rebuilding}
              className="btn-primary !py-2 !px-4 !text-xs flex items-center gap-2 disabled:opacity-50"
            >
              {rebuilding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              {rebuilding ? "正在重建..." : "应用并重建容器"}
            </button>
            {rebuildResult && (
              <span className="font-mono text-xs text-lime flex items-center gap-1">
                <Check className="w-3 h-3" /> {rebuildResult}
              </span>
            )}
          </div>
        </div>

        {/* 快捷预设按钮 */}
        <div className="flex items-center gap-2 mt-3 pt-3 border-t border-ink-border">
          <span className="font-mono text-[10px] text-bone-faint">快捷预设：</span>
          {[
            { label: "0.5 核（最低占用）", value: "0.5" },
            { label: "1.0 核（默认）", value: "1.0" },
            { label: "2.0 核（快速判题）", value: "2.0" },
          ].map((p) => (
            <button
              key={p.value}
              onClick={() => setCpuInput(p.value)}
              className={cn(
                "px-2 py-1 font-mono text-[10px] border transition-all",
                cpuInput === p.value
                  ? "border-lime/40 bg-lime/10 text-lime"
                  : "border-ink-border bg-ink-base text-bone-faint hover:border-lime/30 hover:text-bone-muted",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>

        <p className="font-mono text-[10px] text-bone-faint mt-3 leading-relaxed">
          说明：1 核 = 100% 单核 CPU，0.5 核 = 50% 单核 CPU。<br/>
          点击「应用并重建容器」会先等待正在执行的判题任务完成，然后销毁旧容器并按新配置重建（约 5-10 秒）。
        </p>
      </Card>

      {/* 内存采集模式（三选一） */}
      <Card className="p-5">
        <div className="flex items-center justify-between mb-3 pb-3 border-b border-ink-border">
          <div>
            <h3 className="font-display font-bold text-sm text-bone">判题内存采集模式</h3>
            <p className="font-mono text-[10px] text-bone-faint mt-0.5">
              权衡判题速度与内存精度 · 修改后点击下方「保存配置」即生效（无需重建容器）
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {[
            { value: "none", label: "不采集", badge: "最快", desc: "~30ms/5测试点，内存显示 0" },
            { value: "cgroup_delta", label: "cgroup 差值", badge: "快", desc: "~40ms，warm pool 复用后显示 0" },
            { value: "vmhwm", label: "VmHWM 轮询", badge: "准确", desc: "~50ms，进程级峰值" },
          ].map((m) => {
            const selected = (config.judge_memory_mode ?? "none") === m.value;
            return (
              <button
                key={m.value}
                onClick={() => setConfig({ ...config, judge_memory_mode: m.value })}
                className={cn(
                  "px-3 py-2 border transition-all text-left",
                  selected
                    ? "border-lime/40 bg-lime/10 text-bone"
                    : "border-ink-border bg-ink-base text-bone-muted hover:border-lime/30",
                )}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-mono text-xs font-bold">{m.label}</span>
                  <span className={cn(
                    "font-mono text-[9px] px-1.5 py-0.5 rounded",
                    selected ? "bg-lime/20 text-lime" : "bg-ink-base text-bone-faint",
                  )}>{m.badge}</span>
                </div>
                <p className="font-mono text-[10px] text-bone-faint leading-relaxed">{m.desc}</p>
              </button>
            );
          })}
        </div>

        <p className="font-mono text-[10px] text-bone-faint mt-3 leading-relaxed">
          说明：<br/>
          · <span className="text-bone-muted">不采集</span>：直接 docker exec 运行程序，不套 shell wrapper，速度最快。内存列显示 0。<br/>
          · <span className="text-bone-muted">cgroup 差值</span>：读取 cgroup memory.peak 前后差值。容器复用后峰值累积到上限，差值归零。<br/>
          · <span className="text-bone-muted">VmHWM 轮询</span>：shell wrapper 后台运行程序，每 10ms 轮询 /proc/pid/status 的 VmHWM。内存准确但有 ~10% CPU 开销。
        </p>
      </Card>

      {/* 判题引擎（全局，三选一） */}
      <Card className="p-5">
        <div className="flex items-center justify-between mb-3 pb-3 border-b border-ink-border">
          <div>
            <h3 className="font-display font-bold text-sm text-bone">判题引擎</h3>
            <p className="font-mono text-[10px] text-bone-faint mt-0.5">
              全局判题方式 · 修改后点击下方「保存配置」即生效（30 秒内自动刷新缓存）
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {[
            { value: "docker", label: "Docker 容器", badge: "默认", desc: "容器隔离最强，需 Docker" },
            { value: "local_sandbox", label: "本地沙箱", badge: "快速", desc: "进程降权 + VmRSS 监控" },
            { value: "wasm", label: "WASM 运行时", badge: "最安全", desc: "仅 C++，需 wasmtime + clang" },
          ].map((e) => {
            const selected = (config.judge_engine ?? "docker") === e.value;
            return (
              <button
                key={e.value}
                onClick={() => setConfig({ ...config, judge_engine: e.value })}
                className={cn(
                  "px-3 py-2 border transition-all text-left",
                  selected
                    ? "border-lime/40 bg-lime/10 text-bone"
                    : "border-ink-border bg-ink-base text-bone-muted hover:border-lime/30",
                )}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-mono text-xs font-bold">{e.label}</span>
                  <span className={cn(
                    "font-mono text-[9px] px-1.5 py-0.5 rounded",
                    selected ? "bg-lime/20 text-lime" : "bg-ink-base text-bone-faint",
                  )}>{e.badge}</span>
                </div>
                <p className="font-mono text-[10px] text-bone-faint leading-relaxed">{e.desc}</p>
              </button>
            );
          })}
        </div>

        <p className="font-mono text-[10px] text-bone-faint mt-3 leading-relaxed">
          说明：<br/>
          · <span className="text-bone-muted">Docker 容器</span>：使用 Docker 容器隔离判题，安全性最高，需要安装 Docker。<br/>
          · <span className="text-bone-muted">本地沙箱</span>：使用服务器原生编译器/解释器，通过降权（nobody）+ 超时 SIGKILL + VmRSS 内存监控实现隔离，无需 Docker，启动更快。<br/>
          · <span className="text-bone-muted">WASM 运行时</span>：C++ 编译为 WebAssembly 后运行，WASM 默认禁用系统调用，安全性最高。仅支持 C++，需安装 wasmtime、clang++ 和 wasi-sysroot。
        </p>
      </Card>

      <div className="flex items-center justify-end gap-3">
        {error && <span className="font-mono text-xs text-magenta">{error}</span>}
        {saved && (
          <span className="font-mono text-xs text-lime flex items-center gap-1">
            <Check className="w-3 h-3" /> 已保存
          </span>
        )}
        <button
          onClick={handleSave}
          disabled={saving}
          className="btn-primary !py-2 !px-4 !text-xs flex items-center gap-2 disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          保存配置
        </button>
      </div>
    </div>
  );
}

// ============ 用户管理 ============
type AdminUser = {
  id: string;
  username: string;
  avatar: string;
  email: string;
  bio: string;
  role: string;
  rating: number;
  maxRating: number;
  title: string;
  joinedAt: number;
  storageQuota: number;
  usedBytes: number;
  solvedCount: number;
  submissionCount: number;
  acRate: number;
};

function UsersPanel() {
  const modal = useModal();
  const { currentUser } = useAppStore();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [quotaModal, setQuotaModal] = useState<{ userId: string; username: string; currentQuota: number; usedBytes: number } | null>(null);
  const [resetPwdModal, setResetPwdModal] = useState<{ username: string } | null>(null);
  const [roleModal, setRoleModal] = useState<AdminUser | null>(null);
  const [profileModal, setProfileModal] = useState<AdminUser | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [notifyModal, setNotifyModal] = useState<AdminUser | null>(null);
  const PAGE_SIZE = 20;

  const load = async (p: number, search?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminGetUsersPaged({ page: p, pageSize: PAGE_SIZE, search: search || undefined });
      setUsers(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(page, searchQuery);
  }, [page, searchQuery]);

  // debounce 搜索输入：300ms 后触发查询
  useEffect(() => {
    const t = setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  // 打开角色调整弹窗（用自定义 Dropdown 选择，不再使用浏览器 prompt）
  const handleToggleRole = (user: AdminUser) => {
    setRoleModal(user);
  };

  const handleSaveRole = async (user: AdminUser, newRole: "user" | "admin" | "banned" | "problem_setter") => {
    if (newRole === user.role) {
      setRoleModal(null);
      return;
    }
    const ok = await modal.confirm({
      title: "确认调整角色",
      message: `确认将用户 ${user.username} 的角色从 ${user.role} 改为 ${newRole}？`,
      confirmText: "确认",
      variant: newRole === "banned" ? "danger" : newRole === "admin" ? "warning" : "info",
    });
    if (!ok) return;
    try {
      await api.adminUpdateUserRole(user.id, newRole);
      setUsers((list) => list.map((u) => (u.id === user.id ? { ...u, role: newRole } : u)));
      setRoleModal(null);
    } catch (e) {
      await modal.alert({ message: `操作失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  // 保存用户资料：avatar / title / bio / email / rating / maxRating
  const handleSaveProfile = async (
    user: AdminUser,
    payload: {
      avatar?: string;
      title?: string;
      bio?: string;
      email?: string;
      rating?: number;
      maxRating?: number;
    },
  ) => {
    try {
      await api.adminUpdateUserProfile(user.id, payload);
      setUsers((list) => list.map((u) => (u.id === user.id ? { ...u, ...payload } : u)));
      setProfileModal(null);
    } catch (e) {
      await modal.alert({ message: `保存失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  const handleSaveQuota = async (userId: string, newQuotaMB: number) => {
    try {
      const res = await api.adminUpdateUserQuota(userId, Math.floor(newQuotaMB * 1024 * 1024));
      setUsers((list) => list.map((u) => (u.id === userId ? {
        ...u,
        storageQuota: res.storageQuota,
        usedBytes: res.usedBytes,
      } : u)));
      setQuotaModal(null);
    } catch (e) {
      await modal.alert({ message: `调整配额失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  const handleResetPassword = async (username: string, newPassword: string) => {
    const res = await api.adminResetPassword(username, newPassword);
    if (!res.ok) throw new Error(res.error || "重置失败");
    setResetPwdModal(null);
    await modal.alert({ message: `已重置用户 ${username} 的密码`, variant: "success" });
  };

  // 创建用户
  const handleCreateUser = async (params: {
    username: string;
    email?: string;
    password: string;
    role: "user" | "admin" | "banned" | "problem_setter";
  }) => {
    try {
      await api.adminCreateUser(params);
      setCreateModalOpen(false);
      await load(page, searchQuery);
    } catch (e) {
      await modal.alert({ message: `创建失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  // 删除用户
  const handleDeleteUser = async (user: AdminUser) => {
    const ok = await modal.confirm({
      title: "确认删除用户",
      message: `确定删除用户 ${user.username} 吗？此操作不可逆。`,
      confirmText: "删除",
      variant: "danger",
    });
    if (!ok) return;
    try {
      await api.adminDeleteUser(user.id);
      setUsers((list) => list.filter((u) => u.id !== user.id));
      setTotal((t) => Math.max(0, t - 1));
    } catch (e) {
      await modal.alert({ message: `删除失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  // 给用户单独发送通知
  const handleSendNotification = async (
    userId: string,
    params: { title: string; content: string; severity: "info" | "warning" | "important" },
  ) => {
    try {
      await api.adminSendUserNotification(userId, params);
      setNotifyModal(null);
      await modal.alert({ message: "通知已发送", variant: "success" });
    } catch (e) {
      await modal.alert({ message: `发送失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  const totalUserPages = totalPages;
  const safeUserPage = Math.min(page, totalUserPages);
  const pagedUsers = users;

  if (loading) return <Loading />;
  if (error) return <ErrorBox message={error} />;

  return (
    <>
      {/* 搜索框 */}
      <div className="mb-4 flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="relative flex-1 sm:max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-bone-faint pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="搜索用户名或邮箱..."
            className="input-field !pl-9 !py-2 !text-sm w-full"
          />
          {searchInput && (
            <button
              onClick={() => setSearchInput("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-bone-faint hover:text-bone transition-colors"
              aria-label="清除"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <span className="font-mono text-[11px] text-bone-faint hidden sm:inline">
          {searchQuery ? `// ${total} 条结果` : `// ${total} USERS`}
        </span>
        <button
          onClick={() => setCreateModalOpen(true)}
          className="btn-primary !py-2 !px-3 !text-xs flex items-center gap-1.5 whitespace-nowrap ml-auto"
          title="创建新用户"
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>创建用户</span>
        </button>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left min-w-[860px]">
          <thead className="bg-ink-base/50 border-b border-ink-border">
            <tr>
              <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint">用户</th>
              <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint hidden md:table-cell">邮箱</th>
              <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint">Rating</th>
              <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint hidden md:table-cell">提交/AC率</th>
              <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint hidden lg:table-cell">存储</th>
              <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint">角色</th>
              <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-bone-faint text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            {pagedUsers.map((u) => {
              const usedMB = u.usedBytes / (1024 * 1024);
              const quotaMB = u.storageQuota / (1024 * 1024);
              const usagePct = u.storageQuota > 0 ? (u.usedBytes / u.storageQuota) * 100 : 0;
              return (
                <tr key={u.id} className="border-b border-ink-border/50 hover:bg-ink-base/30">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 bg-gradient-to-br from-lime/20 to-magenta/20 border border-lime/40 flex items-center justify-center">
                        <span className="text-[10px] font-mono font-bold text-lime">
                          {u.avatar || u.username.slice(0, 2).toUpperCase()}
                        </span>
                      </div>
                      <div>
                        <Link to={`/profile/${u.username}`} className="text-sm text-bone hover:text-lime transition-colors">
                          {u.username}
                        </Link>
                        {u.title && (
                          <div className="font-mono text-[10px] text-bone-faint">{u.title}</div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-bone-muted hidden md:table-cell">
                    {u.email || "—"}
                  </td>
                  <td className="px-4 py-3 font-mono text-sm text-lime">
                    {u.rating}
                    {u.maxRating > 0 && u.maxRating !== u.rating && (
                      <span className="text-[10px] text-bone-faint ml-1">(max {u.maxRating})</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-bone-muted hidden md:table-cell">
                    {u.submissionCount > 0 ? (
                      <div>
                        <div className="text-bone">{u.submissionCount} 次</div>
                        <div className="text-[10px] text-bone-faint">
                          AC {u.solvedCount} · {u.acRate}%
                        </div>
                      </div>
                    ) : (
                      <span className="text-bone-faint">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 hidden lg:table-cell">
                    <div className="font-mono text-[10px] text-bone-muted mb-1">
                      {usedMB.toFixed(2)} / {quotaMB.toFixed(2)} MB
                    </div>
                    <div className="h-1 w-24 bg-ink-base border border-ink-border overflow-hidden">
                      <div
                        className={cn(
                          "h-full transition-all",
                          usagePct > 90 ? "bg-flame" : usagePct > 70 ? "bg-yellow-400" : "bg-lime",
                        )}
                        style={{ width: `${Math.min(100, usagePct)}%` }}
                      />
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        "inline-flex items-center px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider border",
                        u.role === "admin"
                          ? "border-magenta/40 bg-magenta/10 text-magenta"
                          : u.role === "banned"
                          ? "border-flame/40 bg-flame/10 text-flame"
                          : u.role === "problem_setter"
                          ? "border-aqua/40 bg-aqua/10 text-aqua"
                          : "border-ink-border bg-ink-base text-bone-muted",
                      )}
                    >
                      {u.role}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <Link
                      to={`/submissions?username=${encodeURIComponent(u.username)}`}
                      className="font-mono text-[10px] uppercase tracking-wider text-bone-muted hover:text-lime transition-colors mr-3 inline-block"
                      title="查看该用户的提交记录"
                    >
                      <span className="hidden sm:inline">查看提交</span>
                      <span className="sm:hidden">提交</span>
                    </Link>
                    <button
                      onClick={() => setProfileModal(u)}
                      className="font-mono text-[10px] uppercase tracking-wider text-bone-muted hover:text-aqua transition-colors mr-3 inline-block"
                      title="编辑用户资料"
                    >
                      <span className="hidden sm:inline">编辑资料</span>
                      <span className="sm:hidden">资料</span>
                    </button>
                    <button
                      onClick={() => setQuotaModal({
                        userId: u.id,
                        username: u.username,
                        currentQuota: u.storageQuota,
                        usedBytes: u.usedBytes,
                      })}
                      className="font-mono text-[10px] uppercase tracking-wider text-bone-muted hover:text-aqua transition-colors mr-3 inline-block"
                    >
                      <span className="hidden sm:inline">调整配额</span>
                      <span className="sm:hidden">配额</span>
                    </button>
                    <button
                      onClick={() => setResetPwdModal({ username: u.username })}
                      className="font-mono text-[10px] uppercase tracking-wider text-bone-muted hover:text-magenta transition-colors mr-3 inline-block"
                    >
                      <span className="hidden sm:inline">重置密码</span>
                      <span className="sm:hidden">密码</span>
                    </button>
                    <button
                      onClick={() => handleToggleRole(u)}
                      disabled={u.username === "Archer" || u.id === currentUser?.id}
                      title={u.username === "Archer" ? "Archer 不可被调整" : u.id === currentUser?.id ? "不能调整自己" : "调整用户角色"}
                      className="font-mono text-[10px] uppercase tracking-wider text-bone-muted hover:text-lime transition-colors disabled:opacity-30 disabled:cursor-not-allowed mr-3 inline-block"
                    >
                      <span className="hidden sm:inline">调整角色</span>
                      <span className="sm:hidden">角色</span>
                    </button>
                    <button
                      onClick={() => setNotifyModal(u)}
                      className="font-mono text-[10px] uppercase tracking-wider text-bone-muted hover:text-aqua transition-colors mr-3 inline-flex items-center gap-1"
                      title="给该用户发送通知"
                    >
                      <Mail className="w-3 h-3" />
                      <span className="hidden sm:inline">发通知</span>
                      <span className="sm:hidden">通知</span>
                    </button>
                    <button
                      onClick={() => handleDeleteUser(u)}
                      disabled={u.username === "Archer" || u.id === currentUser?.id}
                      title={u.username === "Archer" ? "Archer 不可被删除" : u.id === currentUser?.id ? "不能删除自己" : "删除该用户"}
                      className="font-mono text-[10px] uppercase tracking-wider text-flame/70 hover:text-flame transition-colors disabled:opacity-30 disabled:cursor-not-allowed inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span className="hidden sm:inline">删除</span>
                      <span className="sm:hidden">删</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
        {totalUserPages > 1 && (
          <div className="px-4 py-3 border-t border-ink-border">
            <Pagination
              page={safeUserPage}
              totalPages={totalUserPages}
              onPageChange={setPage}
              label={`共 ${total} 位用户 · 第 ${safeUserPage} / ${totalUserPages} 页`}
            />
          </div>
        )}
      </Card>

      {/* 配额调整弹窗 */}
      {quotaModal && (
        <QuotaModal
          userId={quotaModal.userId}
          username={quotaModal.username}
          currentQuota={quotaModal.currentQuota}
          usedBytes={quotaModal.usedBytes}
          onSave={handleSaveQuota}
          onClose={() => setQuotaModal(null)}
        />
      )}

      {/* 重置密码弹窗 */}
      {resetPwdModal && (
        <ResetPasswordModal
          username={resetPwdModal.username}
          onReset={handleResetPassword}
          onClose={() => setResetPwdModal(null)}
        />
      )}

      {/* 角色调整弹窗（自定义 Dropdown） */}
      {roleModal && (
        <RoleEditModal
          user={roleModal}
          isArcher={currentUser?.username === "Archer"}
          currentUserId={currentUser?.id ?? ""}
          onSave={handleSaveRole}
          onClose={() => setRoleModal(null)}
        />
      )}

      {/* 资料编辑弹窗 */}
      {profileModal && (
        <ProfileEditModal
          user={profileModal}
          onSave={handleSaveProfile}
          onClose={() => setProfileModal(null)}
        />
      )}

      {/* 创建用户弹窗 */}
      {createModalOpen && (
        <CreateUserModal
          onCreate={handleCreateUser}
          onClose={() => setCreateModalOpen(false)}
        />
      )}

      {/* 发送通知弹窗 */}
      {notifyModal && (
        <SendUserNotificationModal
          user={notifyModal}
          onSend={handleSendNotification}
          onClose={() => setNotifyModal(null)}
        />
      )}
    </>
  );
}

// ============ 重置密码弹窗 ============
function ResetPasswordModal({
  username,
  onReset,
  onClose,
}: {
  username: string;
  onReset: (username: string, newPassword: string) => Promise<void>;
  onClose: () => void;
}) {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async () => {
    setError("");
    if (!newPassword) {
      setError("请输入新密码");
      return;
    }
    if (newPassword.length < 6) {
      setError("新密码至少 6 位");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("两次输入的密码不一致");
      return;
    }
    setSubmitting(true);
    try {
      await onReset(username, newPassword);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-ink-panel border border-ink-border w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display font-bold text-lg text-bone">
            重置密码：<span className="text-magenta">{username}</span>
          </h3>
          <button onClick={onClose} className="text-bone-faint hover:text-bone">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="space-y-3">
          <input
            type="password"
            placeholder="新密码（至少 6 位）"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full bg-ink border border-ink-border px-3 py-2 text-bone focus:border-magenta/40 outline-none"
          />
          <input
            type="password"
            placeholder="确认新密码"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full bg-ink border border-ink-border px-3 py-2 text-bone focus:border-magenta/40 outline-none"
          />
          {error && <p className="text-magenta text-xs">{error}</p>}
          <div className="flex gap-2 pt-2">
            <button
              onClick={handleSubmit}
              disabled={submitting}
              className="flex-1 px-4 py-2 bg-magenta/20 border border-magenta/40 text-magenta hover:bg-magenta/30 transition-colors font-mono text-xs uppercase tracking-wider disabled:opacity-50"
            >
              {submitting ? "提交中..." : "确认重置"}
            </button>
            <button
              onClick={onClose}
              className="px-4 py-2 border border-ink-border text-bone-muted hover:text-bone font-mono text-xs uppercase"
            >
              取消
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============ 配额调整弹窗 ============
function QuotaModal({
  userId,
  username,
  currentQuota,
  usedBytes,
  onSave,
  onClose,
}: {
  userId: string;
  username: string;
  currentQuota: number;
  usedBytes: number;
  onSave: (userId: string, newQuotaMB: number) => Promise<void>;
  onClose: () => void;
}) {
  const [quotaMB, setQuotaMB] = useState(Math.round(currentQuota / (1024 * 1024)));
  const [saving, setSaving] = useState(false);
  const modal = useModal();
  const usedMB = usedBytes / (1024 * 1024);
  const usagePct = currentQuota > 0 ? (usedBytes / currentQuota) * 100 : 0;

  // 预设选项
  const PRESETS = [5, 10, 20, 50, 100, 200, 500];

  const handleSave = async () => {
    if (quotaMB < 1 || quotaMB > 1024) {
      await modal.alert({ message: "配额范围：1MB ~ 1024MB", variant: "warning" });
      return;
    }
    if (quotaMB * 1024 * 1024 < usedBytes) {
      const ok = await modal.confirm({
        title: "配额小于已用空间",
        message: `新配额 (${quotaMB}MB) 小于已用空间 (${usedMB.toFixed(2)}MB)，用户将无法上传新文件。继续？`,
        confirmText: "继续",
        variant: "warning",
      });
      if (!ok) {
        return;
      }
    }
    setSaving(true);
    await onSave(userId, quotaMB);
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="w-full max-w-md p-6 relative bg-ink-elevated border border-ink-border"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-display font-bold text-lg text-bone">存储配额</h3>
            <p className="font-mono text-xs text-bone-faint mt-0.5">用户：{username}</p>
          </div>
          <button onClick={onClose} className="text-bone-faint hover:text-bone text-xl">×</button>
        </div>

        {/* 当前使用情况 */}
        <div className="mb-4 p-3 bg-ink-base/50 border border-ink-border">
          <div className="flex items-center justify-between mb-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">当前使用</span>
            <span className="font-mono text-xs text-bone-muted">
              {usedMB.toFixed(2)} / {(currentQuota / (1024 * 1024)).toFixed(2)} MB
            </span>
          </div>
          <div className="h-1.5 bg-ink-base border border-ink-border overflow-hidden">
            <div
              className={cn(
                "h-full transition-all",
                usagePct > 90 ? "bg-flame" : usagePct > 70 ? "bg-yellow-400" : "bg-lime",
              )}
              style={{ width: `${Math.min(100, usagePct)}%` }}
            />
          </div>
          <div className="mt-1 font-mono text-[10px] text-bone-faint text-right">
            {usagePct.toFixed(1)}% 已使用
          </div>
        </div>

        {/* 新配额输入 */}
        <div className="mb-4">
          <label className="block font-mono text-[10px] uppercase tracking-wider text-bone-faint mb-2">
            新配额（MB）
          </label>
          <input
            type="number"
            min={1}
            max={1024}
            value={quotaMB}
            onChange={(e) => setQuotaMB(Number(e.target.value))}
            className="w-full bg-ink-base border border-ink-border px-3 py-2 font-mono text-sm text-bone focus:outline-none focus:border-lime/40"
          />
          <div className="flex gap-1 mt-2 flex-wrap">
            {PRESETS.map((mb) => (
              <button
                key={mb}
                onClick={() => setQuotaMB(mb)}
                className={cn(
                  "px-2 py-1 font-mono text-[10px] border transition-all",
                  quotaMB === mb
                    ? "border-lime/40 bg-lime/10 text-lime"
                    : "border-ink-border text-bone-muted hover:border-lime/30 hover:text-bone",
                )}
              >
                {mb}MB
              </button>
            ))}
          </div>
        </div>

        <div className="font-mono text-[10px] text-bone-faint mb-4">
          范围：1MB ~ 1024MB（1GB）
        </div>

        <div className="flex gap-2 justify-end">
          <button
            onClick={onClose}
            className="btn-ghost !py-2 !px-4 !text-xs"
          >
            取消
          </button>
          <button
            onClick={handleSave}
            disabled={saving || quotaMB === Math.round(currentQuota / (1024 * 1024))}
            className="btn-primary !py-2 !px-4 !text-xs disabled:opacity-50"
          >
            {saving ? "保存中..." : "保存"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============ 通用组件 ============
function Loading() {
  return (
    <div className="flex items-center justify-center py-12">
      <Loader2 className="w-5 h-5 text-lime animate-spin" />
    </div>
  );
}

// ============ 角色调整弹窗（自定义 Dropdown） ============
const ROLE_LABELS: Record<"user" | "admin" | "banned" | "problem_setter", string> = {
  user: "普通用户",
  problem_setter: "出题人",
  admin: "管理员",
  banned: "封禁",
};

function RoleEditModal({
  user,
  isArcher,
  currentUserId,
  onSave,
  onClose,
}: {
  user: AdminUser;
  isArcher: boolean;
  currentUserId: string;
  onSave: (user: AdminUser, newRole: "user" | "admin" | "banned" | "problem_setter") => Promise<void>;
  onClose: () => void;
}) {
  const [selectedRole, setSelectedRole] = useState<"user" | "admin" | "banned" | "problem_setter">(
    user.role as "user" | "admin" | "banned" | "problem_setter",
  );
  const [saving, setSaving] = useState(false);

  // 可选角色：普通 admin 只能切换 banned/problem_setter/user；Archer 可切换全部
  const options: DropdownOption<"user" | "admin" | "banned" | "problem_setter">[] = isArcher
    ? [
        { value: "user", label: ROLE_LABELS.user, tone: "bone", description: "默认注册用户" },
        { value: "problem_setter", label: ROLE_LABELS.problem_setter, tone: "aqua", description: "可创建题目" },
        { value: "admin", label: ROLE_LABELS.admin, tone: "magenta", description: "可访问管理面板" },
        { value: "banned", label: ROLE_LABELS.banned, tone: "flame", description: "封禁账号，无法操作" },
      ]
    : [
        { value: "user", label: ROLE_LABELS.user, tone: "bone", description: "默认注册用户" },
        { value: "problem_setter", label: ROLE_LABELS.problem_setter, tone: "aqua", description: "可创建题目" },
        { value: "banned", label: ROLE_LABELS.banned, tone: "flame", description: "封禁账号，无法操作" },
        // 非 Archer 无法选择 admin
      ];

  const handleSubmit = async () => {
    if (selectedRole === user.role) {
      onClose();
      return;
    }
    setSaving(true);
    await onSave(user, selectedRole);
    setSaving(false);
  };

  // 检查是否禁用：当前用户的角色（如果非 Archer 试图调整 admin）
  const isCurrentRoleDisabled = !isArcher && user.role === "admin";

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="w-full max-w-md p-6 relative bg-ink-elevated border border-ink-border"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-display font-bold text-lg text-bone">
              调整角色
            </h3>
            <p className="font-mono text-xs text-bone-faint mt-0.5">
              用户：<span className="text-lime">{user.username}</span>
              {user.title && <span className="ml-2 text-bone-muted">「{user.title}」</span>}
            </p>
          </div>
          <button onClick={onClose} className="text-bone-faint hover:text-bone text-xl">×</button>
        </div>

        {/* 当前角色展示 */}
        <div className="mb-4 p-3 bg-ink-base/50 border border-ink-border">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">当前角色</span>
            <span
              className={cn(
                "inline-flex items-center px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider border",
                user.role === "admin"
                  ? "border-magenta/40 bg-magenta/10 text-magenta"
                  : user.role === "banned"
                  ? "border-flame/40 bg-flame/10 text-flame"
                  : user.role === "problem_setter"
                  ? "border-aqua/40 bg-aqua/10 text-aqua"
                  : "border-ink-border bg-ink-base text-bone-muted",
              )}
            >
              {ROLE_LABELS[user.role as keyof typeof ROLE_LABELS] ?? user.role}
            </span>
          </div>
        </div>

        {/* 新角色选择（自定义 Dropdown） */}
        <div className="mb-4">
          <label className="block font-mono text-[10px] uppercase tracking-wider text-bone-faint mb-2">
            选择新角色
          </label>
          <Dropdown
            options={options}
            value={selectedRole}
            onChange={(v) => setSelectedRole(v)}
            variant="expanded"
            placeholder="请选择角色..."
            disabled={isCurrentRoleDisabled}
          />
          {!isArcher && (
            <p className="font-mono text-[10px] text-bone-faint mt-2 leading-relaxed">
              提示：仅 Archer 可调整管理员权限（admin 角色）。如需提升为管理员，请联系 Archer。
            </p>
          )}
          {isArcher && user.id === currentUserId && (
            <p className="font-mono text-[10px] text-flame mt-2">
              注意：你不能调整自己的角色。
            </p>
          )}
        </div>

        {/* 预览变更 */}
        {selectedRole !== user.role && (
          <div className="mb-4 p-3 bg-ink-base/30 border border-ink-border flex items-center gap-2 font-mono text-xs">
            <span className="text-bone-muted">
              {ROLE_LABELS[user.role as keyof typeof ROLE_LABELS] ?? user.role}
            </span>
            <span className="text-lime">→</span>
            <span
              className={cn(
                selectedRole === "admin" ? "text-magenta"
                : selectedRole === "banned" ? "text-flame"
                : selectedRole === "problem_setter" ? "text-aqua"
                : "text-bone",
              )}
            >
              {ROLE_LABELS[selectedRole]}
            </span>
          </div>
        )}

        <div className="flex gap-2 justify-end">
          <button
            onClick={onClose}
            className="btn-ghost !py-2 !px-4 !text-xs"
          >
            取消
          </button>
          <button
            onClick={handleSubmit}
            disabled={saving || selectedRole === user.role || isCurrentRoleDisabled}
            className="btn-primary !py-2 !px-4 !text-xs disabled:opacity-50"
          >
            {saving ? "保存中..." : "保存"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============ 资料编辑弹窗 ============
function ProfileEditModal({
  user,
  onSave,
  onClose,
}: {
  user: AdminUser;
  onSave: (
    user: AdminUser,
    payload: {
      avatar?: string;
      title?: string;
      bio?: string;
      email?: string;
      rating?: number;
      maxRating?: number;
    },
  ) => Promise<void>;
  onClose: () => void;
}) {
  const [avatar, setAvatar] = useState(user.avatar || "");
  const [title, setTitle] = useState(user.title || "");
  const [bio, setBio] = useState(user.bio || "");
  const [email, setEmail] = useState(user.email || "");
  const [rating, setRating] = useState(String(user.rating));
  const [maxRating, setMaxRating] = useState(String(user.maxRating));
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    setSaving(true);
    try {
      const payload: {
        avatar?: string;
        title?: string;
        bio?: string;
        email?: string;
        rating?: number;
        maxRating?: number;
      } = {};
      if (avatar !== (user.avatar || "")) payload.avatar = avatar;
      if (title !== (user.title || "")) payload.title = title;
      if (bio !== (user.bio || "")) payload.bio = bio;
      if (email !== (user.email || "")) payload.email = email;
      const newRating = Number(rating);
      if (Number.isFinite(newRating) && newRating !== user.rating) payload.rating = newRating;
      const newMaxRating = Number(maxRating);
      if (Number.isFinite(newMaxRating) && newMaxRating !== user.maxRating) payload.maxRating = newMaxRating;

      if (Object.keys(payload).length === 0) {
        onClose();
        return;
      }
      await onSave(user, payload);
    } finally {
      setSaving(false);
    }
  };

  // 是否有变更
  const hasChange =
    avatar !== (user.avatar || "") ||
    title !== (user.title || "") ||
    bio !== (user.bio || "") ||
    email !== (user.email || "") ||
    (Number.isFinite(Number(rating)) && Number(rating) !== user.rating) ||
    (Number.isFinite(Number(maxRating)) && Number(maxRating) !== user.maxRating);

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="w-full max-w-lg p-4 sm:p-6 relative bg-ink-elevated border border-ink-border max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-display font-bold text-lg text-bone flex items-center gap-2">
              <UserCog className="w-4 h-4 text-aqua" />
              编辑资料
            </h3>
            <p className="font-mono text-xs text-bone-faint mt-0.5">
              用户：<span className="text-lime">{user.username}</span>
            </p>
          </div>
          <button onClick={onClose} className="text-bone-faint hover:text-bone text-xl">×</button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
          {/* 头像文字 */}
          <Field label="头像文字（1-8字符）">
            <input
              type="text"
              value={avatar}
              onChange={(e) => setAvatar(e.target.value.slice(0, 8))}
              placeholder="如：AB"
              className="input-field"
            />
          </Field>
          {/* 称号 */}
          <Field label="称号（最多64字符）">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value.slice(0, 64))}
              placeholder="如：Grandmaster"
              className="input-field"
            />
          </Field>
          {/* 邮箱 */}
          <Field label="邮箱">
            <input
              type="text"
              value={email}
              onChange={(e) => setEmail(e.target.value.slice(0, 128))}
              placeholder="user@example.com"
              className="input-field"
            />
          </Field>
          {/* Rating */}
          <Field label="Rating（0-9999）">
            <input
              type="number"
              min={0}
              max={9999}
              value={rating}
              onChange={(e) => setRating(e.target.value)}
              className="input-field"
            />
          </Field>
          {/* 最大 Rating */}
          <Field label="最大 Rating（0-9999）">
            <input
              type="number"
              min={0}
              max={9999}
              value={maxRating}
              onChange={(e) => setMaxRating(e.target.value)}
              className="input-field"
            />
          </Field>
        </div>

        {/* 简介 */}
        <div className="mb-4">
          <Field label="简介（最多1000字符）">
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value.slice(0, 1000))}
              placeholder="用户简介..."
              rows={3}
              className="input-field resize-y font-mono text-sm"
            />
          </Field>
        </div>

        {/* 提交统计（只读） */}
        <div className="mb-4 p-3 bg-ink-base/30 border border-ink-border">
          <div className="font-mono text-[10px] uppercase tracking-wider text-bone-faint mb-2">
            // 用户统计（只读）
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
            <div>
              <div className="text-bone-faint text-[10px]">提交次数</div>
              <div className="text-bone">{user.submissionCount}</div>
            </div>
            <div>
              <div className="text-bone-faint text-[10px]">AC 题数</div>
              <div className="text-lime">{user.solvedCount}</div>
            </div>
            <div>
              <div className="text-bone-faint text-[10px]">AC 率</div>
              <div className="text-aqua">{user.acRate}%</div>
            </div>
            <div>
              <div className="text-bone-faint text-[10px]">已用存储</div>
              <div className="text-bone-muted">{(user.usedBytes / (1024 * 1024)).toFixed(2)}MB</div>
            </div>
          </div>
        </div>

        <div className="flex gap-2 justify-end">
          <button
            onClick={onClose}
            className="btn-ghost !py-2 !px-4 !text-xs"
          >
            取消
          </button>
          <button
            onClick={handleSubmit}
            disabled={saving || !hasChange}
            className="btn-primary !py-2 !px-4 !text-xs disabled:opacity-50"
          >
            {saving ? "保存中..." : "保存"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============ 创建用户弹窗 ============
function CreateUserModal({
  onCreate,
  onClose,
}: {
  onCreate: (params: {
    username: string;
    email?: string;
    password: string;
    role: "user" | "admin" | "banned" | "problem_setter";
  }) => Promise<void>;
  onClose: () => void;
}) {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"user" | "admin" | "banned" | "problem_setter">("user");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const roleOptions: DropdownOption<"user" | "admin" | "banned" | "problem_setter">[] = [
    { value: "user", label: ROLE_LABELS.user, tone: "bone", description: "默认注册用户" },
    { value: "problem_setter", label: ROLE_LABELS.problem_setter, tone: "aqua", description: "可创建题目" },
    { value: "admin", label: ROLE_LABELS.admin, tone: "magenta", description: "可访问管理面板" },
    { value: "banned", label: ROLE_LABELS.banned, tone: "flame", description: "封禁账号" },
  ];

  const handleSubmit = async () => {
    setError("");
    if (username.length < 2 || username.length > 64) {
      setError("用户名长度需在 2-64 字符之间");
      return;
    }
    if (password.length < 6 || password.length > 64) {
      setError("密码长度需在 6-64 字符之间");
      return;
    }
    setSaving(true);
    try {
      await onCreate({ username, email: email || undefined, password, role });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="w-full max-w-md p-6 relative bg-ink-elevated border border-ink-border"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-display font-bold text-lg text-bone flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-lime" />
              创建用户
            </h3>
            <p className="font-mono text-xs text-bone-faint mt-0.5">// 新建一个账号</p>
          </div>
          <button onClick={onClose} className="text-bone-faint hover:text-bone text-xl">×</button>
        </div>

        <div className="space-y-3">
          <Field label="用户名（2-64 字符，必填）">
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value.slice(0, 64))}
              placeholder="用户名"
              className="input-field"
            />
          </Field>
          <Field label="邮箱（可选）">
            <input
              type="text"
              value={email}
              onChange={(e) => setEmail(e.target.value.slice(0, 128))}
              placeholder="user@example.com"
              className="input-field"
            />
          </Field>
          <Field label="密码（6-64 字符，必填）">
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value.slice(0, 64))}
              placeholder="密码"
              className="input-field"
            />
          </Field>
          <Field label="角色">
            <Dropdown
              options={roleOptions}
              value={role}
              onChange={(v) => setRole(v)}
              variant="expanded"
              placeholder="请选择角色..."
            />
          </Field>

          {error && <p className="text-magenta text-xs font-mono">{error}</p>}

          <div className="flex gap-2 justify-end pt-2">
            <button onClick={onClose} className="btn-ghost !py-2 !px-4 !text-xs">
              取消
            </button>
            <button
              onClick={handleSubmit}
              disabled={saving || !username || !password}
              className="btn-primary !py-2 !px-4 !text-xs disabled:opacity-50"
            >
              {saving ? "创建中..." : "创建用户"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============ 发送通知弹窗 ============
const NOTIFY_SEVERITY_LABELS: Record<"info" | "warning" | "important", string> = {
  info: "信息",
  warning: "警告",
  important: "重要",
};

function SendUserNotificationModal({
  user,
  onSend,
  onClose,
}: {
  user: AdminUser;
  onSend: (
    userId: string,
    params: { title: string; content: string; severity: "info" | "warning" | "important" },
  ) => Promise<void>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [severity, setSeverity] = useState<"info" | "warning" | "important">("info");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const severityOptions: DropdownOption<"info" | "warning" | "important">[] = [
    { value: "info", label: NOTIFY_SEVERITY_LABELS.info, tone: "aqua", description: "一般信息" },
    { value: "warning", label: NOTIFY_SEVERITY_LABELS.warning, tone: "bone", description: "警告提示" },
    { value: "important", label: NOTIFY_SEVERITY_LABELS.important, tone: "magenta", description: "重要事项" },
  ];

  const handleSubmit = async () => {
    setError("");
    if (!title.trim()) {
      setError("请输入通知标题");
      return;
    }
    if (!content.trim()) {
      setError("请输入通知内容");
      return;
    }
    setSaving(true);
    try {
      await onSend(user.id, { title: title.trim(), content: content.trim(), severity });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="w-full max-w-md p-6 relative bg-ink-elevated border border-ink-border"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-display font-bold text-lg text-bone flex items-center gap-2">
              <Mail className="w-4 h-4 text-aqua" />
              发送通知
            </h3>
            <p className="font-mono text-xs text-bone-faint mt-0.5">
              发送给：<span className="text-lime">{user.username}</span>
            </p>
          </div>
          <button onClick={onClose} className="text-bone-faint hover:text-bone text-xl">×</button>
        </div>

        <div className="space-y-3">
          <Field label="标题（必填）">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value.slice(0, 128))}
              placeholder="通知标题"
              className="input-field"
            />
          </Field>
          <Field label="内容（必填）">
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value.slice(0, 2000))}
              placeholder="通知内容..."
              rows={4}
              className="input-field resize-y font-mono text-sm"
            />
          </Field>
          <Field label="严重级别">
            <Dropdown
              options={severityOptions}
              value={severity}
              onChange={(v) => setSeverity(v)}
              variant="expanded"
              placeholder="请选择级别..."
            />
          </Field>

          {error && <p className="text-magenta text-xs font-mono">{error}</p>}

          <div className="flex gap-2 justify-end pt-2">
            <button onClick={onClose} className="btn-ghost !py-2 !px-4 !text-xs">
              取消
            </button>
            <button
              onClick={handleSubmit}
              disabled={saving || !title.trim() || !content.trim()}
              className="btn-primary !py-2 !px-4 !text-xs disabled:opacity-50"
            >
              {saving ? "发送中..." : "发送通知"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ErrorBox({ message }: { message: string }) {
  return (
    <Card className="p-6 border-magenta/40">
      <div className="flex items-center gap-3 text-magenta">
        <AlertTriangle className="w-4 h-4 flex-shrink-0" />
        <div>
          <div className="font-mono text-xs uppercase tracking-ultra-wide mb-1">ERROR</div>
          <div className="font-mono text-sm">{message}</div>
        </div>
      </div>
    </Card>
  );
}

// ============ 防作弊管理 ============
const ALERT_TYPE_META: Record<CheatingAlertType, { label: string; color: string }> = {
  same_ip: { label: "同 IP 多账号", color: "text-amber-500" },
  multi_device: { label: "多设备登录", color: "text-amber-500" },
  code_similarity: { label: "代码相似", color: "text-flame" },
  focus_loss: { label: "窗口失焦", color: "text-aqua" },
  abnormal_pattern: { label: "异常行为", color: "text-flame" },
  ai_detected: { label: "AI 生成", color: "text-magenta" },
};

const ALERT_SEVERITY_META: Record<CheatingSeverity, { label: string; color: string; bg: string; border: string }> = {
  info: { label: "信息", color: "text-aqua", bg: "bg-aqua/10", border: "border-aqua/40" },
  warning: { label: "警告", color: "text-amber-500", bg: "bg-amber-500/10", border: "border-amber-500/40" },
  serious: { label: "严重", color: "text-flame", bg: "bg-flame/10", border: "border-flame/40" },
  critical: { label: "紧急", color: "text-magenta", bg: "bg-magenta/10", border: "border-magenta/40" },
};

const ALERT_STATUS_META: Record<CheatingAlertStatus, { label: string; color: string }> = {
  pending: { label: "待处理", color: "text-amber-500" },
  reviewing: { label: "审核中", color: "text-aqua" },
  confirmed: { label: "已确认", color: "text-magenta" },
  dismissed: { label: "已驳回", color: "text-bone-faint" },
};

function AnticheatPanel() {
  const modal = useModal();
  const [alerts, setAlerts] = useState<CheatingAlert[]>([]);
  const [stats, setStats] = useState<CheatingStats>({ total: 0, byStatus: {}, byType: {}, bySeverity: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // 筛选
  const [filterStatus, setFilterStatus] = useState<string>("");
  const [filterType, setFilterType] = useState<string>("");
  const [filterSeverity, setFilterSeverity] = useState<string>("");

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [alertsRes, statsRes] = await Promise.all([
        api.getAnticheatAlerts({
          status: filterStatus || undefined,
          type: filterType || undefined,
          severity: filterSeverity || undefined,
        }),
        api.getAnticheatStats(),
      ]);
      // getAnticheatAlerts 返回数组或分页对象
      setAlerts(Array.isArray(alertsRes) ? alertsRes : ("items" in alertsRes ? alertsRes.items : []));
      setStats(statsRes);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [filterStatus, filterType, filterSeverity]);

  const handleReview = async (alert: CheatingAlert, status: "confirmed" | "dismissed") => {
    const note = await modal.prompt({
      title: status === "confirmed" ? "确认作弊" : "驳回警报",
      message: `警报 #${alert.id} · ${alert.username ?? alert.userId}\n${alert.message}\n\n备注（可选）：`,
      placeholder: "审核备注",
      confirmText: status === "confirmed" ? "确认作弊" : "驳回",
    });
    try {
      await api.reviewAlert(alert.id, status, note ?? undefined);
      await load();
    } catch (e) {
      await modal.alert({ title: "操作失败", message: (e as Error).message, variant: "danger" });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display font-bold text-2xl text-bone mb-1">防作弊中心</h2>
          <p className="font-mono text-xs text-bone-faint">
            // 比赛作弊警报 · IP/设备指纹 · 代码相似度 · 窗口失焦 · 异常行为 · AI 检测
          </p>
        </div>
        <button onClick={load} className="btn-ghost !py-1.5 !px-3 !text-xs">
          <RefreshCw className="w-3 h-3" />
          刷新
        </button>
      </div>

      {error && <ErrorBox message={error} />}

      {/* 统计概览 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard label="警报总数" value={stats.total} color="text-bone" />
        <StatCard label="待处理" value={stats.byStatus.pending ?? 0} color="text-amber-500" />
        <StatCard label="已确认" value={stats.byStatus.confirmed ?? 0} color="text-magenta" />
        <StatCard label="已驳回" value={stats.byStatus.dismissed ?? 0} color="text-bone-faint" />
      </div>

      {/* 按类型分布 */}
      <Card className="p-4">
        <div className="font-mono text-[10px] uppercase tracking-wider text-bone-muted mb-3">按类型分布</div>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(ALERT_TYPE_META) as CheatingAlertType[]).map((t) => {
            const count = stats.byType[t] ?? 0;
            const meta = ALERT_TYPE_META[t];
            return (
              <div key={t} className={cn("px-2.5 py-1 border border-ink-border font-mono text-[11px] flex items-center gap-1.5", meta.color)}>
                {meta.label}
                <span className="bg-ink-base px-1.5 text-bone">{count}</span>
              </div>
            );
          })}
        </div>
      </Card>

      {/* 筛选器 */}
      <div className="flex flex-wrap gap-2 items-center">
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="input-field !py-1.5 !text-xs !w-auto"
        >
          <option value="">全部状态</option>
          <option value="pending">待处理</option>
          <option value="reviewing">审核中</option>
          <option value="confirmed">已确认</option>
          <option value="dismissed">已驳回</option>
        </select>
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="input-field !py-1.5 !text-xs !w-auto"
        >
          <option value="">全部类型</option>
          {(Object.keys(ALERT_TYPE_META) as CheatingAlertType[]).map((t) => (
            <option key={t} value={t}>{ALERT_TYPE_META[t].label}</option>
          ))}
        </select>
        <select
          value={filterSeverity}
          onChange={(e) => setFilterSeverity(e.target.value)}
          className="input-field !py-1.5 !text-xs !w-auto"
        >
          <option value="">全部严重度</option>
          <option value="info">信息</option>
          <option value="warning">警告</option>
          <option value="serious">严重</option>
          <option value="critical">紧急</option>
        </select>
      </div>

      {/* 警报列表 */}
      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-5 h-5 text-lime animate-spin" />
        </div>
      ) : alerts.length === 0 ? (
        <Card className="p-12 text-center">
          <Shield className="w-10 h-10 text-bone-faint mx-auto mb-3" />
          <p className="font-mono text-sm text-bone-muted">暂无作弊警报</p>
          <p className="font-mono text-xs text-bone-faint mt-1">系统会自动检测并记录可疑行为</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {alerts.map((alert) => {
            const typeMeta = ALERT_TYPE_META[alert.type];
            const sevMeta = ALERT_SEVERITY_META[alert.severity];
            const statusMeta = ALERT_STATUS_META[alert.status];
            return (
              <Card key={alert.id} className={cn("p-4 border-l-2", sevMeta.border)}>
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="font-mono text-xs text-bone-faint">#{alert.id}</span>
                      <span className={cn("font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 border", sevMeta.color, sevMeta.border, sevMeta.bg)}>
                        {sevMeta.label}
                      </span>
                      <span className={cn("font-mono text-[10px] uppercase tracking-wider", typeMeta.color)}>
                        {typeMeta.label}
                      </span>
                      <span className={cn("font-mono text-[10px] uppercase tracking-wider", statusMeta.color)}>
                        · {statusMeta.label}
                      </span>
                    </div>
                    <div className="font-mono text-sm text-bone mb-1">{alert.message}</div>
                    <div className="flex items-center gap-3 font-mono text-[10px] text-bone-faint">
                      <span>用户: <span className="text-bone-muted">{alert.username ?? alert.userId}</span></span>
                      {alert.contestTitle ? (
                        <span>比赛: <span className="text-bone-muted">{alert.contestTitle}</span></span>
                      ) : (
                        <span>场景: <span className="text-bone-muted">练习提交</span></span>
                      )}
                      {alert.submissionId && (
                        <span>提交: <span className="text-bone-muted">{alert.submissionId}</span></span>
                      )}
                      <span>{new Date(alert.createdAt).toLocaleString("zh-CN")}</span>
                    </div>
                    {/* 证据摘要 */}
                    {alert.evidence && (
                      <details className="mt-2">
                        <summary className="font-mono text-[10px] text-bone-faint cursor-pointer hover:text-bone">
                          查看证据
                        </summary>
                        <pre className="mt-1 p-2 bg-ink-base border border-ink-border font-mono text-[10px] text-bone-muted overflow-x-auto whitespace-pre-wrap">
                          {typeof alert.evidence === "string"
                            ? alert.evidence
                            : JSON.stringify(alert.evidence, null, 2)}
                        </pre>
                      </details>
                    )}
                  </div>
                  {/* 操作按钮 */}
                  {alert.status !== "confirmed" && alert.status !== "dismissed" && (
                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        onClick={() => handleReview(alert, "confirmed")}
                        className="px-2 py-1 font-mono text-[10px] uppercase border border-magenta/40 text-magenta hover:bg-magenta/10 transition-colors"
                      >
                        确认作弊
                      </button>
                      <button
                        onClick={() => handleReview(alert, "dismissed")}
                        className="px-2 py-1 font-mono text-[10px] uppercase border border-ink-border text-bone-faint hover:text-bone hover:border-white/20 transition-colors"
                      >
                        驳回
                      </button>
                    </div>
                  )}
                </div>
                {alert.reviewNote && (
                  <div className="mt-2 pt-2 border-t border-ink-border font-mono text-[10px] text-bone-faint">
                    审核备注: {alert.reviewNote}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <Card className="p-4">
      <div className="font-mono text-[10px] uppercase tracking-wider text-bone-faint mb-1">{label}</div>
      <div className={cn("font-display font-bold text-2xl", color)}>{value}</div>
    </Card>
  );
}

// ============ AI 检测面板 ============
// 管理员测试代码的 AI 生成概率
// 双层架构：启发式预筛（零成本）+ DeepSeek LLM 二次判断（function calling）
type AiDetectionResult = {
  heuristic_score: number;
  heuristic_reasons: string[];
  local_ml_score: number;
  local_ml_features: {
    token_entropy: number;
    identifier_diversity: number;
    line_length_stddev: number;
    brace_depth_stddev: number;
    comment_density: number;
    naming_entropy: number;
    avg_token_length: number;
    blank_line_ratio: number;
  };
  local_ml_reasons: string[];
  llm_called: boolean;
  llm_result: {
    ai_probability: number;
    confidence: "high" | "medium" | "low";
    reasons: string[];
    indicators?: {
      comment_density?: string;
      naming_style?: string;
      structure?: string;
      ai_markers?: string[];
    };
  } | null;
  final_score: number;
  detector: string;
  api_key_configured: boolean;
};

const LANGUAGES = ["cpp", "c", "java", "python", "javascript", "go", "rust", "ruby"];

function AiDetectionPanel() {
  const { alert } = useModal();
  const [code, setCode] = useState<string>("");
  const [language, setLanguage] = useState<string>("cpp");
  const [forceLlm, setForceLlm] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [result, setResult] = useState<AiDetectionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [apiKeyConfigured, setApiKeyConfigured] = useState<boolean | null>(null);

  // 配置状态
  const [configLoading, setConfigLoading] = useState<boolean>(false);
  const [configSaving, setConfigSaving] = useState<boolean>(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [configSaved, setConfigSaved] = useState<boolean>(false);
  const [apiKey, setApiKey] = useState<string>("");
  const [model, setModel] = useState<string>("deepseek-v4-flash");
  const [enableThinking, setEnableThinking] = useState<boolean>(false);

  // 练习模式 AI 检测开关状态
  const [practiceEnabled, setPracticeEnabled] = useState<boolean | null>(null);
  const [practiceLoading, setPracticeLoading] = useState<boolean>(false);
  const [practiceSaving, setPracticeSaving] = useState<boolean>(false);

  // 加载配置
  const loadConfig = async () => {
    setConfigLoading(true);
    setConfigError(null);
    try {
      const data = await api.adminGetAiDetectionConfig();
      setApiKey(data.apiKey);
      setModel(data.model || "deepseek-v4-flash");
      setEnableThinking(Boolean(data.enableThinking));
      setApiKeyConfigured(data.apiKeyConfigured);
    } catch (e) {
      setConfigError((e as Error).message);
    } finally {
      setConfigLoading(false);
    }
  };

  const handleSaveConfig = async () => {
    setConfigSaving(true);
    setConfigError(null);
    setConfigSaved(false);
    try {
      const data = await api.adminSaveAiDetectionConfig({
        apiKey,
        model,
        enableThinking,
      });
      setApiKey(data.apiKey);
      setApiKeyConfigured(data.apiKeyConfigured);
      setConfigSaved(true);
      setTimeout(() => setConfigSaved(false), 2000);
    } catch (e) {
      setConfigError((e as Error).message);
    } finally {
      setConfigSaving(false);
    }
  };

  // 加载练习模式 AI 检测开关
  const loadPractice = async () => {
    setPracticeLoading(true);
    try {
      const data = await api.adminGetPracticeAiDetection();
      setPracticeEnabled(Boolean(data.enabled));
    } catch (e) {
      setPracticeEnabled(null);
      alert({
        title: "加载失败",
        message: (e as Error).message,
        variant: "danger",
      });
    } finally {
      setPracticeLoading(false);
    }
  };

  // 切换练习模式 AI 检测开关
  const handleTogglePractice = async () => {
    if (practiceEnabled === null || practiceSaving) return;
    const next = !practiceEnabled;
    const prev = practiceEnabled;
    setPracticeEnabled(next); // 乐观更新
    setPracticeSaving(true);
    try {
      const data = await api.adminSetPracticeAiDetection(next);
      setPracticeEnabled(Boolean(data.enabled));
    } catch (e) {
      setPracticeEnabled(prev); // 回滚
      alert({
        title: "保存失败",
        message: (e as Error).message,
        variant: "danger",
      });
    } finally {
      setPracticeSaving(false);
    }
  };

  useEffect(() => {
    loadConfig();
    loadPractice();
  }, []);

  const handleDetect = async () => {
    if (!code.trim()) {
      alert("代码不能为空");
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const data = await api.adminTestAiDetection({
        code,
        language,
        forceLlm,
      });
      setResult(data.result);
      setApiKeyConfigured(data.result.api_key_configured);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  // 根据分数返回颜色
  const scoreColor = (score: number) => {
    if (score >= 75) return "text-magenta";
    if (score >= 50) return "text-yellow";
    if (score >= 25) return "text-bone";
    return "text-lime";
  };
  const scoreBg = (score: number) => {
    if (score >= 75) return "bg-magenta/20 border-magenta/40";
    if (score >= 50) return "bg-yellow/15 border-yellow/40";
    if (score >= 25) return "bg-ink-base border-ink-border";
    return "bg-lime/15 border-lime/40";
  };

  return (
    <div className="space-y-4">
      {/* 标题 */}
      <div className="flex items-center gap-3 mb-2">
        <Bot className="w-5 h-5 text-magenta" />
        <div>
          <h2 className="font-display font-bold text-xl text-bone">AI 代码检测</h2>
          <p className="font-mono text-[10px] text-bone-faint mt-0.5">
            // 双层架构：启发式预筛 + DeepSeek LLM 评判（function calling）
          </p>
        </div>
      </div>

      {/* DeepSeek 配置 */}
      <Card className="p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-bone-muted" />
            <span className="font-mono text-xs uppercase tracking-wider text-bone-muted">DEEPSEEK 配置</span>
            {apiKeyConfigured ? (
              <span className="flex items-center gap-1 font-mono text-[10px] text-lime">
                <Check className="w-3 h-3" /> 已配置
              </span>
            ) : (
              <span className="flex items-center gap-1 font-mono text-[10px] text-yellow">
                <AlertTriangle className="w-3 h-3" /> 未配置
              </span>
            )}
          </div>
          {configLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-bone-faint" />}
        </div>

        <div className="space-y-3">
          {/* API Key */}
          <div>
            <label className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">API KEY</label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-xxxxxxxxxxxxxxxx"
              spellCheck={false}
              autoComplete="off"
              className="w-full mt-1 px-3 py-2 bg-ink-base border border-ink-border font-mono text-xs text-bone focus:outline-none focus:border-lime/50"
            />
            <p className="font-mono text-[9px] text-bone-faint mt-1">
              申请地址：<span className="text-bone-muted">https://platform.deepseek.com/api_keys</span>
              {!apiKeyConfigured && "（新用户有免费额度）"}
            </p>
          </div>

          {/* 模型 + 思考开关 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">模型</label>
              <Dropdown
                value={model}
                onChange={(v) => setModel(v)}
                options={[
                  { value: "deepseek-v4-flash", label: "deepseek-v4-flash（V4，快速经济）" },
                  { value: "deepseek-v4-pro", label: "deepseek-v4-pro（V4，旗舰推理）" },
                ]}
                triggerClassName="mt-1"
              />
            </div>
            <div>
              <label className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">思考模式</label>
              <button
                type="button"
                onClick={() => setEnableThinking(!enableThinking)}
                className={cn(
                  "w-full mt-1 flex items-center justify-between px-3 py-2 border transition-colors",
                  enableThinking
                    ? "bg-lime/15 border-lime/50"
                    : "bg-ink-base border-ink-border",
                )}
              >
                <span className="font-mono text-xs text-bone">
                  {enableThinking ? "开启（thinking 模式）" : "关闭"}
                </span>
                <span className={cn(
                  "relative w-8 h-4 rounded-full transition-colors",
                  enableThinking ? "bg-lime/50" : "bg-ink-border",
                )}>
                  <span className={cn(
                    "absolute top-0.5 w-3 h-3 rounded-full transition-all",
                    enableThinking ? "left-4 bg-lime" : "left-0.5 bg-bone-faint",
                  )} />
                </span>
              </button>
              <p className="font-mono text-[9px] text-bone-faint mt-1">
                开启后使用推理模型（更准确但更慢更贵）
              </p>
            </div>
          </div>

          {/* 保存按钮 */}
          <div className="flex items-center gap-3 pt-2 border-t border-ink-border">
            <button
              type="button"
              onClick={handleSaveConfig}
              disabled={configSaving}
              className={cn(
                "flex items-center gap-2 px-4 py-2 font-mono text-xs uppercase tracking-wider transition-colors",
                configSaving
                  ? "bg-ink-base border border-ink-border text-bone-faint cursor-not-allowed"
                  : "bg-lime/20 border border-lime/50 text-lime hover:bg-lime/30",
              )}
            >
              {configSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {configSaving ? "保存中..." : "保存配置"}
            </button>
            {configSaved && (
              <span className="flex items-center gap-1 font-mono text-xs text-lime">
                <Check className="w-3.5 h-3.5" /> 已保存，立即生效
              </span>
            )}
            {configError && (
              <span className="flex items-center gap-1 font-mono text-xs text-magenta">
                <AlertTriangle className="w-3.5 h-3.5" /> {configError}
              </span>
            )}
          </div>
        </div>
      </Card>

      {/* 练习模式 AI 检测开关 */}
      <Card className="p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <Zap className="w-4 h-4 text-bone-muted mt-0.5 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs uppercase tracking-wider text-bone">练习模式 AI 检测</span>
                {practiceLoading && <Loader2 className="w-3 h-3 animate-spin text-bone-faint" />}
              </div>
              <p className="font-mono text-[10px] text-bone-faint mt-1 leading-relaxed">
                开启后，用户在日常做题练习中提交代码时也会进行 AI 检测（仅比赛提交不受此开关影响，由比赛设置控制）
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleTogglePractice}
            disabled={practiceLoading || practiceSaving || practiceEnabled === null}
            aria-pressed={practiceEnabled === true}
            title={practiceEnabled === null ? "加载中" : practiceEnabled ? "点击关闭" : "点击开启"}
            className={cn(
              "relative w-10 h-5 rounded-full transition-colors flex-shrink-0",
              practiceEnabled ? "bg-lime/50" : "bg-ink-border",
              (practiceLoading || practiceSaving) && "opacity-60",
            )}
          >
            {(practiceLoading || practiceSaving) ? (
              <Loader2 className="w-3 h-3 absolute top-1 left-3.5 animate-spin text-bone" />
            ) : (
              <span className={cn(
                "absolute top-0.5 w-4 h-4 rounded-full transition-all",
                practiceEnabled ? "left-5 bg-lime" : "left-0.5 bg-bone-faint",
              )} />
            )}
          </button>
        </div>
      </Card>

      {/* 代码输入 */}
      <Card className="p-4">
        <div className="flex items-center justify-between mb-3">
          <span className="font-mono text-[10px] uppercase tracking-wider text-bone-muted">代码输入</span>
          <div className="flex items-center gap-2">
            <Dropdown
              value={language}
              onChange={(v) => setLanguage(v)}
              options={LANGUAGES.map((l) => ({ value: l, label: l }))}
              triggerClassName="w-32"
            />
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={forceLlm}
                onChange={(e) => setForceLlm(e.target.checked)}
                className="w-3.5 h-3.5 accent-lime"
              />
              <span className="font-mono text-[10px] text-bone-muted">强制 LLM</span>
            </label>
          </div>
        </div>
        <textarea
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder={`// 在此粘贴要检测的代码\n// 启发式预筛 score >= 50 时自动调用 DeepSeek\n// 勾选"强制 LLM"可无视阈值直接调用 DeepSeek`}
          spellCheck={false}
          className="w-full h-72 p-3 bg-ink-base border border-ink-border font-mono text-xs text-bone focus:outline-none focus:border-lime/50 resize-y"
        />
        <div className="flex items-center justify-between mt-3">
          <span className="font-mono text-[10px] text-bone-faint">
            {code.length.toLocaleString()} 字符 {code.length > 32000 && <span className="text-magenta">（超出 32KB 限制）</span>}
          </span>
          <button
            type="button"
            onClick={handleDetect}
            disabled={loading || !code.trim() || code.length > 32000}
            className={cn(
              "flex items-center gap-2 px-4 py-2 font-mono text-xs uppercase tracking-wider transition-colors",
              loading || !code.trim() || code.length > 32000
                ? "bg-ink-base border border-ink-border text-bone-faint cursor-not-allowed"
                : "bg-lime/20 border border-lime/50 text-lime hover:bg-lime/30",
            )}
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            {loading ? "检测中..." : "开始检测"}
          </button>
        </div>
      </Card>

      {/* 错误 */}
      {error && (
        <Card className="p-4 border-magenta/40 bg-magenta/5">
          <div className="flex items-center gap-2 text-magenta">
            <AlertTriangle className="w-4 h-4" />
            <span className="font-mono text-xs">检测失败：{error}</span>
          </div>
        </Card>
      )}

      {/* 结果展示 */}
      {result && (
        <>
          {/* 总分 */}
          <Card className={cn("p-5 border-2", scoreBg(result.final_score))}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Activity className="w-5 h-5 text-bone-muted" />
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">FINAL AI PROBABILITY</div>
                  <div className="font-mono text-[10px] text-bone-muted mt-0.5">
                    detector: <span className="text-bone">{result.detector}</span>
                  </div>
                </div>
              </div>
              <div className="text-right">
                <div className={cn("font-display font-bold text-5xl", scoreColor(result.final_score))}>
                  {result.final_score}
                  <span className="text-2xl text-bone-faint">%</span>
                </div>
              </div>
            </div>
          </Card>

          {/* 说明卡片 */}
          <Card className="p-3 border-ink-border bg-ink-base/60">
            <div className="flex items-start gap-2.5">
              <Info className="w-4 h-4 text-bone-muted mt-0.5 shrink-0" />
              <div className="space-y-1">
                <p className="font-mono text-[11px] text-bone-muted">
                  <span className="text-cyan-400">▸</span> L2 本地 ML 预筛（&gt;25% 触发 DeepSeek）
                </p>
                <p className="font-mono text-[11px] text-bone-muted">
                  <span className="text-lime">▸</span> L3 DeepSeek 判定（≥35% 移交人工复核）
                </p>
                <p className="font-mono text-[11px] text-bone-muted">
                  <span className="text-magenta">▸</span> AI 检测分数是概率而非定罪证据，竞赛代码误判率较高，最终定罪请使用比赛详情页的"综合作弊嫌疑度"功能
                </p>
              </div>
            </div>
          </Card>

          {/* 两层结果：L2 本地 ML 预筛 + L3 DeepSeek 判定 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* 第二层：本地 ML */}
            <Card className="p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <BrainCircuit className="w-4 h-4 text-cyan-400" />
                  <span className="font-mono text-xs uppercase tracking-wider text-bone-muted">L2 本地 ML</span>
                </div>
                <span className={cn("font-display font-bold text-2xl", scoreColor(result.local_ml_score))}>
                  {result.local_ml_score}%
                </span>
              </div>
              {result.local_ml_reasons.length > 0 ? (
                <ul className="space-y-1 mb-3">
                  {result.local_ml_reasons.map((r, i) => (
                    <li key={i} className="flex items-start gap-2 font-mono text-[11px] text-bone-muted">
                      <span className="text-cyan-400 mt-0.5">▸</span>
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="font-mono text-[11px] text-bone-faint mb-3">未触发任何风格判定理由</p>
              )}
              <div>
                <div className="font-mono text-[9px] text-bone-faint uppercase mb-1.5">风格特征</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { label: "Token 熵", value: result.local_ml_features.token_entropy, ratio: true },
                    { label: "标识符多样性", value: result.local_ml_features.identifier_diversity, ratio: true },
                    { label: "行长标准差", value: result.local_ml_features.line_length_stddev, ratio: false },
                    { label: "大括号深度标准差", value: result.local_ml_features.brace_depth_stddev, ratio: false },
                    { label: "注释密度", value: result.local_ml_features.comment_density, ratio: true },
                    { label: "命名熵", value: result.local_ml_features.naming_entropy, ratio: true },
                    { label: "平均 Token 长", value: result.local_ml_features.avg_token_length, ratio: false },
                    { label: "空行比例", value: result.local_ml_features.blank_line_ratio, ratio: true },
                  ].map((f) => (
                    <div key={f.label} className="p-1.5 bg-ink-base border border-ink-border">
                      <div className="font-mono text-[9px] text-bone-faint uppercase">{f.label}</div>
                      <div className="font-mono text-[11px] text-bone mt-0.5">
                        {f.ratio ? f.value.toFixed(4) : f.value.toFixed(2)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Card>

            {/* 第三层：DeepSeek LLM */}
            <Card className="p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Bot className="w-4 h-4 text-lime" />
                  <span className="font-mono text-xs uppercase tracking-wider text-bone-muted">L3 DeepSeek LLM</span>
                </div>
                {result.llm_result ? (
                  <span className={cn("font-display font-bold text-2xl", scoreColor(result.llm_result.ai_probability))}>
                    {result.llm_result.ai_probability}%
                  </span>
                ) : result.llm_called ? (
                  <span className="font-mono text-[10px] text-magenta">调用失败</span>
                ) : (
                  <span className="font-mono text-[10px] text-bone-faint">未调用</span>
                )}
              </div>
              {result.llm_result ? (
                <div className="space-y-3">
                  {/* 置信度 */}
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] text-bone-faint">置信度:</span>
                    <span className={cn(
                      "font-mono text-[10px] px-1.5 py-0.5 rounded",
                      result.llm_result.confidence === "high"
                        ? "bg-lime/20 text-lime"
                        : result.llm_result.confidence === "medium"
                          ? "bg-yellow/15 text-yellow"
                          : "bg-ink-base text-bone-faint",
                    )}>
                      {result.llm_result.confidence.toUpperCase()}
                    </span>
                  </div>
                  {/* 指标 */}
                  {result.llm_result.indicators && (
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { label: "注释密度", value: result.llm_result.indicators.comment_density },
                        { label: "命名风格", value: result.llm_result.indicators.naming_style },
                        { label: "结构工整", value: result.llm_result.indicators.structure },
                      ].map((m) => (
                        <div key={m.label} className="p-2 bg-ink-base border border-ink-border">
                          <div className="font-mono text-[9px] text-bone-faint uppercase">{m.label}</div>
                          <div className="font-mono text-[11px] text-bone mt-0.5">{m.value ?? "-"}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  {/* AI 标记 */}
                  {result.llm_result.indicators?.ai_markers && result.llm_result.indicators.ai_markers.length > 0 && (
                    <div>
                      <div className="font-mono text-[9px] text-bone-faint uppercase mb-1">AI 标记短语</div>
                      <div className="flex flex-wrap gap-1">
                        {result.llm_result.indicators.ai_markers.map((m, i) => (
                          <span key={i} className="font-mono text-[10px] px-1.5 py-0.5 bg-magenta/15 text-magenta border border-magenta/30 rounded">
                            {m}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {/* 理由 */}
                  {result.llm_result.reasons.length > 0 && (
                    <div>
                      <div className="font-mono text-[9px] text-bone-faint uppercase mb-1.5">判定理由</div>
                      <ul className="space-y-1">
                        {result.llm_result.reasons.map((r, i) => (
                          <li key={i} className="flex items-start gap-2 font-mono text-[11px] text-bone-muted">
                            <span className="text-lime mt-0.5">▸</span>
                            <span>{r}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                <p className="font-mono text-[11px] text-bone-faint">
                  {result.llm_called
                    ? "DeepSeek 调用失败，已降级使用启发式结果"
                    : result.heuristic_score < 50
                      ? "启发式分数 < 50，未触发 LLM（如需测试请勾选\"强制 LLM\"）"
                      : "未调用 LLM"}
                </p>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

// ============ 站点提醒管理 ============
type AnnouncementSeverity = "info" | "warning" | "important";

interface Announcement {
  id: number;
  title: string;
  content: string;
  severity: AnnouncementSeverity;
  isActive: boolean;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

const SEVERITY_OPTIONS: DropdownOption<AnnouncementSeverity>[] = [
  { value: "info", label: "info（信息）", tone: "aqua" },
  { value: "warning", label: "warning（警告）", tone: "flame" },
  { value: "important", label: "important（重要）", tone: "magenta" },
];

const SEVERITY_BADGE: Record<AnnouncementSeverity, { text: string; bg: string; border: string; label: string }> = {
  info:      { text: "text-aqua",    bg: "bg-aqua/10",    border: "border-aqua/40",    label: "INFO" },
  warning:   { text: "text-yellow",  bg: "bg-yellow/10",  border: "border-yellow/40",  label: "WARNING" },
  important: { text: "text-magenta", bg: "bg-magenta/10", border: "border-magenta/40", label: "IMPORTANT" },
};

function AnnouncementsPanel() {
  const { alert, confirm } = useModal();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 新建表单
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("");
  const [newSeverity, setNewSeverity] = useState<AnnouncementSeverity>("info");

  // 行内编辑
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editSeverity, setEditSeverity] = useState<AnnouncementSeverity>("info");
  const [editSaving, setEditSaving] = useState(false);

  // 行内操作进行中的 id
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.adminListAnnouncements();
      setAnnouncements(data.announcements as Announcement[]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const resetCreateForm = () => {
    setNewTitle("");
    setNewContent("");
    setNewSeverity("info");
  };

  const handleCreate = async () => {
    if (!newTitle.trim() || !newContent.trim()) {
      alert({ title: "请填写完整", message: "标题和内容均不能为空", variant: "warning" });
      return;
    }
    setCreating(true);
    try {
      await api.adminCreateAnnouncement({
        title: newTitle.trim(),
        content: newContent,
        severity: newSeverity,
      });
      setShowCreate(false);
      resetCreateForm();
      await load();
    } catch (e) {
      alert({ title: "创建失败", message: (e as Error).message, variant: "danger" });
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (a: Announcement) => {
    setEditingId(a.id);
    setEditTitle(a.title);
    setEditContent(a.content);
    setEditSeverity(a.severity);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditTitle("");
    setEditContent("");
    setEditSeverity("info");
  };

  const handleSaveEdit = async (id: number) => {
    if (!editTitle.trim() || !editContent.trim()) {
      alert({ title: "请填写完整", message: "标题和内容均不能为空", variant: "warning" });
      return;
    }
    setEditSaving(true);
    try {
      await api.adminUpdateAnnouncement(id, {
        title: editTitle.trim(),
        content: editContent,
        severity: editSeverity,
      });
      cancelEdit();
      await load();
    } catch (e) {
      alert({ title: "保存失败", message: (e as Error).message, variant: "danger" });
    } finally {
      setEditSaving(false);
    }
  };

  const handleToggleActive = async (a: Announcement) => {
    setTogglingId(a.id);
    try {
      await api.adminUpdateAnnouncement(a.id, { isActive: !a.isActive });
      await load();
    } catch (e) {
      alert({ title: "切换失败", message: (e as Error).message, variant: "danger" });
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (a: Announcement) => {
    const ok = await confirm({
      title: "删除提醒",
      message: `确认删除提醒「${a.title}」？此操作不可撤销。`,
      confirmText: "删除",
      variant: "danger",
    });
    if (!ok) return;
    setDeletingId(a.id);
    try {
      await api.adminDeleteAnnouncement(a.id);
      await load();
    } catch (e) {
      alert({ title: "删除失败", message: (e as Error).message, variant: "danger" });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* 标题 */}
      <div className="flex items-center justify-between gap-3 mb-2 flex-wrap">
        <div className="flex items-center gap-3">
          <Megaphone className="w-5 h-5 text-magenta" />
          <div>
            <h2 className="font-display font-bold text-xl text-bone">站点提醒</h2>
            <p className="font-mono text-[10px] text-bone-faint mt-0.5">
              // 管理全站公告，登录用户会收到弹窗提醒
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-ink-border bg-ink-base font-mono text-[10px] uppercase tracking-wider text-bone-muted hover:text-bone hover:border-white/20 transition-colors disabled:opacity-60"
          >
            <RefreshCw className={cn("w-3 h-3", loading && "animate-spin")} />
            刷新
          </button>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className={cn(
              "flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider transition-colors",
              showCreate
                ? "bg-ink-base border border-ink-border text-bone-muted hover:text-bone"
                : "bg-lime/20 border border-lime/50 text-lime hover:bg-lime/30",
            )}
          >
            {showCreate ? <X className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
            {showCreate ? "取消新建" : "新建提醒"}
          </button>
        </div>
      </div>

      {/* 新建表单 */}
      <AnimatePresence>
        {showCreate && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            <Card className="p-4 border-lime/30">
              <div className="flex items-center gap-2 mb-3">
                <Plus className="w-3.5 h-3.5 text-lime" />
                <span className="font-mono text-xs uppercase tracking-wider text-bone">新建提醒</span>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">标题</label>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="提醒标题（简短）"
                    spellCheck={false}
                    maxLength={120}
                    className="w-full mt-1 px-3 py-2 bg-ink-base border border-ink-border font-mono text-xs text-bone focus:outline-none focus:border-lime/50"
                  />
                </div>
                <div>
                  <label className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">内容</label>
                  <textarea
                    value={newContent}
                    onChange={(e) => setNewContent(e.target.value)}
                    placeholder="提醒正文（支持换行）"
                    spellCheck={false}
                    className="w-full mt-1 p-3 bg-ink-base border border-ink-border font-mono text-xs text-bone focus:outline-none focus:border-lime/50 resize-y min-h-24"
                  />
                </div>
                <div>
                  <label className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">严重级别</label>
                  <Dropdown
                    value={newSeverity}
                    onChange={(v) => setNewSeverity(v)}
                    options={SEVERITY_OPTIONS}
                    triggerClassName="mt-1"
                  />
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-ink-border">
                  <button
                    type="button"
                    onClick={handleCreate}
                    disabled={creating}
                    className={cn(
                      "flex items-center gap-2 px-4 py-2 font-mono text-xs uppercase tracking-wider transition-colors",
                      creating
                        ? "bg-ink-base border border-ink-border text-bone-faint cursor-not-allowed"
                        : "bg-lime/20 border border-lime/50 text-lime hover:bg-lime/30",
                    )}
                  >
                    {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    {creating ? "创建中..." : "创建提醒"}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowCreate(false); resetCreateForm(); }}
                    disabled={creating}
                    className="flex items-center gap-2 px-4 py-2 font-mono text-xs uppercase tracking-wider text-bone-muted border border-ink-border bg-ink-base hover:text-bone transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    取消
                  </button>
                </div>
              </div>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 错误 */}
      {error && <ErrorBox message={error} />}

      {/* 列表 */}
      {loading ? (
        <Loading />
      ) : announcements.length === 0 ? (
        <Card className="p-8 text-center">
          <Megaphone className="w-6 h-6 text-bone-faint mx-auto mb-2" />
          <p className="font-mono text-xs text-bone-faint">// 暂无站点提醒，点击"新建提醒"创建第一条</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {announcements.map((a) => {
            const isEditing = editingId === a.id;
            const badge = SEVERITY_BADGE[a.severity];
            return (
              <Card key={a.id} className={cn("p-4", !a.isActive && "opacity-60")}>
                {isEditing ? (
                  /* ===== 行内编辑模式 ===== */
                  <div className="space-y-3">
                    <div>
                      <label className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">标题</label>
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        maxLength={120}
                        className="w-full mt-1 px-3 py-2 bg-ink-base border border-ink-border font-mono text-xs text-bone focus:outline-none focus:border-lime/50"
                      />
                    </div>
                    <div>
                      <label className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">内容</label>
                      <textarea
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        className="w-full mt-1 p-3 bg-ink-base border border-ink-border font-mono text-xs text-bone focus:outline-none focus:border-lime/50 resize-y min-h-24"
                      />
                    </div>
                    <div>
                      <label className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">严重级别</label>
                      <Dropdown
                        value={editSeverity}
                        onChange={(v) => setEditSeverity(v)}
                        options={SEVERITY_OPTIONS}
                        triggerClassName="mt-1"
                      />
                    </div>
                    <div className="flex items-center gap-2 pt-2 border-t border-ink-border">
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(a.id)}
                        disabled={editSaving}
                        className={cn(
                          "flex items-center gap-2 px-4 py-2 font-mono text-xs uppercase tracking-wider transition-colors",
                          editSaving
                            ? "bg-ink-base border border-ink-border text-bone-faint cursor-not-allowed"
                            : "bg-lime/20 border border-lime/50 text-lime hover:bg-lime/30",
                        )}
                      >
                        {editSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                        {editSaving ? "保存中..." : "保存"}
                      </button>
                      <button
                        type="button"
                        onClick={cancelEdit}
                        disabled={editSaving}
                        className="flex items-center gap-2 px-4 py-2 font-mono text-xs uppercase tracking-wider text-bone-muted border border-ink-border bg-ink-base hover:text-bone transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                        取消
                      </button>
                    </div>
                  </div>
                ) : (
                  /* ===== 展示模式 ===== */
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-2 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <span className={cn(
                          "font-mono text-[10px] px-1.5 py-0.5 rounded border",
                          badge.bg, badge.text, badge.border,
                        )}>
                          {badge.label}
                        </span>
                        <h3 className="font-display font-bold text-sm text-bone break-all">
                          {a.title}
                        </h3>
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        {/* 启用/停用切换 */}
                        <button
                          type="button"
                          onClick={() => handleToggleActive(a)}
                          disabled={togglingId === a.id}
                          title={a.isActive ? "点击停用" : "点击启用"}
                          className={cn(
                            "flex items-center gap-1 px-2 py-1 font-mono text-[10px] uppercase tracking-wider border transition-colors disabled:opacity-60",
                            a.isActive
                              ? "text-lime border-lime/40 bg-lime/10 hover:bg-lime/20"
                              : "text-bone-faint border-ink-border bg-ink-base hover:text-bone-muted",
                          )}
                        >
                          {togglingId === a.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : a.isActive ? (
                            <ToggleRight className="w-3.5 h-3.5" />
                          ) : (
                            <ToggleLeft className="w-3.5 h-3.5" />
                          )}
                          {a.isActive ? "启用中" : "已停用"}
                        </button>
                        {/* 编辑 */}
                        <button
                          type="button"
                          onClick={() => startEdit(a)}
                          title="编辑"
                          className="flex items-center gap-1 px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-bone-muted border border-ink-border bg-ink-base hover:text-bone hover:border-white/20 transition-colors"
                        >
                          <Pencil className="w-3 h-3" />
                          编辑
                        </button>
                        {/* 删除 */}
                        <button
                          type="button"
                          onClick={() => handleDelete(a)}
                          disabled={deletingId === a.id}
                          title="删除"
                          className="flex items-center gap-1 px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-magenta border border-magenta/30 bg-magenta/5 hover:bg-magenta/15 transition-colors disabled:opacity-60"
                        >
                          {deletingId === a.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3 h-3" />
                          )}
                          删除
                        </button>
                      </div>
                    </div>
                    {/* 内容 */}
                    <div className="font-mono text-xs text-bone-muted whitespace-pre-wrap break-words mb-3">
                      {a.content}
                    </div>
                    {/* 元信息 */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[10px] text-bone-faint pt-2 border-t border-ink-border">
                      <span>ID: <span className="text-bone-muted">{a.id}</span></span>
                      <span>创建者: <span className="text-bone-muted">{a.createdBy || "-"}</span></span>
                      <span>创建: <span className="text-bone-muted">{formatDateTime(a.createdAt)}</span></span>
                      <span>更新: <span className="text-bone-muted">{formatDateTime(a.updatedAt)}</span></span>
                      <span className={a.isActive ? "text-lime" : "text-bone-faint"}>
                        {a.isActive ? "● 启用" : "○ 停用"}
                      </span>
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============ 题解审核面板 ============
type ReviewStatus = "pending" | "approved" | "rejected";

interface ReviewSolution {
  id: string;
  problemId: number;
  problemTitle: string;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  title: string;
  content: string;
  language: string | null;
  reviewStatus: ReviewStatus;
  reviewReason: string | null;
  reviewedAt: number | null;
  isHidden: boolean;
  likeCount: number;
  viewCount: number;
  createdAt: number;
}

function SolutionReviewPanel() {
  const { alert, confirm } = useModal();
  const [status, setStatus] = useState<ReviewStatus>("pending");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: ReviewSolution[]; total: number }>({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // 展开查看内容的题解 id
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // 操作进行中的题解 id（防止重复点击）
  const [actingId, setActingId] = useState<string | null>(null);
  const pageSize = 10;

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminListSolutionsForReview({ status, page, pageSize });
      setData({ items: res.items as ReviewSolution[], total: res.total });
      setExpandedId(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [status, page]);

  const handleApprove = async (s: ReviewSolution) => {
    const ok = await confirm({
      title: "通过题解审核",
      message: `确认通过「${s.title || "无标题"}」？通过后将对所有用户公开显示。`,
      confirmText: "通过",
      variant: "info",
    });
    if (!ok) return;
    setActingId(s.id);
    try {
      await api.adminReviewSolution(s.id, "approve");
      await load();
    } catch (e) {
      await alert({ message: `审核失败：${(e as Error).message}`, variant: "danger" });
    } finally {
      setActingId(null);
    }
  };

  const handleReject = async (s: ReviewSolution) => {
    // 用 window.prompt 收集拒绝原因（简单方案，避免再写一个 modal）
    const reason = window.prompt("请输入拒绝原因（可选，将展示给作者）：", "");
    if (reason === null) return; // 用户取消
    setActingId(s.id);
    try {
      await api.adminReviewSolution(s.id, "reject", reason || undefined);
      await load();
    } catch (e) {
      await alert({ message: `审核失败：${(e as Error).message}`, variant: "danger" });
    } finally {
      setActingId(null);
    }
  };

  const handleReset = async (s: ReviewSolution) => {
    const ok = await confirm({
      title: "重置审核状态",
      message: `确认将「${s.title || "无标题"}」重置为待审核？`,
      confirmText: "重置",
      variant: "warning",
    });
    if (!ok) return;
    setActingId(s.id);
    try {
      await api.adminResetSolutionReview(s.id);
      await load();
    } catch (e) {
      await alert({ message: `重置失败：${(e as Error).message}`, variant: "danger" });
    } finally {
      setActingId(null);
    }
  };

  const statusTabs: { id: ReviewStatus; label: string }[] = [
    { id: "pending", label: "待审核" },
    { id: "approved", label: "已通过" },
    { id: "rejected", label: "已拒绝" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="font-display text-xl text-bone flex items-center gap-2">
          <ClipboardCheck className="w-5 h-5 text-lime" />
          题解审核
        </h2>
        <div className="flex items-center gap-1">
          {statusTabs.map((t) => (
            <button
              key={t.id}
              onClick={() => { setStatus(t.id); setPage(1); }}
              className={cn(
                "px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider border transition-colors",
                status === t.id
                  ? "border-lime/40 bg-lime/10 text-lime"
                  : "border-ink-border text-bone-muted hover:border-lime/30 hover:text-bone",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-5 h-5 text-lime animate-spin" />
        </div>
      ) : error ? (
        <Card className="p-4 border-status-wa/40">
          <p className="font-mono text-xs text-status-wa">ERROR: {error}</p>
        </Card>
      ) : data.items.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="font-mono text-xs text-bone-muted">暂无{statusTabs.find((t) => t.id === status)?.label}题解</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {data.items.map((s) => {
            const expanded = expandedId === s.id;
            return (
              <Card key={s.id} className="p-4">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="font-mono text-xs text-bone">
                        {s.title || <span className="text-bone-faint italic">无标题</span>}
                      </span>
                      {s.language && (
                        <span className="px-1 py-0.5 bg-aqua/10 border border-aqua/30 text-aqua font-mono text-[9px] uppercase">
                          {s.language}
                        </span>
                      )}
                      {s.isHidden && (
                        <span className="px-1 py-0.5 bg-status-wa/15 border border-status-wa/40 text-status-wa font-mono text-[9px] uppercase">
                          已隐藏
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap font-mono text-[10px] text-bone-faint">
                      <Link to={`/problems/${s.problemId}`} className="hover:text-lime">
                        #{s.problemId} {s.problemTitle}
                      </Link>
                      <span>·</span>
                      <Link to={`/user/${s.authorName}`} className="hover:text-bone">
                        {s.authorName}
                      </Link>
                      <span>·</span>
                      <span>{formatDateTime(s.createdAt)}</span>
                      <span>·</span>
                      <span>👍 {s.likeCount}</span>
                      <span>·</span>
                      <span>👁 {s.viewCount}</span>
                    </div>
                    {s.reviewStatus === "rejected" && s.reviewReason && (
                      <div className="mt-2 p-2 border border-status-wa/30 bg-status-wa/5 font-mono text-[10px] text-status-wa">
                        拒绝原因：{s.reviewReason}
                      </div>
                    )}
                  </div>
                  {/* 操作按钮 */}
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setExpandedId(expanded ? null : s.id)}
                      className="px-2 py-1 font-mono text-[10px] uppercase border border-ink-border text-bone-muted hover:text-bone hover:border-bone/40 transition-colors"
                    >
                      {expanded ? "收起" : "查看内容"}
                    </button>
                    {s.reviewStatus === "pending" && (
                      <>
                        <button
                          onClick={() => handleApprove(s)}
                          disabled={actingId === s.id}
                          className="inline-flex items-center gap-1 px-2 py-1 font-mono text-[10px] uppercase border border-lime/40 bg-lime/10 text-lime hover:bg-lime/20 transition-colors disabled:opacity-50"
                        >
                          {actingId === s.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <ThumbsUp className="w-3 h-3" />}
                          通过
                        </button>
                        <button
                          onClick={() => handleReject(s)}
                          disabled={actingId === s.id}
                          className="inline-flex items-center gap-1 px-2 py-1 font-mono text-[10px] uppercase border border-status-wa/40 bg-status-wa/10 text-status-wa hover:bg-status-wa/20 transition-colors disabled:opacity-50"
                        >
                          <ThumbsDown className="w-3 h-3" />
                          拒绝
                        </button>
                      </>
                    )}
                    {s.reviewStatus !== "pending" && (
                      <button
                        onClick={() => handleReset(s)}
                        disabled={actingId === s.id}
                        className="inline-flex items-center gap-1 px-2 py-1 font-mono text-[10px] uppercase border border-ink-border text-bone-muted hover:text-bone hover:border-bone/40 transition-colors disabled:opacity-50"
                      >
                        {actingId === s.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                        重置为待审核
                      </button>
                    )}
                  </div>
                </div>
                {expanded && (
                  <div className="mt-3 pt-3 border-t border-ink-border">
                    <pre className="font-mono text-[11px] text-bone-muted whitespace-pre-wrap break-words max-h-96 overflow-y-auto">
                      {s.content}
                    </pre>
                  </div>
                )}
              </Card>
            );
          })}
          <Pagination
            page={page}
            totalPages={Math.max(1, Math.ceil(data.total / pageSize))}
            onPageChange={(p) => setPage(p)}
            label={`共 ${data.total} 项`}
          />
        </div>
      )}
    </div>
  );
}
