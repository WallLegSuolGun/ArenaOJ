import { useCallback, useEffect, useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowLeft, ChevronRight, Clock, Users, Swords, Trophy,
  ListChecks, BarChart3, User as UserIcon, Loader2, Check,
  AlertTriangle, Shield, RefreshCw,
} from "lucide-react";
import { api } from "@/lib/api";
import { useContestFocusTracking } from "@/lib/useContestFocusTracking";
import { useAppStore } from "@/store/useAppStore";
import type { Contest, ContestStanding, Problem, CheatingAlert, CheatingStats } from "@/types";
import { Card, SectionTitle } from "@/components/ui/Card";
import { Button, ButtonLink } from "@/components/ui/Button";
import { DifficultyTag } from "@/components/ui/Tags";
import Countdown from "@/components/ui/Countdown";
import Avatar from "@/components/ui/Avatar";
import { cn, formatDateTime } from "@/lib/utils";
import Pagination from "@/components/ui/Pagination";
import { useModal } from "@/components/ui/Modal";

type Tab = "problems" | "standings" | "anticheat";

export default function ContestDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const contestId = Number(id);
  const [contest, setContest] = useState<Contest | null>(null);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [standingsTotal, setStandingsTotal] = useState(0);
  const [tab, setTab] = useState<Tab>("problems");
  const [loading, setLoading] = useState(true);
  const { currentUser } = useAppStore();
  const modal = useModal();
  // 报名状态
  const [registering, setRegistering] = useState(false);
  const [registered, setRegistered] = useState(false);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const c = await api.getContest(contestId);
        setContest(c);
        // 从后端响应中同步报名状态
        setRegistered(!!c.isRegistered);
        const problemsData = await Promise.all(c.problemIds.map((pid) => api.getProblem(pid)));
        setProblems(problemsData);
        // 仅获取总数（第 1 页 pageSize=1）
        const st = await api.getContestStandingsPaged(contestId, { page: 1, pageSize: 1 });
        setStandingsTotal(st.totalAll);
      } finally {
        setLoading(false);
      }
    })();
  }, [contestId]);

  // 防作弊：窗口失焦监控（仅比赛进行中、已报名、且管理员未关闭防作弊时启用）
  const anticheatEnabled = contest?.anticheatEnabled !== false;
  const focusTracking = useContestFocusTracking({
    contestId,
    enabled: !!contest && contest.status === "ongoing" && registered && anticheatEnabled,
  });

  // 防作弊被关闭时，若当前停留在防作弊标签则切回题目集
  useEffect(() => {
    if (!anticheatEnabled && tab === "anticheat") {
      setTab("problems");
    }
  }, [anticheatEnabled, tab]);

  if (loading) {
    return (
      <div className="container mx-auto max-w-7xl px-4 py-20">
        <div className="animate-pulse space-y-4">
          <div className="h-12 bg-ink-elevated w-2/3" />
          <div className="h-64 bg-ink-elevated" />
        </div>
      </div>
    );
  }

  if (!contest) {
    return (
      <div className="container mx-auto max-w-7xl px-4 py-20 text-center">
        <p className="font-mono text-bone-faint">// CONTEST NOT FOUND</p>
      </div>
    );
  }

  const isLive = contest.status === "ongoing";

  return (
    <div className="container mx-auto max-w-7xl px-4 lg:px-6 py-6">
      {/* 面包屑 */}
      <div className="flex items-center gap-2 mb-4 font-mono text-xs text-bone-faint">
        <Link to="/contests" className="hover:text-lime flex items-center gap-1">
          <ArrowLeft className="w-3 h-3" />
          比赛
        </Link>
        <ChevronRight className="w-3 h-3" />
        <span className="text-bone truncate">{contest.title}</span>
      </div>

      {/* 头部信息卡 */}
      <Card className="p-6 mb-6 relative overflow-hidden">
        {/* 背景大字 */}
        <div
          aria-hidden
          className="absolute -right-8 -top-8 font-display font-bold text-[8rem] text-stroke-bone opacity-5 select-none"
        >
          #{contest.id}
        </div>

        <div className="relative grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-3">
            <div className="flex items-center gap-2 flex-wrap">
              {isLive && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-lime/15 border border-lime/40 text-lime text-[10px] font-mono uppercase tracking-wider font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-lime animate-pulse" />
                  LIVE
                </span>
              )}
              {contest.status === "upcoming" && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-aqua/10 border border-aqua/40 text-aqua text-[10px] font-mono uppercase tracking-wider">
                  UPCOMING
                </span>
              )}
              {contest.status === "ended" && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-white/5 border border-white/10 text-bone-faint text-[10px] font-mono uppercase tracking-wider">
                  ENDED
                </span>
              )}
              {contest.teamId != null && (
                <Link
                  to={`/teams/${contest.teamId}`}
                  title={contest.teamVisibility === "team_only" ? "团队私有比赛（仅团队成员可见）" : "团队公开比赛"}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-aqua/15 border border-aqua/40 text-aqua text-[10px] font-mono uppercase tracking-wider hover:bg-aqua/25 transition-colors"
                >
                  <Users className="w-3 h-3" />
                  {contest.teamVisibility === "team_only" ? "TEAM ONLY" : "TEAM"}
                </Link>
              )}
              {contest.anticheatEnabled === false && currentUser?.role === "admin" && (
                <span
                  title="管理员已关闭此比赛的防作弊检测"
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-flame/10 border border-flame/40 text-flame text-[10px] font-mono uppercase tracking-wider"
                >
                  <Shield className="w-3 h-3" />
                  NO ANTICHEAT
                </span>
              )}
              <span className={cn(
                "px-2 py-0.5 border text-[10px] font-mono uppercase tracking-wider",
                contest.accentColor === "lime" && "text-lime border-lime/40 bg-lime/5",
                contest.accentColor === "magenta" && "text-magenta border-magenta/40 bg-magenta/5",
                contest.accentColor === "flame" && "text-flame border-flame/40 bg-flame/5",
                contest.accentColor === "aqua" && "text-aqua border-aqua/40 bg-aqua/5",
              )}>
                {contest.type}
              </span>
            </div>
            <h1 className="font-display font-bold text-3xl md:text-4xl text-bone">
              {contest.title}
            </h1>
            <p className="text-sm text-bone-muted leading-relaxed max-w-2xl">
              {contest.description}
            </p>
            <div className="flex items-center gap-4 text-xs font-mono text-bone-faint pt-2">
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {formatDateTime(contest.startTime)} - {formatDateTime(contest.endTime)}
              </span>
              <span className="flex items-center gap-1">
                <Users className="w-3 h-3" />
                {contest.participants.toLocaleString()} 报名
              </span>
              <span className="flex items-center gap-1">
                <Trophy className="w-3 h-3" />
                {contest.organizer}
              </span>
            </div>
          </div>

          {/* 倒计时 + 操作 */}
          <div className="lg:border-l lg:border-ink-border lg:pl-6 flex flex-col justify-between gap-3">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint">
                {isLive ? "剩余时间" : contest.status === "upcoming" ? "开始倒计时" : "已结束"}
              </span>
              <div className="mt-2">
                {isLive ? (
                  <Countdown target={contest.endTime} className="!text-base" />
                ) : contest.status === "upcoming" ? (
                  <Countdown target={contest.startTime} className="!text-base" />
                ) : (
                  <div className="font-display text-2xl text-bone-faint">ENDED</div>
                )}
              </div>
            </div>
            {currentUser && contest.status !== "ended" && (
              <>
                {/* 已报名：显示进入比赛按钮 */}
                {registered ? (
                  <Button
                    variant="primary"
                    icon={Swords}
                    onClick={() => {
                      // 进入比赛：跳转到第一道题（带比赛上下文）
                      if (problems[0]) {
                        navigate(`/problems/${problems[0].id}?contest=${contestId}`);
                      }
                    }}
                    className="w-full"
                  >
                    进入比赛
                  </Button>
                ) : (
                  /* 未报名：进行中或未开始都可以报名 */
                  <Button
                    variant="primary"
                    icon={registering ? Loader2 : Swords}
                    loading={registering}
                    disabled={registering}
                    onClick={async () => {
                      if (!currentUser) return;
                      setRegistering(true);
                      try {
                        await api.registerContest(contest.id, currentUser.id);
                        setRegistered(true);
                        setContest({ ...contest, participants: contest.participants + 1 });
                        // 进行中的比赛报名成功后，提示是否立即进入
                        if (contest.status === "ongoing" && problems[0]) {
                          navigate(`/problems/${problems[0].id}`);
                        }
                      } catch (e) {
                        await modal.alert({ message: `报名失败：${(e as Error).message}`, variant: "danger" });
                      } finally {
                        setRegistering(false);
                      }
                    }}
                    className="w-full"
                  >
                    {registering
                      ? "报名中..."
                      : contest.status === "ongoing"
                        ? "立即报名并进入"
                        : "立即报名"}
                  </Button>
                )}
              </>
            )}
            {contest.status === "ended" && currentUser && (
              <Button variant="ghost" disabled className="w-full">
                比赛已结束
              </Button>
            )}
            {!currentUser && contest.status !== "ended" && (
              <ButtonLink to="/login" variant="primary" icon={Swords} className="w-full">
                登录后报名
              </ButtonLink>
            )}
            {contest.status === "ended" && !currentUser && (
              <Button variant="ghost" disabled className="w-full">
                比赛已结束
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* 防作弊：失焦监控提示（仅比赛进行中且已报名时显示） */}
      {isLive && registered && (focusTracking.blurCount > 0 || focusTracking.isBlurred) && (
        <div className={cn(
          "mb-6 p-3 border flex items-center gap-3 font-mono text-xs",
          focusTracking.isBlurred
            ? "border-flame/40 bg-flame/10 text-flame"
            : "border-amber-500/30 bg-amber-500/5 text-amber-500",
        )}>
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <div className="flex-1">
            {focusTracking.isBlurred ? (
              <span>窗口已失焦 · 切回比赛窗口以继续</span>
            ) : (
              <span>
                本次比赛已检测到 {focusTracking.blurCount} 次窗口失焦
                {focusTracking.totalBlurMs > 0 && `（累计 ${(focusTracking.totalBlurMs / 1000).toFixed(1)}s）`}
                · 异常行为将被记录
              </span>
            )}
          </div>
        </div>
      )}

      {/* 标签切换 */}
      <div className="flex items-center gap-1 mb-6 border-b border-ink-border">
        <TabButton active={tab === "problems"} onClick={() => setTab("problems")} icon={ListChecks}>
          题目集 ({problems.length})
        </TabButton>
        <TabButton active={tab === "standings"} onClick={() => setTab("standings")} icon={BarChart3}>
          排行榜 ({standingsTotal})
        </TabButton>
        {currentUser?.role === "admin" && anticheatEnabled && (
          <TabButton active={tab === "anticheat"} onClick={() => setTab("anticheat")} icon={Shield}>
            防作弊
          </TabButton>
        )}
      </div>

      {/* 内容 */}
      {tab === "problems" ? (
        <div className="space-y-3">
          {problems.map((p, i) => (
            <motion.div
              key={p.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
            >
              <Card className="p-4 hover:border-lime/30 transition-colors group" hover>
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 flex items-center justify-center bg-lime/10 border border-lime/30 font-display font-bold text-lime">
                    {String.fromCharCode(65 + i)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-mono text-xs text-bone-faint">#{p.id.toString().padStart(4, "0")}</span>
                      <DifficultyTag difficulty={p.difficulty} />
                    </div>
                    <h3 className="font-display font-bold text-lg text-bone group-hover:text-lime transition-colors">
                      {p.title}
                    </h3>
                    <p className="text-xs font-mono text-bone-faint">{p.titleEn}</p>
                  </div>
                  <div className="text-right hidden sm:block">
                    <div className="font-mono text-xs text-bone-muted">{p.acceptance.toFixed(1)}%</div>
                    <div className="font-mono text-[10px] text-bone-faint">AC Rate</div>
                  </div>
                  {isLive ? (
                    <ButtonLink to={`/problems/${p.id}?contest=${contestId}`} variant="ghost" className="!py-1.5 !px-3 !text-xs">
                      作答
                    </ButtonLink>
                  ) : (
                    <ButtonLink to={`/problems/${p.id}`} variant="ghost" className="!py-1.5 !px-3 !text-xs">
                      查看
                    </ButtonLink>
                  )}
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      ) : tab === "standings" ? (
        <StandingsTable contestId={contestId} problemCount={problems.length} />
      ) : (
        <ContestAnticheatPanel contestId={contestId} />
      )}
    </div>
  );
}

// ============ 比赛防作弊面板（管理员视图） ============
function ContestAnticheatPanel({ contestId }: { contestId: number }) {
  const modal = useModal();
  const [alerts, setAlerts] = useState<CheatingAlert[]>([]);
  const [stats, setStats] = useState<CheatingStats>({ total: 0, byStatus: {}, byType: {}, bySeverity: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>("");
  const [filterType, setFilterType] = useState<string>("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [alertsRes, statsRes] = await Promise.all([
        api.getContestAlerts(contestId, {
          status: filterStatus || undefined,
          type: filterType || undefined,
        }),
        api.getAnticheatStats(contestId),
      ]);
      setAlerts(Array.isArray(alertsRes) ? alertsRes : ("items" in alertsRes ? alertsRes.items : []));
      setStats(statsRes);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [contestId, filterStatus, filterType]);

  useEffect(() => {
    load();
  }, [load]);

  const handleReview = async (alert: CheatingAlert, status: "confirmed" | "dismissed") => {
    const note = await modal.prompt({
      title: status === "confirmed" ? "确认作弊" : "驳回警报",
      message: `警报 #${alert.id}：${alert.message}`,
      placeholder: "审核备注（可选）",
      confirmText: status === "confirmed" ? "确认作弊" : "驳回",
    });
    try {
      await api.reviewAlert(alert.id, status, note ?? undefined);
      await load();
    } catch (e) {
      await modal.alert({ message: `审核失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-5 h-5 text-lime animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <Card className="p-4 border-magenta/30 bg-magenta/5">
        <p className="font-mono text-xs text-magenta">
          <AlertTriangle className="w-4 h-4 inline mr-1" />
          加载失败：{error}
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* 统计概览 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="p-4">
          <div className="font-display font-bold text-2xl text-bone">{stats.total}</div>
          <div className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">警报总数</div>
        </Card>
        <Card className="p-4">
          <div className="font-display font-bold text-2xl text-amber-500">{stats.byStatus.pending ?? 0}</div>
          <div className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">待处理</div>
        </Card>
        <Card className="p-4">
          <div className="font-display font-bold text-2xl text-magenta">{stats.byStatus.confirmed ?? 0}</div>
          <div className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">已确认</div>
        </Card>
        <Card className="p-4">
          <div className="font-display font-bold text-2xl text-bone-faint">{stats.byStatus.dismissed ?? 0}</div>
          <div className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">已驳回</div>
        </Card>
      </div>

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
          <option value="same_ip">同 IP 多账号</option>
          <option value="multi_device">多设备登录</option>
          <option value="code_similarity">代码相似度</option>
          <option value="focus_loss">窗口失焦</option>
          <option value="abnormal_pattern">异常行为</option>
          <option value="ai_detected">AI 检测</option>
        </select>
        <button onClick={load} className="btn-ghost !py-1.5 !px-3 !text-xs flex items-center gap-1">
          <RefreshCw className="w-3 h-3" /> 刷新
        </button>
      </div>

      {/* 警报列表 */}
      {alerts.length === 0 ? (
        <Card className="p-12 text-center">
          <Shield className="w-10 h-10 text-bone-faint mx-auto mb-3" />
          <p className="font-mono text-sm text-bone-muted">暂无作弊警报</p>
          <p className="font-mono text-xs text-bone-faint mt-1">系统会自动检测并记录可疑行为</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {alerts.map((alert) => {
            const sevColor =
              alert.severity === "critical" ? "text-magenta border-magenta/40 bg-magenta/10"
              : alert.severity === "serious" ? "text-flame border-flame/40 bg-flame/10"
              : alert.severity === "warning" ? "text-amber-500 border-amber-500/40 bg-amber-500/10"
              : "text-aqua border-aqua/40 bg-aqua/10";
            const typeLabel: Record<string, string> = {
              same_ip: "同 IP",
              multi_device: "多设备",
              code_similarity: "代码相似",
              focus_loss: "失焦",
              abnormal_pattern: "异常行为",
              ai_detected: "AI 检测",
            };
            return (
              <Card key={alert.id} className={cn("p-4 border-l-2", sevColor)}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="font-mono text-xs text-bone-faint">#{alert.id}</span>
                      <span className={cn("font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 border", sevColor)}>
                        {alert.severity}
                      </span>
                      <span className="font-mono text-[10px] uppercase tracking-wider text-aqua">
                        {typeLabel[alert.type] ?? alert.type}
                      </span>
                      <span className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">
                        · {alert.status}
                      </span>
                    </div>
                    <div className="font-mono text-sm text-bone mb-1">{alert.message}</div>
                    <div className="flex items-center gap-3 font-mono text-[10px] text-bone-faint">
                      <span>用户: <span className="text-bone-muted">{alert.username ?? alert.userId}</span></span>
                      {alert.submissionId && <span>提交: #{alert.submissionId}</span>}
                      <span>{new Date(alert.createdAt).toLocaleString("zh-CN")}</span>
                    </div>
                    {alert.evidence && (
                      <details className="mt-2">
                        <summary className="font-mono text-[10px] text-bone-faint cursor-pointer hover:text-bone">查看证据</summary>
                        <pre className="mt-1 p-2 bg-ink-base border border-ink-border font-mono text-[10px] text-bone-muted overflow-x-auto whitespace-pre-wrap">
                          {typeof alert.evidence === "string" ? alert.evidence : JSON.stringify(alert.evidence, null, 2)}
                        </pre>
                      </details>
                    )}
                    {alert.reviewNote && (
                      <div className="mt-2 pt-2 border-t border-ink-border font-mono text-[10px] text-bone-faint">
                        审核备注: {alert.reviewNote}
                      </div>
                    )}
                  </div>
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
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function TabButton({ active, onClick, icon: Icon, children }: {
  active: boolean;
  onClick: () => void;
  icon: typeof ListChecks;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "relative px-4 py-2.5 font-mono text-xs uppercase tracking-wider flex items-center gap-2 transition-colors",
        active ? "text-lime" : "text-bone-muted hover:text-bone",
      )}
    >
      <Icon className="w-3.5 h-3.5" />
      {children}
      {active && (
        <motion.div
          layoutId="tab-active"
          className="absolute -bottom-px left-0 right-0 h-0.5 bg-lime"
        />
      )}
    </button>
  );
}

function StandingsTable({ contestId, problemCount }: { contestId: number; problemCount: number }) {
  const [page, setPage] = useState(1);
  const [standings, setStandings] = useState<ContestStanding[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const PAGE_SIZE = 50;

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const res = await api.getContestStandingsPaged(contestId, { page, pageSize: PAGE_SIZE });
        setStandings(res.items);
        setTotal(res.total);
        setTotalPages(res.totalPages);
      } catch {
        setStandings([]);
        setTotal(0);
        setTotalPages(1);
      } finally {
        setLoading(false);
      }
    })();
  }, [contestId, page]);

  const safePage = Math.min(page, totalPages);

  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-ink-border bg-ink-panel/60">
              <th className="text-left px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint w-16">排名</th>
              <th className="text-left px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint">选手</th>
              <th className="text-center px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint w-20">AC</th>
              <th className="text-right px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint w-32">罚时</th>
              {Array.from({ length: problemCount }).map((_, i) => (
                <th key={i} className="px-2 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint text-center w-12">
                  {String.fromCharCode(65 + i)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {standings.map((s, i) => {
              const rank = s.rank - 1; // 后端返回的 rank 是 1-based
              return (
              <motion.tr
                key={s.username}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: Math.min(i * 0.02, 0.4) }}
                className="border-b border-ink-border/50 hover:bg-lime/5 transition-colors"
              >
                <td className="px-4 py-3">
                  <span className={cn(
                    "font-display font-bold text-lg",
                    rank === 0 ? "text-lime" : rank === 1 ? "text-bone" : rank === 2 ? "text-flame" : "text-bone-muted",
                  )}>
                    {s.rank}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <Link to={`/profile/${s.username}`} className="flex items-center gap-2 group">
                    <Avatar text={s.avatar} size="sm" />
                    <span className="font-mono text-sm text-bone group-hover:text-lime transition-colors">
                      {s.username}
                    </span>
                  </Link>
                </td>
                <td className="px-4 py-3 text-center">
                  <span className="font-display font-bold text-lime">{s.solved}</span>
                  <span className="text-bone-faint text-xs">/{problemCount}</span>
                </td>
                <td className="px-4 py-3 text-right font-mono text-xs text-bone-muted">
                  {formatPenalty(s.penalty)}
                </td>
                {s.problems.map((p, pi) => (
                  <td key={pi} className="px-2 py-3 text-center">
                    {p.status === "AC" ? (
                      <div className="inline-flex flex-col items-center">
                        <span className={cn(
                          "w-8 h-8 flex items-center justify-center font-mono text-xs font-bold border",
                          p.isFirstBlood
                            ? "bg-magenta/20 border-magenta/60 text-magenta"
                            : "bg-lime/15 border-lime/40 text-lime",
                        )}>
                          {p.isFirstBlood && <span className="text-[8px] absolute -mt-7">🩸</span>}
                          +
                        </span>
                        <span className="text-[9px] text-bone-faint mt-0.5">
                          {p.acTime}m
                        </span>
                      </div>
                    ) : p.status === "WA" ? (
                      <div className="inline-flex flex-col items-center">
                        <span className="w-8 h-8 flex items-center justify-center font-mono text-xs font-bold border border-status-wa/40 text-status-wa/70 bg-status-wa/5">
                          -{p.attempts}
                        </span>
                      </div>
                    ) : (
                      <span className="text-bone-faint text-xs">·</span>
                    )}
                  </td>
                ))}
              </motion.tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!loading && total === 0 ? (
        <div className="py-16 text-center">
          <UserIcon className="w-10 h-10 text-bone-faint mx-auto mb-3" />
          <p className="font-mono text-xs text-bone-faint">
            // NO STANDINGS YET
          </p>
        </div>
      ) : totalPages > 1 ? (
        <div className="px-4 py-3 border-t border-ink-border">
          <Pagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
            label={`共 ${total} 位选手 · 第 ${safePage} / ${totalPages} 页`}
          />
        </div>
      ) : null}
    </Card>
  );
}

function formatPenalty(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
