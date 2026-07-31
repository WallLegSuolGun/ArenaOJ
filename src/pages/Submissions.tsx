import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  History, Search, X, Filter, Code2, Clock, HardDrive,
  CheckCircle2, XCircle, AlertCircle, Loader2, Eye, RotateCw,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import type { Submission, SubmissionStatus, Language } from "@/types";
import { Card } from "@/components/ui/Card";
import { cn, formatDateTime, timeAgo } from "@/lib/utils";
import Pagination from "@/components/ui/Pagination";
import { useModal } from "@/components/ui/Modal";

const PAGE_SIZE = 30;

const STATUS_OPTIONS: { value: SubmissionStatus | "all"; label: string; color: string }[] = [
  { value: "all", label: "全部", color: "text-bone" },
  { value: "AC", label: "AC", color: "text-status-ac" },
  { value: "WA", label: "WA", color: "text-status-wa" },
  { value: "TLE", label: "TLE", color: "text-status-tle" },
  { value: "MLE", label: "MLE", color: "text-status-mle" },
  { value: "RE", label: "RE", color: "text-status-re" },
  { value: "CE", label: "CE", color: "text-status-ce" },
  { value: "Pending", label: "Pending", color: "text-bone-muted" },
  { value: "Judging", label: "Judging", color: "text-aqua" },
];

const LANGUAGE_OPTIONS: { value: Language | "all"; label: string }[] = [
  { value: "all", label: "全部语言" },
  { value: "C++", label: "C++" },
  { value: "Python", label: "Python" },
  { value: "Java", label: "Java" },
  { value: "JavaScript", label: "JavaScript" },
];

const STATUS_COLOR: Record<SubmissionStatus, string> = {
  AC: "text-status-ac border-status-ac/40 bg-status-ac/10",
  WA: "text-status-wa border-status-wa/40 bg-status-wa/10",
  TLE: "text-status-tle border-status-tle/40 bg-status-tle/10",
  MLE: "text-status-mle border-status-mle/40 bg-status-mle/10",
  RE: "text-status-re border-status-re/40 bg-status-re/10",
  CE: "text-status-ce border-status-ce/40 bg-status-ce/10",
  Pending: "text-bone-muted border-ink-border bg-ink-base",
  Judging: "text-aqua border-aqua/40 bg-aqua/10",
};

