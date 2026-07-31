import { useEffect, useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Users, Plus, Search, Globe, Lock, EyeOff, UserPlus, LogIn } from "lucide-react";
import { api } from "@/lib/api";
import type { Team, TeamVisibility } from "@/types";
import { useAppStore } from "@/store/useAppStore";
import { useModal } from "@/components/ui/Modal";
import { Card } from "@/components/ui/Card";
import { SectionTitle } from "@/components/ui/Card";
import Pagination from "@/components/ui/Pagination";

const PAGE_SIZE = 20;

const VISIBILITY_META: Record<TeamVisibility, { label: string; icon: typeof Globe; color: string }> = {
  public: { label: "公开", icon: Globe, color: "text-lime" },
  private: { label: "私有", icon: Lock, color: "text-amber-500" },
  hidden: { label: "隐藏", icon: EyeOff, color: "text-bone-faint" },
};

export default function Teams() {
  const navigate = useNavigate();
  const { currentUser, isAuthenticated } = useAppStore();
  const modal = useModal();
  const [allowCreateTeam, setAllowCreateTeam] = useState(true);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [teams, setTeams] = useState<Team[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  // 我的团队（侧边栏快捷入口）
  const [myTeams, setMyTeams] = useState<Team[]>([]);

  // 搜索防抖
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadTeams = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getTeams({ search: debouncedSearch, page, pageSize: PAGE_SIZE });
      if ("items" in res) {
        setTeams(res.items);
        if ("totalPages" in res) {
          setTotal(res.total);
          setTotalPages(res.totalPages);
        } else {
          setTotal(res.items.length);
          setTotalPages(1);
        }
      }
    } catch {
      setTeams([]);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page]);

  useEffect(() => {
    loadTeams();
  }, [loadTeams]);

  // 加载我的团队
  useEffect(() => {
    if (!isAuthenticated) {
      setMyTeams([]);
      return;
    }
    api.getMyTeams().then(setMyTeams).catch(() => setMyTeams([]));
  }, [isAuthenticated]);

  // 加载站点功能开关（是否允许普通用户创建团队）
  useEffect(() => {
    api.getFeatureFlags().then((f) => setAllowCreateTeam(f.allowUserCreateTeam)).catch(() => setAllowCreateTeam(true));
  }, []);

  // 是否显示「创建团队」按钮：管理员始终可见，普通用户受站点配置控制
  const isAdmin = currentUser?.role === "admin" || currentUser?.role === "problem_setter";
  const canCreateTeam = isAdmin || allowCreateTeam;

  const handleCreate = async () => {
    if (!isAuthenticated) {
      navigate("/login");
      return;
    }
    const name = await modal.prompt({
      title: "创建团队",
      message: "输入团队名称（2-64 字符）",
      placeholder: "例如：算法竞赛协会",
      confirmText: "下一步",
      validate: (v) => {
        if (v.trim().length < 2) return "名称至少 2 字符";
        if (v.trim().length > 64) return "名称最多 64 字符";
        return null;
      },
    });
    if (!name) return;

    const visibility = await new Promise<TeamVisibility>((resolve) => {
      modal
        .confirm({
          title: "团队可见性",
          message: "选择团队可见性：\n• 公开：任何人可见并加入\n• 私有：任何人可见，加入需审批\n• 隐藏：仅成员可见，不开放加入",
          confirmText: "公开",
          cancelText: "私有",
        })
        .then((ok) => resolve(ok ? "public" : "private"));
    });

    const description = await modal.prompt({
      title: "团队简介（可选）",
      message: "一句话描述你的团队",
      placeholder: "留空跳过",
      confirmText: "创建",
      cancelText: "跳过",
    });

    try {
      const res = await api.createTeam({ name, description: description ?? undefined, visibility });
      if (res.ok && res.team) {
        navigate(`/teams/${res.team.id}`);
      }
    } catch (err) {
      await modal.alert({
        title: "创建失败",
        message: (err as Error).message,
        variant: "danger",
      });
    }
  };

  return (
    <div className="container mx-auto max-w-7xl px-4 lg:px-6 py-8">
      {/* 头部 */}
      <div className="mb-10 flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 mb-3">
            <Users className="w-4 h-4 text-lime" />
            <span className="font-mono text-xs uppercase tracking-ultra-wide text-bone-muted">
              ARENA / 团队
            </span>
          </div>
          <h1 className="font-display font-bold text-4xl md:text-5xl text-bone mb-2">
            团队<span className="text-lime text-glow-lime">空间</span>
          </h1>
          <p className="font-mono text-sm text-bone-faint">
            // {total} TEAMS · 创建团队共享题目、讨论、题解与比赛
          </p>
        </div>
        {canCreateTeam && (
          <button onClick={handleCreate} className="btn-primary !py-2.5 !px-5 !text-xs whitespace-nowrap">
            <Plus className="w-3.5 h-3.5" />
            创建团队
          </button>
        )}
      </div>

      <div className="grid lg:grid-cols-[1fr_280px] gap-8">
        {/* 主区：团队列表 */}
        <div>
          {/* 搜索框 */}
          <div className="mb-6 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-bone-faint" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索团队名称或简介..."
              className="input-field !pl-10 font-mono"
            />
          </div>

          {/* 列表 */}
          {loading ? (
            <div className="grid sm:grid-cols-2 gap-4">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="h-40 bg-ink-elevated animate-pulse border border-ink-border" />
              ))}
            </div>
          ) : teams.length === 0 ? (
            <Card className="p-12 text-center">
              <Users className="w-10 h-10 text-bone-faint mx-auto mb-3" />
              <p className="font-mono text-sm text-bone-muted mb-1">暂无团队</p>
              <p className="font-mono text-xs text-bone-faint">
                {debouncedSearch ? "未匹配到团队，试试其他关键词" : "点击右上角创建第一个团队"}
              </p>
            </Card>
          ) : (
            <div className="grid sm:grid-cols-2 gap-4">
              {teams.map((team, i) => (
                <TeamCard key={team.id} team={team} index={i} />
              ))}
            </div>
          )}

          {/* 分页 */}
          {totalPages > 1 && (
            <div className="mt-8 flex justify-center">
              <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
            </div>
          )}
        </div>

        {/* 侧边栏：我的团队 */}
        <aside className="space-y-6">
          <div>
            <SectionTitle icon={<UserPlus className="w-3 h-3 text-lime" />}>
              我的团队
            </SectionTitle>
            {isAuthenticated ? (
              myTeams.length === 0 ? (
                <Card className="p-4">
                  <p className="font-mono text-xs text-bone-faint">尚未加入任何团队</p>
                </Card>
              ) : (
                <div className="space-y-2">
                  {myTeams.map((t) => (
                    <Link
                      key={t.id}
                      to={`/teams/${t.id}`}
                      className="flex items-center gap-3 p-3 border border-ink-border bg-ink-elevated hover:border-lime/40 transition-colors group"
                    >
                      <div className="w-9 h-9 bg-gradient-to-br from-lime/20 to-magenta/20 border border-lime/40 flex items-center justify-center shrink-0">
                        <span className="text-xs font-mono font-bold text-lime">{t.avatar}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-mono text-xs text-bone group-hover:text-lime transition-colors truncate">
                          {t.name}
                        </div>
                        <div className="font-mono text-[10px] text-bone-faint uppercase">
                          {t.myRole} · {t.memberCount} 人
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              )
            ) : (
              <Card className="p-4 text-center">
                <LogIn className="w-5 h-5 text-bone-faint mx-auto mb-2" />
                <p className="font-mono text-xs text-bone-faint mb-3">登录后查看你的团队</p>
                <Link to="/login" className="btn-ghost !py-1.5 !px-3 !text-[11px]">
                  去登录
                </Link>
              </Card>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function TeamCard({ team, index }: { team: Team; index: number }) {
  const visMeta = VISIBILITY_META[team.visibility];
  const VisIcon = visMeta.icon;
  const isMember = team.myStatus === "active";

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.03, 0.3) }}
    >
      <Link to={`/teams/${team.id}`}>
        <Card hover glow="lime" className="p-5 h-full flex flex-col">
          <div className="flex items-start gap-3 mb-3">
            <div className="w-12 h-12 bg-gradient-to-br from-lime/20 to-magenta/20 border border-lime/40 flex items-center justify-center shrink-0">
              <span className="text-base font-mono font-bold text-lime">{team.avatar}</span>
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="font-display font-bold text-base text-bone group-hover:text-lime transition-colors truncate">
                {team.name}
              </h3>
              <div className="flex items-center gap-2 mt-1">
                <span className={`flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider ${visMeta.color}`}>
                  <VisIcon className="w-3 h-3" />
                  {visMeta.label}
                </span>
                <span className="font-mono text-[10px] text-bone-faint">· {team.memberCount} 人</span>
                {isMember && (
                  <span className="font-mono text-[10px] text-lime border border-lime/40 px-1">成员</span>
                )}
              </div>
            </div>
          </div>
          <p className="font-mono text-xs text-bone-muted line-clamp-2 flex-1">
            {team.description || "// 暂无简介"}
          </p>
          <div className="mt-3 pt-3 border-t border-ink-border flex items-center justify-between">
            <span className="font-mono text-[10px] text-bone-faint">
              拥有者: {team.ownerUsername ?? "—"}
            </span>
            <span className="font-mono text-[10px] text-bone-faint">
              {new Date(team.createdAt).toLocaleDateString("zh-CN")}
            </span>
          </div>
        </Card>
      </Link>
    </motion.div>
  );
}
