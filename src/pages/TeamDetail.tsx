import { useEffect, useState, useCallback } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Users, Settings, FileCode2, Swords, MessageSquare, BookOpen,
  Globe, Lock, EyeOff, UserPlus, LogOut, Crown, Shield, User as UserIcon,
  ArrowLeft, Check, X, Trash2, UserCog, Loader2,
  Plus, ListPlus, ChevronRight, Pencil,
} from "lucide-react";
import { api } from "@/lib/api";
import type {
  Team, TeamMember, TeamResources, TeamVisibility, TeamMemberRole,
  TeamProblemItem, TeamProblemList, TeamProblemListDetail, Difficulty,
} from "@/types";
import { useAppStore } from "@/store/useAppStore";
import { useModal } from "@/components/ui/Modal";
import { Card } from "@/components/ui/Card";
import { SectionTitle } from "@/components/ui/Card";
import { cn, difficultyLabel, difficultyColor } from "@/lib/utils";

type Tab = "overview" | "members" | "resources" | "settings";

const VISIBILITY_META: Record<TeamVisibility, { label: string; icon: typeof Globe; color: string }> = {
  public: { label: "公开", icon: Globe, color: "text-lime" },
  private: { label: "私有", icon: Lock, color: "text-amber-500" },
  hidden: { label: "隐藏", icon: EyeOff, color: "text-bone-faint" },
};

const ROLE_META: Record<TeamMemberRole, { label: string; icon: typeof Crown; color: string }> = {
  owner: { label: "拥有者", icon: Crown, color: "text-amber-500" },
  admin: { label: "管理员", icon: Shield, color: "text-lime" },
  member: { label: "成员", icon: UserIcon, color: "text-bone-muted" },
};

export default function TeamDetail() {
  const { id } = useParams<{ id: string }>();
  const teamId = Number(id);
  const navigate = useNavigate();
  const { currentUser, isAuthenticated } = useAppStore();
  const modal = useModal();

  const [team, setTeam] = useState<Team | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [actionLoading, setActionLoading] = useState(false);

  const loadTeam = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const t = await api.getTeam(teamId);
      setTeam(t);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [teamId]);

  useEffect(() => {
    loadTeam();
  }, [loadTeam]);

  const isMember = team?.myStatus === "active";
  const isManager = isMember && (team?.myRole === "owner" || team?.myRole === "admin");
  const isOwner = isMember && team?.myRole === "owner";

  const handleJoin = async () => {
    if (!isAuthenticated) {
      navigate("/login");
      return;
    }
    setActionLoading(true);
    try {
      const res = await api.joinTeam(teamId);
      if (res.ok) {
        await loadTeam();
        if (res.status === "requested") {
          await modal.alert({
            title: "申请已提交",
            message: "请等待团队管理员审批",
            variant: "info",
          });
        } else {
          await modal.alert({ title: "加入成功", message: "欢迎加入团队！", variant: "success" });
        }
      }
    } catch (err) {
      await modal.alert({ title: "加入失败", message: (err as Error).message, variant: "danger" });
    } finally {
      setActionLoading(false);
    }
  };

  const handleLeave = async () => {
    const ok = await modal.confirm({
      title: "退出团队",
      message: `确定退出「${team?.name}」吗？退出后将失去对团队资源的访问权限。`,
      variant: "warning",
      confirmText: "确认退出",
    });
    if (!ok) return;
    setActionLoading(true);
    try {
      await api.leaveTeam(teamId);
      await loadTeam();
    } catch (err) {
      await modal.alert({ title: "退出失败", message: (err as Error).message, variant: "danger" });
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="container mx-auto max-w-5xl px-4 py-16 flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-lime animate-spin" />
      </div>
    );
  }

  if (error || !team) {
    return (
      <div className="container mx-auto max-w-5xl px-4 py-16 text-center">
        <p className="font-mono text-sm text-magenta mb-4">{error ?? "团队不存在"}</p>
        <Link to="/teams" className="btn-ghost !py-2 !px-4 !text-xs">
          <ArrowLeft className="w-3.5 h-3.5" />
          返回团队列表
        </Link>
      </div>
    );
  }

  const visMeta = VISIBILITY_META[team.visibility];

  return (
    <div className="container mx-auto max-w-5xl px-4 lg:px-6 py-8">
      {/* 返回链接 */}
      <Link to="/teams" className="inline-flex items-center gap-1.5 font-mono text-xs text-bone-faint hover:text-lime transition-colors mb-6">
        <ArrowLeft className="w-3.5 h-3.5" />
        团队列表
      </Link>

      {/* 团队头部 */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8"
      >
        <Card className="p-6 md:p-8">
          <div className="flex flex-col md:flex-row md:items-start gap-5">
            <div className="w-20 h-20 bg-gradient-to-br from-lime/20 to-magenta/20 border border-lime/40 flex items-center justify-center shrink-0">
              <span className="text-3xl font-mono font-bold text-lime">{team.avatar}</span>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-3 flex-wrap mb-2">
                <h1 className="font-display font-bold text-3xl text-bone">{team.name}</h1>
                <span className={cn("flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 border border-ink-border", visMeta.color)}>
                  <visMeta.icon className="w-3 h-3" />
                  {visMeta.label}
                </span>
                {isMember && (
                  <span className="font-mono text-[10px] text-lime border border-lime/40 px-2 py-0.5 uppercase">
                    {ROLE_META[team.myRole!].label}
                  </span>
                )}
              </div>
              <p className="font-mono text-sm text-bone-muted mb-3 whitespace-pre-line">
                {team.description || "// 暂无简介"}
              </p>
              <div className="flex items-center gap-4 font-mono text-xs text-bone-faint">
                <span className="flex items-center gap-1">
                  <Users className="w-3 h-3" />
                  {team.memberCount} 成员
                </span>
                <span>拥有者: {team.ownerUsername ?? "—"}</span>
                <span>创建于 {new Date(team.createdAt).toLocaleDateString("zh-CN")}</span>
              </div>
            </div>

            {/* 操作按钮 */}
            <div className="flex gap-2 shrink-0">
              {!isMember && team.visibility !== "hidden" && (
                <button
                  onClick={handleJoin}
                  disabled={actionLoading}
                  className="btn-primary !py-2 !px-4 !text-xs"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {team.visibility === "private" ? "申请加入" : "加入团队"}
                </button>
              )}
              {isMember && !isOwner && (
                <button
                  onClick={handleLeave}
                  disabled={actionLoading}
                  className="btn-ghost !py-2 !px-4 !text-xs !text-magenta hover:!border-magenta/40"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  退出
                </button>
              )}
            </div>
          </div>
        </Card>
      </motion.div>

      {/* 标签栏 */}
      <div className="flex items-center gap-1 mb-6 border-b border-ink-border overflow-x-auto">
        {([
          { key: "overview", label: "概览", icon: Users },
          { key: "members", label: "成员", icon: UserIcon },
          { key: "resources", label: "资源", icon: FileCode2 },
          ...(isManager ? [{ key: "settings" as Tab, label: "管理", icon: Settings }] : []),
        ] as Array<{ key: Tab; label: string; icon: typeof Users }>).map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              "relative px-4 py-2.5 font-mono text-xs uppercase tracking-wider transition-colors whitespace-nowrap flex items-center gap-2",
              tab === t.key ? "text-lime" : "text-bone-muted hover:text-bone",
            )}
          >
            <t.icon className="w-3.5 h-3.5" />
            {t.label}
            {tab === t.key && (
              <motion.div
                layoutId="team-tab-active"
                className="absolute -bottom-px left-0 right-0 h-0.5 bg-lime"
              />
            )}
          </button>
        ))}
      </div>

      {/* 标签内容 */}
      {tab === "overview" && <OverviewTab team={team} />}
      {tab === "members" && <MembersTab teamId={teamId} isManager={isManager} isOwner={isOwner} currentUserId={currentUser?.id} onChanged={loadTeam} />}
      {tab === "resources" && <ResourcesTab teamId={teamId} />}
      {tab === "settings" && isManager && (
        <SettingsTab team={team} teamId={teamId} isOwner={isOwner} onChanged={loadTeam} />
      )}
    </div>
  );
}