export default function Submissions() {
  const { currentUser } = useAppStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const modal = useModal();

  // 从 URL 读取初始过滤参数（支持从其他页面跳转携带过滤条件）
  const [page, setPage] = useState(() => Number(searchParams.get("page") ?? 1) || 1);
  const [statusFilter, setStatusFilter] = useState<SubmissionStatus | "all">(
    (searchParams.get("status") as SubmissionStatus) ?? "all",
  );
  const [languageFilter, setLanguageFilter] = useState<Language | "all">(
    (searchParams.get("language") as Language) ?? "all",
  );
  const [usernameInput, setUsernameInput] = useState(searchParams.get("username") ?? "");
  const [usernameQuery, setUsernameQuery] = useState(searchParams.get("username") ?? "");
  const [problemIdInput, setProblemIdInput] = useState(searchParams.get("problemId") ?? "");
  const [problemIdQuery, setProblemIdQuery] = useState<number | undefined>(
    searchParams.get("problemId") ? Number(searchParams.get("problemId")) : undefined,
  );

  const [items, setItems] = useState<Submission[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // 详情抽屉：点击某行查看代码
  const [detail, setDetail] = useState<{ sub: Submission; loading: boolean; error?: string } | null>(null);

  const isAdmin = currentUser?.role === "admin" || currentUser?.role === "problem_setter";

  // 同步过滤条件到 URL（方便分享/书签）
  useEffect(() => {
    const next = new URLSearchParams();
    if (page > 1) next.set("page", String(page));
    if (statusFilter !== "all") next.set("status", statusFilter);
    if (languageFilter !== "all") next.set("language", languageFilter);
    if (usernameQuery) next.set("username", usernameQuery);
    if (problemIdQuery) next.set("problemId", String(problemIdQuery));
    setSearchParams(next, { replace: true });
  }, [page, statusFilter, languageFilter, usernameQuery, problemIdQuery, setSearchParams]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.getSubmissionsPaged({
          page,
          pageSize: PAGE_SIZE,
          status: statusFilter === "all" ? undefined : statusFilter,
          language: languageFilter === "all" ? undefined : languageFilter,
          username: usernameQuery || undefined,
          problemId: problemIdQuery,
        });
        setItems(res.items);
        setTotal(res.total);
        setTotalPages(res.totalPages);
      } catch (e) {
        setError((e as Error).message);
        setItems([]);
        setTotal(0);
        setTotalPages(1);
      } finally {
        setLoading(false);
      }
    })();
  }, [page, statusFilter, languageFilter, usernameQuery, problemIdQuery]);

  // 过滤条件变化时回到第 1 页
  useEffect(() => {
    setPage(1);
  }, [statusFilter, languageFilter, usernameQuery, problemIdQuery]);

  // 用户名输入 debounce 300ms
  useEffect(() => {
    const t = setTimeout(() => {
      setUsernameQuery(usernameInput.trim());
    }, 300);
    return () => clearTimeout(t);
  }, [usernameInput]);

  // 题号输入 debounce 300ms
  useEffect(() => {
    const t = setTimeout(() => {
      const n = Number(problemIdInput);
      setProblemIdQuery(problemIdInput && Number.isFinite(n) && n > 0 ? n : undefined);
    }, 300);
    return () => clearTimeout(t);
  }, [problemIdInput]);

  const handleReset = () => {
    setStatusFilter("all");
    setLanguageFilter("all");
    setUsernameInput("");
    setProblemIdInput("");
  };

  const hasFilter =
    statusFilter !== "all" ||
    languageFilter !== "all" ||
    !!usernameQuery ||
    !!problemIdQuery;

  const safePage = Math.min(page, totalPages);

  // 查看某条提交的详情（代码）
  const handleViewDetail = async (sub: Submission) => {
    setDetail({ sub, loading: true });
    try {
      const full = await api.getSubmission(sub.id);
      setDetail({ sub: full, loading: false });
    } catch (e) {
      setDetail({ sub, loading: false, error: (e as Error).message });
    }
  };

  // 管理员：重测单条提交（状态置为 Pending，worker 会自动重新判题）
  const [rejudgingId, setRejudgingId] = useState<string | null>(null);
  const handleRejudge = async (sub: Submission) => {
    if (!isAdmin) return;
    const ok = await modal.confirm({
      title: "重测提交",
      message: `确认重测提交 ${sub.id}？该提交状态将被重置为 Pending。`,
      variant: "warning",
      confirmText: "重测",
    });
    if (!ok) return;
    setRejudgingId(sub.id);
    try {
      await api.adminRejudgeSubmission(sub.id);
      // 关闭抽屉并刷新列表
      setDetail(null);
      // 立即触发列表刷新
      const res = await api.getSubmissionsPaged({
        page,
        pageSize: PAGE_SIZE,
        status: statusFilter === "all" ? undefined : statusFilter,
        language: languageFilter === "all" ? undefined : languageFilter,
        username: usernameQuery || undefined,
        problemId: problemIdQuery,
      });
      setItems(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (e) {
      await modal.alert({ message: `重测失败：${(e as Error).message}`, variant: "danger" });
    } finally {
      setRejudgingId(null);
    }
  };

  // 管理员：批量重测（按当前过滤条件）
  const [batchRejudging, setBatchRejudging] = useState(false);
  const handleBatchRejudge = async () => {
    if (!isAdmin) return;
    const filterDesc = [
      problemIdQuery ? `题号 ${problemIdQuery}` : "",
      usernameQuery ? `用户 ${usernameQuery}` : "",
      statusFilter !== "all" ? `状态 ${statusFilter}` : "",
      languageFilter !== "all" ? `语言 ${languageFilter}` : "",
    ].filter(Boolean).join("、") || "全部（最多 1000 条）";
    const ok = await modal.confirm({
      title: "批量重测",
      message: `确认按条件批量重测？\n过滤条件：${filterDesc}\n\n这将会重置最多 1000 条匹配的提交状态为 Pending。`,
      variant: "danger",
      confirmText: "批量重测",
    });
    if (!ok) return;
    setBatchRejudging(true);
    try {
      const res = await api.adminRejudgeBatch({
        problemId: problemIdQuery,
        status: statusFilter === "all" ? undefined : statusFilter,
        language: languageFilter === "all" ? undefined : languageFilter,
      });
      await modal.alert({ message: `已重置 ${res.affected} 条提交为 Pending，judge-worker 将自动重新判题`, variant: "success" });
      // 刷新列表
      const list = await api.getSubmissionsPaged({
        page,
        pageSize: PAGE_SIZE,
        status: statusFilter === "all" ? undefined : statusFilter,
        language: languageFilter === "all" ? undefined : languageFilter,
        username: usernameQuery || undefined,
        problemId: problemIdQuery,
      });
      setItems(list.items);
      setTotal(list.total);
      setTotalPages(list.totalPages);
    } catch (e) {
      await modal.alert({ message: `批量重测失败：${(e as Error).message}`, variant: "danger" });
    } finally {
      setBatchRejudging(false);
    }
  };

  return (
    <div className="container mx-auto max-w-7xl px-4 lg:px-6 py-8">
      {/* 头部 */}
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-3">
          <History className="w-4 h-4 text-lime" />
          <span className="font-mono text-xs uppercase tracking-ultra-wide text-bone-muted">
            SUBMISSIONS / 提交记录
          </span>
        </div>
        <h1 className="font-display font-bold text-4xl md:text-5xl text-bone mb-2">
          提交<span className="text-lime text-glow-lime">记录</span>
        </h1>
        <p className="font-mono text-sm text-bone-faint">
          // {total} RECORDS{isAdmin ? " · ADMIN VIEW (可见全部)" : currentUser ? " · 可见自己的 + 公开提交" : " · 仅公开提交"}
        </p>
      </div>

      {/* 过滤栏 */}
      <Card className="p-4 mb-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* 用户名过滤 */}
          <div>
            <label className="font-mono text-[10px] uppercase tracking-wider text-bone-faint mb-1 block">
              用户名
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-bone-faint pointer-events-none" />
              <input
                type="text"
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="用户名..."
                className="w-full bg-ink-base border border-ink-border pl-9 pr-3 py-2 font-mono text-xs text-bone placeholder:text-bone-faint focus:outline-none focus:border-lime/40 transition-colors"
              />
              {usernameInput && (
                <button
                  onClick={() => setUsernameInput("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-bone-faint hover:text-bone"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* 题号过滤 */}
          <div>
            <label className="font-mono text-[10px] uppercase tracking-wider text-bone-faint mb-1 block">
              题目编号
            </label>
            <div className="relative">
              <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-bone-faint pointer-events-none" />
              <input
                type="number"
                value={problemIdInput}
                onChange={(e) => setProblemIdInput(e.target.value)}
                placeholder="题号..."
                className="w-full bg-ink-base border border-ink-border pl-9 pr-3 py-2 font-mono text-xs text-bone placeholder:text-bone-faint focus:outline-none focus:border-lime/40 transition-colors"
              />
              {problemIdInput && (
                <button
                  onClick={() => setProblemIdInput("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-bone-faint hover:text-bone"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* 状态过滤 */}
          <div>
            <label className="font-mono text-[10px] uppercase tracking-wider text-bone-faint mb-1 block">
              状态
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as SubmissionStatus | "all")}
              className="w-full bg-ink-base border border-ink-border px-3 py-2 font-mono text-xs text-bone focus:outline-none focus:border-lime/40 transition-colors"
            >
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          {/* 语言过滤 */}
          <div>
            <label className="font-mono text-[10px] uppercase tracking-wider text-bone-faint mb-1 block">
              语言
            </label>
            <select
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value as Language | "all")}
              className="w-full bg-ink-base border border-ink-border px-3 py-2 font-mono text-xs text-bone focus:outline-none focus:border-lime/40 transition-colors"
            >
              {LANGUAGE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3 flex justify-end gap-3 flex-wrap">
          {isAdmin && items.length > 0 && (
            <button
              onClick={handleBatchRejudge}
              disabled={batchRejudging}
              title="按当前过滤条件批量重测（最多 1000 条）"
              className="font-mono text-[10px] uppercase tracking-wider text-bone-faint hover:text-flame transition-colors flex items-center gap-1 disabled:opacity-50"
            >
              <RotateCw className={cn("w-3 h-3", batchRejudging && "animate-spin")} />
              {batchRejudging ? "重测中..." : "批量重测"}
            </button>
          )}
          {hasFilter && (
            <button
              onClick={handleReset}
              className="font-mono text-[10px] uppercase tracking-wider text-bone-faint hover:text-magenta transition-colors flex items-center gap-1"
            >
              <X className="w-3 h-3" />
              清除筛选
            </button>
          )}
        </div>
      </Card>

      {/* 提交列表 */}
      <Card className="overflow-hidden">
        {error ? (
          <div className="p-6 text-center text-magenta font-mono text-sm">// {error}</div>
        ) : loading ? (
          <div className="space-y-1">
            {[...Array(10)].map((_, i) => (
              <div key={i} className="h-12 bg-ink-elevated animate-pulse border-b border-ink-border" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center">
            <Code2 className="w-8 h-8 text-bone-faint mx-auto mb-3" />
            <p className="font-mono text-sm text-bone-faint">
              // 暂无提交记录
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[760px]">
              <thead>
                <tr className="border-b border-ink-border bg-ink-panel/60">
                  <th className="text-left px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint w-24">提交 ID</th>
                  <th className="text-left px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint">题目</th>
                  <th className="text-left px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint">用户</th>
                  <th className="text-left px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint w-24">语言</th>
                  <th className="text-left px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint w-24">状态</th>
                  <th className="text-right px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint w-24 hidden md:table-cell">用时</th>
                  <th className="text-right px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint w-24 hidden md:table-cell">内存</th>
                  <th className="text-right px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint w-32 hidden lg:table-cell">提交时间</th>
                  <th className="text-right px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint w-16"></th>
                </tr>
              </thead>
              <tbody>
                {items.map((s, i) => (
                  <SubmissionRow
                    key={s.id}
                    sub={s}
                    index={i}
                    onViewDetail={() => handleViewDetail(s)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && !loading && (
          <div className="px-4 py-3 border-t border-ink-border">
            <Pagination
              page={safePage}
              totalPages={totalPages}
              onPageChange={setPage}
              label={`共 ${total} 条 · 第 ${safePage} / ${totalPages} 页`}
            />
          </div>
        )}
      </Card>

      {/* 详情抽屉 */}
      {detail && (
        <SubmissionDetailDrawer
          state={detail}
          onClose={() => setDetail(null)}
          canRejudge={isAdmin}
          rejudging={rejudgingId === detail.sub.id}
          onRejudge={() => handleRejudge(detail.sub)}
        />
      )}
    </div>
  );
}

function SubmissionRow({
  sub,
  index,
  onViewDetail,
}: {
  sub: Submission;
  index: number;
  onViewDetail: () => void;
}) {
  return (
    <motion.tr
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: Math.min(index * 0.02, 0.4) }}
      className="border-b border-ink-border/50 hover:bg-lime/5 transition-colors"
    >
      <td className="px-4 py-3">
        <span className="font-mono text-[11px] text-bone-faint">
          #{sub.id.slice(-8)}
        </span>
      </td>
      <td className="px-4 py-3">
        <Link
          to={`/problems/${sub.problemId}`}
          className="font-mono text-xs text-bone hover:text-lime transition-colors"
        >
          #{sub.problemId.toString().padStart(4, "0")}
        </Link>
      </td>
      <td className="px-4 py-3">
        <Link
          to={`/profile/${sub.username}`}
          className="font-mono text-xs text-bone hover:text-lime transition-colors"
        >
          {sub.username}
        </Link>
      </td>
      <td className="px-4 py-3">
        <span className="font-mono text-[11px] text-bone-muted">{sub.language}</span>
      </td>
      <td className="px-4 py-3">
        <StatusBadge status={sub.status} passed={sub.passedCases} total={sub.totalCases} />
      </td>
      <td className="px-4 py-3 text-right hidden md:table-cell">
        <span className="font-mono text-[11px] text-bone-muted flex items-center justify-end gap-1">
          <Clock className="w-3 h-3 text-bone-faint" />
          {sub.time > 0 ? `${sub.time}ms` : "—"}
        </span>
      </td>
      <td className="px-4 py-3 text-right hidden md:table-cell">
        <span className="font-mono text-[11px] text-bone-muted flex items-center justify-end gap-1">
          <HardDrive className="w-3 h-3 text-bone-faint" />
          {sub.memory > 0 ? `${(sub.memory / 1024).toFixed(2)}MB` : "—"}
        </span>
      </td>
      <td className="px-4 py-3 text-right hidden lg:table-cell">
        <span className="font-mono text-[11px] text-bone-faint" title={formatDateTime(sub.createdAt)}>
          {timeAgo(sub.createdAt)}
        </span>
      </td>
      <td className="px-4 py-3 text-right">
        <button
          onClick={onViewDetail}
          title="查看详情"
          className="p-1.5 text-bone-faint hover:text-lime hover:bg-lime/10 transition-colors"
        >
          <Eye className="w-3.5 h-3.5" />
        </button>
      </td>
    </motion.tr>
  );
}

function StatusBadge({ status, passed, total }: { status: SubmissionStatus; passed: number; total: number }) {
  const icons: Record<SubmissionStatus, typeof CheckCircle2> = {
    AC: CheckCircle2,
    WA: XCircle,
    TLE: Clock,
    MLE: HardDrive,
    RE: AlertCircle,
    CE: AlertCircle,
    Pending: Loader2,
    Judging: Loader2,
  };
  const Icon = icons[status];
  const animated = status === "Pending" || status === "Judging";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider border",
        STATUS_COLOR[status],
      )}
    >
      <Icon className={cn("w-3 h-3", animated && "animate-spin")} />
      {status}
      {total > 0 && (
        <span className="opacity-60 ml-0.5">
          {passed}/{total}
        </span>
      )}
    </span>
  );
}

// 详情侧边抽屉：显示代码、错误信息
function SubmissionDetailDrawer({
  state,
  onClose,
  canRejudge,
  rejudging,
  onRejudge,
}: {
  state: { sub: Submission; loading: boolean; error?: string };
  onClose: () => void;
  canRejudge?: boolean;
  rejudging?: boolean;
  onRejudge?: () => void;
}) {
  const { sub, loading, error } = state;
  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-stretch justify-end"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-ink-panel border-l border-ink-border h-full overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 头部 */}
        <div className="sticky top-0 bg-ink-panel border-b border-ink-border px-5 py-3 flex items-center justify-between z-10">
          <div className="flex items-center gap-3 min-w-0">
            <Code2 className="w-4 h-4 text-lime flex-shrink-0" />
            <span className="font-display font-bold text-sm text-bone truncate">
              提交详情 · {sub.id}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {canRejudge && (
              <button
                onClick={onRejudge}
                disabled={rejudging}
                title="重测此提交"
                className="px-2 py-1 font-mono text-[10px] uppercase tracking-wider border border-flame/40 text-flame hover:bg-flame/10 transition-colors flex items-center gap-1 disabled:opacity-50"
              >
                <RotateCw className={cn("w-3 h-3", rejudging && "animate-spin")} />
                {rejudging ? "重测中" : "重测"}
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 text-bone-faint hover:text-bone hover:bg-white/5 transition-colors"
              aria-label="关闭"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 元信息 */}
        <div className="px-5 py-4 border-b border-ink-border grid grid-cols-2 sm:grid-cols-4 gap-3">
          <DetailItem label="题目">
            <Link to={`/problems/${sub.problemId}`} className="text-lime hover:underline">
              #{sub.problemId.toString().padStart(4, "0")}
            </Link>
          </DetailItem>
          <DetailItem label="用户">
            <Link to={`/profile/${sub.username}`} className="text-lime hover:underline">
              {sub.username}
            </Link>
          </DetailItem>
          <DetailItem label="语言">{sub.language}</DetailItem>
          <DetailItem label="状态">
            <StatusBadge status={sub.status} passed={sub.passedCases} total={sub.totalCases} />
          </DetailItem>
          <DetailItem label="用时">{sub.time > 0 ? `${sub.time}ms` : "—"}</DetailItem>
          <DetailItem label="内存">{sub.memory > 0 ? `${(sub.memory / 1024).toFixed(2)}MB` : "—"}</DetailItem>
          <DetailItem label="测试点">
            {sub.totalCases > 0 ? `${sub.passedCases} / ${sub.totalCases}` : "—"}
          </DetailItem>
          <DetailItem label="提交时间">{formatDateTime(sub.createdAt)}</DetailItem>
        </div>

        {/* 代码区 */}
        <div className="px-5 py-4">
          <div className="font-mono text-[10px] uppercase tracking-wider text-bone-faint mb-2">
            ▸ SOURCE CODE
          </div>
          {loading ? (
            <div className="py-8 text-center">
              <Loader2 className="w-5 h-5 text-lime animate-spin mx-auto" />
            </div>
          ) : error ? (
            <div className="p-4 bg-flame/5 border border-flame/30 text-flame font-mono text-xs">
              // {error}
            </div>
          ) : sub.code ? (
            <pre className="bg-ink-base border border-ink-border p-4 overflow-x-auto font-mono text-xs text-bone leading-relaxed">
              <code>{sub.code}</code>
            </pre>
          ) : (
            <div className="p-4 bg-ink-base border border-ink-border text-bone-faint font-mono text-xs">
              // 该提交未公开，无法查看代码
            </div>
          )}

          {/* 错误信息 */}
          {sub.errorMessage && (
            <div className="mt-4">
              <div className="font-mono text-[10px] uppercase tracking-wider text-flame mb-2">
                ▸ ERROR MESSAGE
              </div>
              <pre className="bg-flame/5 border border-flame/30 p-3 overflow-x-auto font-mono text-xs text-flame leading-relaxed">
                <code>{sub.errorMessage}</code>
              </pre>
            </div>
          )}

          {/* 测试点详情：每个测试点的耗时/内存/状态 */}
          {sub.casesDetail && sub.casesDetail.length > 0 && (
            <div className="mt-4">
              <div className="font-mono text-[10px] uppercase tracking-wider text-bone-faint mb-2">
                ▸ TEST CASES ({sub.casesDetail.length})
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
                {sub.casesDetail.map((c) => (
                  <CaseDetailCard key={c.index} detail={c} />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// 单个测试点详情卡片
function CaseDetailCard({ detail }: { detail: import("@/types").JudgeCaseDetail }) {
  const cfg = CASE_STATUS_CFG[detail.status];
  const Icon = cfg.icon;
  return (
    <div className={cn("border p-2 flex flex-col gap-1", cfg.boxClass)}>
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

// 测试点状态样式配置
const CASE_STATUS_CFG: Record<
  import("@/types").JudgeCaseDetail["status"],
  { icon: typeof CheckCircle2; boxClass: string; textClass: string }
> = {
  AC: { icon: CheckCircle2, boxClass: "border-status-ac/40 bg-status-ac/5", textClass: "text-status-ac" },
  WA: { icon: XCircle, boxClass: "border-status-wa/40 bg-status-wa/5", textClass: "text-status-wa" },
  TLE: { icon: Clock, boxClass: "border-status-tle/40 bg-status-tle/5", textClass: "text-status-tle" },
  MLE: { icon: HardDrive, boxClass: "border-status-mle/40 bg-status-mle/5", textClass: "text-status-mle" },
  RE: { icon: AlertCircle, boxClass: "border-status-re/40 bg-status-re/5", textClass: "text-status-re" },
  SKIPPED: { icon: Eye, boxClass: "border-ink-border bg-ink-base", textClass: "text-bone-faint" },
};

function DetailItem({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="font-mono text-[9px] uppercase tracking-wider text-bone-faint mb-0.5">
        {label}
      </div>
      <div className="font-mono text-xs text-bone">{children}</div>
    </div>
  );
}