// ============ 概览 Tab ============
function OverviewTab({ team }: { team: Team }) {
  const visMeta = VISIBILITY_META[team.visibility];
  return (
    <div className="grid md:grid-cols-2 gap-6">
      <Card className="p-5">
        <SectionTitle>团队信息</SectionTitle>
        <dl className="space-y-3 font-mono text-xs">
          <div className="flex justify-between">
            <dt className="text-bone-faint">团队 ID</dt>
            <dd className="text-bone">#{team.id}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-bone-faint">Slug</dt>
            <dd className="text-bone">{team.slug}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-bone-faint">可见性</dt>
            <dd className={visMeta.color}>{visMeta.label}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-bone-faint">成员数</dt>
            <dd className="text-bone">{team.memberCount}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-bone-faint">拥有者</dt>
            <dd className="text-bone">{team.ownerUsername ?? "—"}</dd>
          </div>
        </dl>
      </Card>
      <Card className="p-5">
        <SectionTitle>简介</SectionTitle>
        <p className="font-mono text-sm text-bone-muted whitespace-pre-line">
          {team.description || "// 这个团队还没有填写简介"}
        </p>
      </Card>
    </div>
  );
}

// ============ 成员 Tab ============
function MembersTab({
  teamId, isManager, isOwner, currentUserId, onChanged,
}: {
  teamId: number;
  isManager: boolean;
  isOwner: boolean;
  currentUserId?: string;
  onChanged: () => void;
}) {
  const modal = useModal();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [requests, setRequests] = useState<Array<TeamMember & { status: string }>>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [m, r] = await Promise.all([
        api.getTeamMembers(teamId),
        isManager ? api.getTeamRequests(teamId).catch(() => []) : Promise.resolve([]),
      ]);
      setMembers(m);
      setRequests(r);
    } finally {
      setLoading(false);
    }
  }, [teamId, isManager]);

  useEffect(() => {
    load();
  }, [load]);

  const handleInvite = async () => {
    const username = await modal.prompt({
      title: "邀请用户",
      message: "输入要邀请的用户名",
      placeholder: "username",
      confirmText: "邀请",
      validate: (v) => (v.trim() ? null : "请输入用户名"),
    });
    if (!username) return;
    try {
      await api.inviteUser(teamId, username);
      await modal.alert({ title: "邀请已发送", message: `已邀请 ${username}`, variant: "success" });
      await load();
    } catch (err) {
      await modal.alert({ title: "邀请失败", message: (err as Error).message, variant: "danger" });
    }
  };

  const handleApprove = async (userId: string, username: string) => {
    const ok = await modal.confirm({ message: `通过 ${username} 的加入申请？`, confirmText: "通过" });
    if (!ok) return;
    try {
      await api.approveRequest(teamId, userId);
      await load();
      onChanged();
    } catch (err) {
      await modal.alert({ title: "操作失败", message: (err as Error).message, variant: "danger" });
    }
  };

  const handleReject = async (userId: string, username: string) => {
    const ok = await modal.confirm({ message: `拒绝 ${username} 的申请？`, variant: "warning", confirmText: "拒绝" });
    if (!ok) return;
    try {
      await api.rejectRequest(teamId, userId);
      await load();
    } catch (err) {
      await modal.alert({ title: "操作失败", message: (err as Error).message, variant: "danger" });
    }
  };

  const handleKick = async (userId: string, username: string) => {
    const ok = await modal.confirm({
      title: "踢出成员",
      message: `确定将 ${username} 踢出团队？`,
      variant: "danger",
      confirmText: "踢出",
    });
    if (!ok) return;
    try {
      await api.rejectRequest(teamId, userId);
      await load();
      onChanged();
    } catch (err) {
      await modal.alert({ title: "操作失败", message: (err as Error).message, variant: "danger" });
    }
  };

  const handleRoleChange = async (userId: string, username: string, role: TeamMemberRole) => {
    try {
      await api.updateMemberRole(teamId, userId, role);
      await load();
    } catch (err) {
      await modal.alert({ title: "操作失败", message: (err as Error).message, variant: "danger" });
    }
  };

  const handleTransfer = async (userId: string, username: string) => {
    const ok = await modal.confirm({
      title: "转让拥有者",
      message: `将团队拥有者转让给 ${username}？\n转让后你将变为管理员。`,
      variant: "warning",
      confirmText: "确认转让",
    });
    if (!ok) return;
    try {
      await api.transferOwnership(teamId, userId);
      await load();
      onChanged();
    } catch (err) {
      await modal.alert({ title: "操作失败", message: (err as Error).message, variant: "danger" });
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-5 h-5 text-lime animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 待审批申请 */}
      {isManager && requests.length > 0 && (
        <Card className="p-5">
          <SectionTitle icon={<UserPlus className="w-3 h-3 text-amber-500" />}>
            待审批（{requests.length}）
          </SectionTitle>
          <div className="space-y-2">
            {requests.map((r) => (
              <div key={r.userId} className="flex items-center gap-3 p-3 border border-ink-border bg-ink-base">
                <div className="w-8 h-8 bg-gradient-to-br from-lime/20 to-magenta/20 border border-lime/40 flex items-center justify-center shrink-0">
                  <span className="text-[10px] font-mono font-bold text-lime">{r.username.slice(0, 2).toUpperCase()}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-mono text-xs text-bone">{r.username}</div>
                  <div className="font-mono text-[10px] text-bone-faint uppercase">
                    {r.status === "requested" ? "申请加入" : "已邀请"}
                  </div>
                </div>
                {r.status === "requested" && (
                  <>
                    <button
                      onClick={() => handleApprove(r.userId, r.username)}
                      className="p-1.5 text-lime hover:bg-lime/10 transition-colors"
                      title="通过"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleReject(r.userId, r.username)}
                      className="p-1.5 text-magenta hover:bg-magenta/10 transition-colors"
                      title="拒绝"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* 成员列表 */}
      <Card className="p-5">
        <div className="flex items-center justify-between mb-6">
          <SectionTitle className="mb-0">成员（{members.length}）</SectionTitle>
          {isManager && (
            <button onClick={handleInvite} className="btn-ghost !py-1.5 !px-3 !text-[11px]">
              <UserPlus className="w-3 h-3" />
              邀请
            </button>
          )}
        </div>
        <div className="space-y-2">
          {members.map((m) => {
            const roleMeta = ROLE_META[m.role];
            const RoleIcon = roleMeta.icon;
            const isMe = m.userId === currentUserId;
            return (
              <div key={m.userId} className="flex items-center gap-3 p-3 border border-ink-border bg-ink-base hover:border-white/10 transition-colors">
                <Link to={`/profile/${m.username}`} className="w-9 h-9 bg-gradient-to-br from-lime/20 to-magenta/20 border border-lime/40 flex items-center justify-center shrink-0 hover:border-lime transition-colors">
                  <span className="text-[10px] font-mono font-bold text-lime">{m.username.slice(0, 2).toUpperCase()}</span>
                </Link>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Link to={`/profile/${m.username}`} className="font-mono text-xs text-bone hover:text-lime transition-colors">
                      {m.username}
                    </Link>
                    {isMe && <span className="font-mono text-[10px] text-bone-faint">(我)</span>}
                  </div>
                  <div className="font-mono text-[10px] text-bone-faint">
                    Rating: {m.rating} · 加入于 {new Date(m.joinedAt).toLocaleDateString("zh-CN")}
                  </div>
                </div>
                <span className={cn("flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider", roleMeta.color)}>
                  <RoleIcon className="w-3 h-3" />
                  {roleMeta.label}
                </span>

                {/* 管理员操作菜单 */}
                {isManager && !isMe && m.role !== "owner" && (
                  <div className="flex items-center gap-1 ml-2">
                    {isOwner && m.role === "member" && (
                      <button
                        onClick={() => handleRoleChange(m.userId, m.username, "admin")}
                        className="p-1.5 text-bone-faint hover:text-lime hover:bg-lime/10 transition-colors"
                        title="提升为管理员"
                      >
                        <Shield className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {isOwner && m.role === "admin" && (
                      <button
                        onClick={() => handleRoleChange(m.userId, m.username, "member")}
                        className="p-1.5 text-bone-faint hover:text-amber-500 hover:bg-amber-500/10 transition-colors"
                        title="降级为成员"
                      >
                        <UserIcon className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {isOwner && (
                      <button
                        onClick={() => handleTransfer(m.userId, m.username)}
                        className="p-1.5 text-bone-faint hover:text-amber-500 hover:bg-amber-500/10 transition-colors"
                        title="转让拥有者"
                      >
                        <Crown className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      onClick={() => handleKick(m.userId, m.username)}
                      className="p-1.5 text-bone-faint hover:text-magenta hover:bg-magenta/10 transition-colors"
                      title="踢出"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

// ============ 资源 Tab ============
function ResourcesTab({ teamId }: { teamId: number }) {
  const [resources, setResources] = useState<TeamResources | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.getTeamResources(teamId)
      .then(setResources)
      .catch(() => setResources({ problems: [], contests: [], solutions: [], discussions: [] }))
      .finally(() => setLoading(false));
  }, [teamId]);

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-5 h-5 text-lime animate-spin" />
      </div>
    );
  }

  if (!resources) return null;

  const isEmpty =
    resources.problems.length === 0 &&
    resources.contests.length === 0 &&
    resources.solutions.length === 0 &&
    resources.discussions.length === 0;

  if (isEmpty) {
    return (
      <Card className="p-12 text-center">
        <FileCode2 className="w-10 h-10 text-bone-faint mx-auto mb-3" />
        <p className="font-mono text-sm text-bone-muted">团队暂无资源</p>
        <p className="font-mono text-xs text-bone-faint mt-1">团队管理员可将题目、比赛等归属到此团队</p>
      </Card>
    );
  }

  return (
    <div className="grid md:grid-cols-2 gap-6">
      {/* 题目 */}
      {resources.problems.length > 0 && (
        <Card className="p-5">
          <SectionTitle icon={<FileCode2 className="w-3 h-3 text-lime" />}>
            题目（{resources.problems.length}）
          </SectionTitle>
          <div className="space-y-1">
            {resources.problems.map((p) => (
              <Link
                key={p.id}
                to={`/problems/${p.id}`}
                className="flex items-center justify-between p-2 hover:bg-ink-base transition-colors group"
              >
                <span className="font-mono text-xs text-bone group-hover:text-lime transition-colors truncate">
                  #{p.id} {p.title}
                </span>
                <span className="font-mono text-[10px] text-bone-faint shrink-0 ml-2">{p.difficulty}</span>
              </Link>
            ))}
          </div>
        </Card>
      )}

      {/* 比赛 */}
      {resources.contests.length > 0 && (
        <Card className="p-5">
          <SectionTitle icon={<Swords className="w-3 h-3 text-magenta" />}>
            比赛（{resources.contests.length}）
          </SectionTitle>
          <div className="space-y-1">
            {resources.contests.map((c) => (
              <Link
                key={c.id}
                to={`/contests/${c.id}`}
                className="flex items-center justify-between p-2 hover:bg-ink-base transition-colors group"
              >
                <span className="font-mono text-xs text-bone group-hover:text-lime transition-colors truncate">
                  {c.title}
                </span>
                <span className="font-mono text-[10px] text-bone-faint shrink-0 ml-2">{c.status}</span>
              </Link>
            ))}
          </div>
        </Card>
      )}

      {/* 题解 */}
      {resources.solutions.length > 0 && (
        <Card className="p-5">
          <SectionTitle icon={<BookOpen className="w-3 h-3 text-aqua" />}>
            题解（{resources.solutions.length}）
          </SectionTitle>
          <div className="space-y-1">
            {resources.solutions.map((s) => (
              <Link
                key={s.id}
                to={`/problems/${s.problem_id}`}
                className="block p-2 hover:bg-ink-base transition-colors group"
              >
                <span className="font-mono text-xs text-bone group-hover:text-lime transition-colors block truncate">
                  {s.title || `题解 #${s.id}`}
                </span>
                <span className="font-mono text-[10px] text-bone-faint">题目 #{s.problem_id}</span>
              </Link>
            ))}
          </div>
        </Card>
      )}

      {/* 讨论 */}
      {resources.discussions.length > 0 && (
        <Card className="p-5">
          <SectionTitle icon={<MessageSquare className="w-3 h-3 text-amber-500" />}>
            讨论（{resources.discussions.length}）
          </SectionTitle>
          <div className="space-y-1">
            {resources.discussions.map((d) => (
              <Link
                key={d.id}
                to={`/problems/${d.problem_id}`}
                className="block p-2 hover:bg-ink-base transition-colors group"
              >
                <span className="font-mono text-xs text-bone group-hover:text-lime transition-colors block truncate">
                  {d.content}
                </span>
                <span className="font-mono text-[10px] text-bone-faint">题目 #{d.problem_id}</span>
              </Link>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

// ============ 管理 Tab ============
function SettingsTab({
  team, teamId, isOwner, onChanged,
}: {
  team: Team;
  teamId: number;
  isOwner: boolean;
  onChanged: () => void;
}) {
  const modal = useModal();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);

  const handleEditInfo = async () => {
    const name = await modal.prompt({
      title: "编辑团队名称",
      message: "输入新的团队名称",
      defaultValue: team.name,
      confirmText: "保存",
      validate: (v) => {
        if (v.trim().length < 2) return "名称至少 2 字符";
        if (v.trim().length > 64) return "名称最多 64 字符";
        return null;
      },
    });
    if (!name || name === team.name) return;

    const description = await modal.prompt({
      title: "编辑简介（可选）",
      message: "输入团队简介",
      defaultValue: team.description ?? "",
      placeholder: "留空清除简介",
      confirmText: "保存",
      cancelText: "跳过",
    });

    setSaving(true);
    try {
      await api.updateTeam(team.id, {
        name,
        description: description ?? undefined,
      });
      await onChanged();
      await modal.alert({ title: "已更新", message: "团队信息已保存", variant: "success" });
    } catch (err) {
      await modal.alert({ title: "保存失败", message: (err as Error).message, variant: "danger" });
    } finally {
      setSaving(false);
    }
  };

  const handleVisibility = async () => {
    const options: TeamVisibility[] = ["public", "private", "hidden"];
    const labels: Record<TeamVisibility, string> = {
      public: "公开：任何人可见并加入",
      private: "私有：任何人可见，加入需审批",
      hidden: "隐藏：仅成员可见，不开放加入",
    };
    const choice = await modal.prompt({
      title: "修改可见性",
      message: `当前: ${labels[team.visibility]}\n请输入 public / private / hidden`,
      defaultValue: team.visibility,
      confirmText: "保存",
      validate: (v) => (options.includes(v as TeamVisibility) ? null : "请输入 public、private 或 hidden"),
    });
    if (!choice || choice === team.visibility) return;
    setSaving(true);
    try {
      await api.updateTeam(team.id, { visibility: choice as TeamVisibility });
      await onChanged();
      await modal.alert({ title: "已更新", message: "团队可见性已修改", variant: "success" });
    } catch (err) {
      await modal.alert({ title: "保存失败", message: (err as Error).message, variant: "danger" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!isOwner) return;
    const confirm1 = await modal.confirm({
      title: "删除团队",
      message: `确定删除团队「${team.name}」？\n此操作不可撤销，团队资源将被设为公开。`,
      variant: "danger",
      confirmText: "我已了解",
    });
    if (!confirm1) return;
    const confirm2 = await modal.prompt({
      title: "再次确认",
      message: `请输入团队名称「${team.name}」以确认删除`,
      confirmText: "永久删除",
      validate: (v) => (v.trim() === team.name ? null : "名称不匹配"),
    });
    if (confirm2 !== team.name) return;
    setSaving(true);
    try {
      await api.deleteTeam(team.id);
      navigate("/teams");
    } catch (err) {
      await modal.alert({ title: "删除失败", message: (err as Error).message, variant: "danger" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="p-5">
        <SectionTitle icon={<UserCog className="w-3 h-3 text-lime" />}>基本信息</SectionTitle>
        <div className="space-y-3">
          <button
            onClick={handleEditInfo}
            disabled={saving}
            className="w-full flex items-center justify-between p-3 border border-ink-border bg-ink-base hover:border-lime/40 transition-colors text-left"
          >
            <div>
              <div className="font-mono text-xs text-bone">编辑团队名称与简介</div>
              <div className="font-mono text-[10px] text-bone-faint mt-0.5">当前: {team.name}</div>
            </div>
            <Settings className="w-3.5 h-3.5 text-bone-faint" />
          </button>

          <button
            onClick={handleVisibility}
            disabled={saving}
            className="w-full flex items-center justify-between p-3 border border-ink-border bg-ink-base hover:border-lime/40 transition-colors text-left"
          >
            <div>
              <div className="font-mono text-xs text-bone">团队可见性</div>
              <div className="font-mono text-[10px] text-bone-faint mt-0.5">
                当前: {VISIBILITY_META[team.visibility].label}
              </div>
            </div>
            <Settings className="w-3.5 h-3.5 text-bone-faint" />
          </button>
        </div>
      </Card>

      {/* 团队题目管理 */}
      <TeamProblemsManager teamId={teamId} />

      {/* 团队题单管理 */}
      <TeamListsManager teamId={teamId} />

      {/* 危险操作区 */}
      {isOwner && (
        <Card className="p-5 border-magenta/30">
          <SectionTitle icon={<Trash2 className="w-3 h-3 text-magenta" />}>危险操作</SectionTitle>
          <button
            onClick={handleDelete}
            disabled={saving}
            className="w-full flex items-center justify-between p-3 border border-magenta/30 bg-magenta/5 hover:bg-magenta/10 transition-colors text-left"
          >
            <div>
              <div className="font-mono text-xs text-magenta">删除团队</div>
              <div className="font-mono text-[10px] text-bone-faint mt-0.5">
                永久删除团队，资源将被设为公开
              </div>
            </div>
            <Trash2 className="w-3.5 h-3.5 text-magenta" />
          </button>
        </Card>
      )}
    </div>
  );
}

// ============ 团队题目管理 ============
function TeamProblemsManager({ teamId }: { teamId: number }) {
  const modal = useModal();
  const [problems, setProblems] = useState<TeamProblemItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setProblems(await api.getTeamProblems(teamId));
    } finally {
      setLoading(false);
    }
  }, [teamId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async () => {
    const pidStr = await modal.prompt({
      title: "添加题目到团队",
      message: "输入要划归到该团队的题目 ID",
      placeholder: "例如：1001",
      confirmText: "添加",
      validate: (v) => {
        const n = Number(v.trim());
        if (!Number.isInteger(n) || n <= 0) return "请输入有效的题目 ID（正整数）";
        return null;
      },
    });
    if (!pidStr) return;
    const problemId = Number(pidStr);
    const visChoice = await modal.confirm({
      title: "题目可见性",
      message: "题目对团队外用户可见吗？\n确认=全网可见（public），取消=仅团队成员可见（team_only）",
      confirmText: "全网可见",
      cancelText: "仅团队可见",
    });
    const teamVisibility = visChoice ? "public" : "team_only";
    setActing(true);
    try {
      await api.addProblemToTeam(teamId, problemId, teamVisibility);
      await load();
      await modal.alert({ title: "已添加", message: `题目 #${problemId} 已划归团队`, variant: "success" });
    } catch (err) {
      await modal.alert({ title: "添加失败", message: (err as Error).message, variant: "danger" });
    } finally {
      setActing(false);
    }
  };

  const handleToggleVisibility = async (p: TeamProblemItem) => {
    const next = p.teamVisibility === "public" ? "team_only" : "public";
    setActing(true);
    try {
      await api.updateTeamProblemVisibility(teamId, p.id, next);
      await load();
    } catch (err) {
      await modal.alert({ title: "操作失败", message: (err as Error).message, variant: "danger" });
    } finally {
      setActing(false);
    }
  };

  const handleRemove = async (p: TeamProblemItem) => {
    const ok = await modal.confirm({
      title: "移除题目",
      message: `将题目 #${p.id}「${p.title}」从团队移除？\n移除后题目将变为公开（不再归属团队）。`,
      variant: "warning",
      confirmText: "确认移除",
    });
    if (!ok) return;
    setActing(true);
    try {
      await api.removeProblemFromTeam(teamId, p.id);
      await load();
    } catch (err) {
      await modal.alert({ title: "操作失败", message: (err as Error).message, variant: "danger" });
    } finally {
      setActing(false);
    }
  };

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between mb-4">
        <SectionTitle className="mb-0" icon={<FileCode2 className="w-3 h-3 text-lime" />}>
          团队题目（{problems.length}）
        </SectionTitle>
        <button
          onClick={handleAdd}
          disabled={acting || loading}
          className="btn-ghost !py-1.5 !px-3 !text-[11px]"
        >
          <Plus className="w-3 h-3" />
          添加题目
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-6">
          <Loader2 className="w-4 h-4 text-lime animate-spin" />
        </div>
      ) : problems.length === 0 ? (
        <p className="font-mono text-xs text-bone-faint text-center py-6">
          // 暂无团队题目，点击「添加题目」将已有题目划归团队
        </p>
      ) : (
        <div className="space-y-1.5">
          {problems.map((p) => {
            const diff = p.difficulty as Difficulty;
            return (
              <div
                key={p.id}
                className="flex items-center gap-3 p-2.5 border border-ink-border bg-ink-base hover:border-white/10 transition-colors"
              >
                <Link
                  to={`/problems/${p.id}`}
                  className="font-mono text-xs text-bone-faint hover:text-lime transition-colors shrink-0"
                >
                  #{p.id}
                </Link>
                <Link
                  to={`/problems/${p.id}`}
                  className="font-mono text-xs text-bone hover:text-lime transition-colors flex-1 min-w-0 truncate"
                >
                  {p.title}
                </Link>
                <span className={cn("font-mono text-[10px] shrink-0", difficultyColor(diff))}>
                  {difficultyLabel(diff)}
                </span>
                {p.isHidden && (
                  <span className="font-mono text-[9px] text-amber-500 border border-amber-500/40 px-1 shrink-0">
                    隐藏
                  </span>
                )}
                <button
                  onClick={() => handleToggleVisibility(p)}
                  disabled={acting}
                  className={cn(
                    "font-mono text-[9px] px-1.5 py-0.5 border transition-colors shrink-0",
                    p.teamVisibility === "public"
                      ? "text-lime border-lime/40 hover:bg-lime/10"
                      : "text-amber-500 border-amber-500/40 hover:bg-amber-500/10",
                  )}
                  title="切换可见性"
                >
                  {p.teamVisibility === "public" ? "公开" : "仅团队"}
                </button>
                <button
                  onClick={() => handleRemove(p)}
                  disabled={acting}
                  className="p-1 text-bone-faint hover:text-magenta hover:bg-magenta/10 transition-colors shrink-0"
                  title="从团队移除"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

// ============ 团队题单管理 ============
function TeamListsManager({ teamId }: { teamId: number }) {
  const modal = useModal();
  const [lists, setLists] = useState<TeamProblemList[]>([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [selectedList, setSelectedList] = useState<TeamProblemListDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setLists(await api.getTeamLists(teamId));
    } finally {
      setLoading(false);
    }
  }, [teamId]);

  useEffect(() => {
    load();
  }, [load]);

  const openList = useCallback(async (listId: number) => {
    setDetailLoading(true);
    try {
      const detail = await api.getTeamListDetail(teamId, listId);
      setSelectedList(detail);
    } catch (err) {
      await modal.alert({ title: "加载失败", message: (err as Error).message, variant: "danger" });
    } finally {
      setDetailLoading(false);
    }
  }, [teamId, modal]);

  const handleCreate = async () => {
    const name = await modal.prompt({
      title: "创建题单",
      message: "输入题单名称",
      placeholder: "例如：基础算法练习",
      confirmText: "创建",
      validate: (v) => {
        if (v.trim().length < 1) return "名称不能为空";
        if (v.trim().length > 128) return "名称最多 128 字符";
        return null;
      },
    });
    if (!name) return;
    const description = await modal.prompt({
      title: "题单描述（可选）",
      message: "输入题单描述",
      placeholder: "留空跳过",
      confirmText: "保存",
      cancelText: "跳过",
    });
    const isHidden = await modal.confirm({
      title: "题单可见性",
      message: "题单是否仅团队成员可见？\n确认=仅团队可见，取消=公开可见",
      confirmText: "仅团队可见",
      cancelText: "公开可见",
    });
    setActing(true);
    try {
      const res = await api.createTeamList(teamId, {
        name: name.trim(),
        description: description || undefined,
        isHidden: isHidden,
      });
      await load();
      if (res.id) await openList(res.id);
    } catch (err) {
      await modal.alert({ title: "创建失败", message: (err as Error).message, variant: "danger" });
    } finally {
      setActing(false);
    }
  };

  const handleEdit = async (l: TeamProblemList) => {
    const name = await modal.prompt({
      title: "编辑题单名称",
      defaultValue: l.name,
      confirmText: "保存",
      validate: (v) => (v.trim() ? null : "名称不能为空"),
    });
    if (!name || name === l.name) {
      // 仅编辑描述
    }
    const description = await modal.prompt({
      title: "编辑描述（可选）",
      message: "输入题单描述，留空清除",
      defaultValue: l.description ?? "",
      placeholder: "留空清除",
      confirmText: "保存",
      cancelText: "跳过",
    });
    setActing(true);
    try {
      await api.updateTeamList(teamId, l.id, {
        name: name?.trim() || undefined,
        description: description !== null ? description || null : undefined,
      });
      await load();
      if (selectedList?.id === l.id) {
        await openList(l.id);
      }
    } catch (err) {
      await modal.alert({ title: "保存失败", message: (err as Error).message, variant: "danger" });
    } finally {
      setActing(false);
    }
  };

  const handleToggleHidden = async (l: TeamProblemList) => {
    setActing(true);
    try {
      await api.updateTeamList(teamId, l.id, { isHidden: !l.isHidden });
      await load();
      if (selectedList?.id === l.id) {
        await openList(l.id);
      }
    } catch (err) {
      await modal.alert({ title: "操作失败", message: (err as Error).message, variant: "danger" });
    } finally {
      setActing(false);
    }
  };

  const handleDelete = async (l: TeamProblemList) => {
    const ok = await modal.confirm({
      title: "删除题单",
      message: `确定删除题单「${l.name}」？\n题单内的题目不会被删除，仅题单本身被移除。`,
      variant: "danger",
      confirmText: "确认删除",
    });
    if (!ok) return;
    setActing(true);
    try {
      await api.deleteTeamList(teamId, l.id);
      if (selectedList?.id === l.id) setSelectedList(null);
      await load();
    } catch (err) {
      await modal.alert({ title: "删除失败", message: (err as Error).message, variant: "danger" });
    } finally {
      setActing(false);
    }
  };

  const handleAddProblem = async () => {
    if (!selectedList) return;
    const pidStr = await modal.prompt({
      title: "添加题目到题单",
      message: `题单：${selectedList.name}\n输入要添加的题目 ID`,
      placeholder: "例如：1001",
      confirmText: "添加",
      validate: (v) => {
        const n = Number(v.trim());
        if (!Number.isInteger(n) || n <= 0) return "请输入有效的题目 ID";
        return null;
      },
    });
    if (!pidStr) return;
    const problemId = Number(pidStr);
    setActing(true);
    try {
      await api.addProblemToList(teamId, selectedList.id, problemId);
      await openList(selectedList.id);
      await load();
    } catch (err) {
      await modal.alert({ title: "添加失败", message: (err as Error).message, variant: "danger" });
    } finally {
      setActing(false);
    }
  };

  const handleRemoveProblem = async (problemId: number) => {
    if (!selectedList) return;
    const ok = await modal.confirm({
      message: `从题单移除题目 #${problemId}？`,
      variant: "warning",
      confirmText: "移除",
    });
    if (!ok) return;
    setActing(true);
    try {
      await api.removeProblemFromList(teamId, selectedList.id, problemId);
      await openList(selectedList.id);
      await load();
    } catch (err) {
      await modal.alert({ title: "操作失败", message: (err as Error).message, variant: "danger" });
    } finally {
      setActing(false);
    }
  };

  // 题单详情视图
  if (selectedList) {
    return (
      <Card className="p-5">
        <div className="flex items-center gap-2 mb-4">
          <button
            onClick={() => setSelectedList(null)}
            className="p-1 text-bone-faint hover:text-lime transition-colors"
            title="返回题单列表"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <SectionTitle className="mb-0" icon={<ListPlus className="w-3 h-3 text-lime" />}>
            {selectedList.name}
          </SectionTitle>
          <span className="font-mono text-[10px] text-bone-faint ml-auto">
            {selectedList.problems.length} 题
          </span>
        </div>

        {selectedList.description && (
          <p className="font-mono text-xs text-bone-muted mb-4 whitespace-pre-line">
            {selectedList.description}
          </p>
        )}

        <div className="flex items-center justify-between mb-3">
          <span className="font-mono text-[10px] text-bone-faint uppercase tracking-wider">
            题目列表
          </span>
          <button
            onClick={handleAddProblem}
            disabled={acting || detailLoading}
            className="btn-ghost !py-1 !px-2.5 !text-[10px]"
          >
            <Plus className="w-3 h-3" />
            添加题目
          </button>
        </div>

        {detailLoading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="w-4 h-4 text-lime animate-spin" />
          </div>
        ) : selectedList.problems.length === 0 ? (
          <p className="font-mono text-xs text-bone-faint text-center py-6">
            // 题单暂无题目
          </p>
        ) : (
          <div className="space-y-1.5">
            {selectedList.problems.map((p, idx) => {
              const diff = p.difficulty as Difficulty;
              return (
                <div
                  key={p.problemId}
                  className="flex items-center gap-3 p-2.5 border border-ink-border bg-ink-base hover:border-white/10 transition-colors"
                >
                  <span className="font-mono text-[10px] text-bone-faint shrink-0 w-6 text-right">
                    {idx + 1}
                  </span>
                  <Link
                    to={`/problems/${p.problemId}`}
                    className="font-mono text-xs text-bone hover:text-lime transition-colors flex-1 min-w-0 truncate"
                  >
                    #{p.problemId} {p.title}
                  </Link>
                  <span className={cn("font-mono text-[10px] shrink-0", difficultyColor(diff))}>
                    {difficultyLabel(diff)}
                  </span>
                  {p.isHidden && (
                    <span className="font-mono text-[9px] text-amber-500 border border-amber-500/40 px-1 shrink-0">
                      隐藏
                    </span>
                  )}
                  <span className="font-mono text-[10px] text-bone-faint shrink-0">
                    {p.acceptance.toFixed(0)}%
                  </span>
                  <button
                    onClick={() => handleRemoveProblem(p.problemId)}
                    disabled={acting}
                    className="p-1 text-bone-faint hover:text-magenta hover:bg-magenta/10 transition-colors shrink-0"
                    title="从题单移除"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    );
  }

  // 题单列表视图
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between mb-4">
        <SectionTitle className="mb-0" icon={<ListPlus className="w-3 h-3 text-lime" />}>
          团队题单（{lists.length}）
        </SectionTitle>
        <button
          onClick={handleCreate}
          disabled={acting || loading}
          className="btn-ghost !py-1.5 !px-3 !text-[11px]"
        >
          <Plus className="w-3 h-3" />
          创建题单
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-6">
          <Loader2 className="w-4 h-4 text-lime animate-spin" />
        </div>
      ) : lists.length === 0 ? (
        <p className="font-mono text-xs text-bone-faint text-center py-6">
          // 暂无题单，点击「创建题单」新建一个题目集合
        </p>
      ) : (
        <div className="space-y-1.5">
          {lists.map((l) => (
            <div
              key={l.id}
              className="flex items-center gap-3 p-2.5 border border-ink-border bg-ink-base hover:border-lime/40 transition-colors"
            >
              <button
                onClick={() => openList(l.id)}
                className="flex items-center gap-3 flex-1 min-w-0 text-left"
              >
                <ListPlus className="w-3.5 h-3.5 text-lime shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="font-mono text-xs text-bone truncate flex items-center gap-2">
                    {l.name}
                    {l.isHidden && (
                      <span className="font-mono text-[9px] text-amber-500 border border-amber-500/40 px-1">
                        仅团队
                      </span>
                    )}
                  </div>
                  {l.description && (
                    <div className="font-mono text-[10px] text-bone-faint truncate mt-0.5">
                      {l.description}
                    </div>
                  )}
                </div>
                <span className="font-mono text-[10px] text-bone-faint shrink-0">
                  {l.itemCount} 题
                </span>
              </button>
              <button
                onClick={() => handleToggleHidden(l)}
                disabled={acting}
                className={cn(
                  "font-mono text-[9px] px-1.5 py-0.5 border transition-colors shrink-0",
                  l.isHidden
                    ? "text-amber-500 border-amber-500/40 hover:bg-amber-500/10"
                    : "text-lime border-lime/40 hover:bg-lime/10",
                )}
                title="切换可见性"
              >
                {l.isHidden ? "仅团队" : "公开"}
              </button>
              <button
                onClick={() => handleEdit(l)}
                disabled={acting}
                className="p-1 text-bone-faint hover:text-lime hover:bg-lime/10 transition-colors shrink-0"
                title="编辑"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => handleDelete(l)}
                disabled={acting}
                className="p-1 text-bone-faint hover:text-magenta hover:bg-magenta/10 transition-colors shrink-0"
                title="删除"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => openList(l.id)}
                disabled={acting}
                className="p-1 text-bone-faint hover:text-lime hover:bg-lime/10 transition-colors shrink-0"
                title="查看详情"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
