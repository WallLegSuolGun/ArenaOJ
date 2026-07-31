import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Search, X, Filter, ChevronRight, CheckCircle2, Circle, Clock, Terminal, Star, EyeOff, Eye, Users } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { api } from "@/lib/api";
import type { Problem, Difficulty } from "@/types";
import { DifficultyTag } from "@/components/ui/Tags";
import { Card } from "@/components/ui/Card";
import { useModal } from "@/components/ui/Modal";
import { cn, difficultyColor } from "@/lib/utils";
import Pagination from "@/components/ui/Pagination";

const PAGE_SIZE = 20;

const DIFFICULTIES: { value: Difficulty; label: string }[] = [
  { value: "Beginner",    label: "入门" },
  { value: "EasyMinus",   label: "普及-" },
  { value: "Easy",        label: "普及" },
  { value: "MediumMinus", label: "提高-" },
  { value: "Medium",      label: "提高" },
  { value: "Hard",        label: "省选" },
  { value: "Expert",      label: "NOI" },
];

export default function Problems() {
  const { problemFilter, setProblemFilter, isAuthenticated, currentUser } = useAppStore();
  const modal = useModal();
  const [problems, setProblems] = useState<Problem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  // 收藏筛选 tab：all = 全部；favorites = 仅显示已收藏
  const [showFavorites, setShowFavorites] = useState(false);
  // 搜索输入本地状态，与 problemFilter.search 解耦以避免每次按键触发请求导致闪烁
  const [searchInput, setSearchInput] = useState(problemFilter.search ?? "");
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 收藏操作中的题目 ID（用于按钮 loading 状态显示）
  const [favoritePending, setFavoritePending] = useState<Set<number>>(new Set());
  // 动态标签列表（从数据库拉取，避免使用 mockData 硬编码的 TAGS 导致筛选失效）
  const [tagList, setTagList] = useState<{ name: string; count: number }[]>([]);
  // 各难度题目数量（忽略难度筛选，尊重搜索/收藏）
  const [diffCounts, setDiffCounts] = useState<Record<string, number>>({});
  const [diffTotal, setDiffTotal] = useState(0);
  // 管理员/出题人：是否仅查看隐藏题目
  const isAdmin = currentUser?.role === "admin" || currentUser?.role === "problem_setter";
  const [showHiddenOnly, setShowHiddenOnly] = useState(false);

  // 拉取数据库实际在用的标签列表
  // 当难度/搜索变化时重新拉取，让标签 count 反映当前筛选条件下的题目数
  // search 用防抖避免每次按键都请求
  useEffect(() => {
    const t = setTimeout(() => {
      (async () => {
        try {
          const list = await api.getProblemTags({
            difficulty: problemFilter.difficulty,
            search: problemFilter.search,
          });
          setTagList(list);
        } catch (e) {
          console.error("拉取标签列表失败:", e);
        }
      })();
    }, 300);
    return () => clearTimeout(t);
  }, [problemFilter.difficulty, problemFilter.search]);

  // 拉取各难度题目数量（忽略难度筛选本身，避免切换难度时其他难度 count 变 0）
  useEffect(() => {
    const t = setTimeout(() => {
      (async () => {
        try {
          const res = await api.getDifficultyCounts({
            search: problemFilter.search,
            favorites: showFavorites,
            userId: currentUser?.id,
          });
          setDiffCounts(res.counts);
          setDiffTotal(res.total);
        } catch (e) {
          console.error("拉取难度统计失败:", e);
        }
      })();
    }, 300);
    return () => clearTimeout(t);
  }, [problemFilter.search, showFavorites, currentUser?.id]);

  // 输入框值变化：debounce 300ms 后同步到 problemFilter.search（触发实际查询）
  useEffect(() => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      // 仅在值真正变化时更新，避免无谓重渲染
      if ((problemFilter.search ?? "") !== searchInput) {
        setProblemFilter({ search: searchInput });
      }
    }, 300);
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
    // 故意不把 problemFilter.search 放入依赖，否则回写会触发循环
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        // 多 tag 时只传第一个（后端目前只支持单 tag 过滤）
        const tag = problemFilter.tags[0];
        const res = await api.getProblemsPaged({
          difficulty: problemFilter.difficulty,
          search: problemFilter.search,
          tag,
          page,
          pageSize: PAGE_SIZE,
          favorites: showFavorites,
          hiddenOnly: isAdmin && showHiddenOnly,
        });
        setProblems(res.items);
        setTotal(res.total);
        setTotalPages(res.totalPages);
      } catch (e) {
        console.error(e);
        setProblems([]);
        setTotal(0);
        setTotalPages(1);
      } finally {
        setLoading(false);
      }
    })();
  }, [problemFilter.difficulty, problemFilter.search, problemFilter.tags, page, showFavorites, showHiddenOnly, isAdmin]);

  // 筛选条件变化时重置到第 1 页
  useEffect(() => {
    setPage(1);
  }, [problemFilter.difficulty, problemFilter.search, problemFilter.tags, showFavorites, showHiddenOnly]);

  // 收藏/取消收藏题目（局部更新状态，避免重新拉列表）
  const handleToggleFavorite = async (problem: Problem) => {
    if (!isAuthenticated) {
      // 未登录时跳转登录页（通过 alert 提示）
      await modal.alert({ message: "请先登录后再收藏题目", variant: "info" });
      return;
    }
    const id = problem.id;
    const wasFavorited = !!problem.isFavorited;
    // 乐观更新
    setProblems((prev) =>
      prev.map((p) => (p.id === id ? { ...p, isFavorited: !wasFavorited } : p)),
    );
    setFavoritePending((prev) => new Set(prev).add(id));
    try {
      if (wasFavorited) {
        await api.unfavoriteProblem(id);
      } else {
        await api.favoriteProblem(id);
      }
    } catch (e) {
      // 失败时回滚
      setProblems((prev) =>
        prev.map((p) => (p.id === id ? { ...p, isFavorited: wasFavorited } : p)),
      );
      await modal.alert({ message: `操作失败：${(e as Error).message}`, variant: "danger" });
    } finally {
      setFavoritePending((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const filtered = problems; // 保留变量名兼容旧模板
  const safePage = Math.min(page, totalPages);
  const paged = problems;

  const toggleTag = (tag: string) => {
    setProblemFilter({
      tags: problemFilter.tags.includes(tag)
        ? problemFilter.tags.filter((t) => t !== tag)
        : [...problemFilter.tags, tag],
    });
  };

  return (
    <div className="container mx-auto max-w-7xl px-4 lg:px-6 py-8">
      {/* 头部 */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-3">
          <Filter className="w-4 h-4 text-lime" />
          <span className="font-mono text-xs uppercase tracking-ultra-wide text-bone-muted">
            PROBLEM SET / 题库
          </span>
        </div>
        <div className="flex items-baseline justify-between flex-wrap gap-3 mb-2">
          <h1 className="font-display font-bold text-4xl md:text-5xl text-bone">
            题目<span className="text-lime text-glow-lime">列表</span>
          </h1>
          {/* 视图切换：全部 / 仅收藏 */}
          {isAuthenticated && (
            <div className="flex gap-1 border border-ink-border">
              <button
                onClick={() => setShowFavorites(false)}
                className={cn(
                  "px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider transition-colors",
                  !showFavorites ? "bg-lime/15 text-lime" : "text-bone-muted hover:text-bone hover:bg-white/5",
                )}
              >
                全部题目
              </button>
              <button
                onClick={() => setShowFavorites(true)}
                className={cn(
                  "px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider flex items-center gap-1.5 transition-colors",
                  showFavorites ? "bg-lime/15 text-lime" : "text-bone-muted hover:text-bone hover:bg-white/5",
                )}
              >
                <Star className={cn("w-3 h-3", showFavorites && "fill-lime")} />
                我的收藏
              </button>
            </div>
          )}
          {/* 管理员/出题人：仅查看隐藏题目 */}
          {isAdmin && (
            <button
              onClick={() => setShowHiddenOnly((v) => !v)}
              className={cn(
                "px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider flex items-center gap-1.5 border transition-colors",
                showHiddenOnly
                  ? "bg-flame/15 border-flame/40 text-flame"
                  : "border-ink-border text-bone-muted hover:text-bone hover:bg-white/5",
              )}
              title="仅显示隐藏题目（仅管理员/出题人可见）"
            >
              {showHiddenOnly ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
              仅隐藏
            </button>
          )}
        </div>
        <p className="font-mono text-sm text-bone-faint">
          // {total} PROBLEMS · SEARCH · FILTER · SOLVE
        </p>
      </div>

      {/* 在线编辑器入口 */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-6"
      >
        <Link
          to="/playground"
          className="group block relative overflow-hidden border border-lime/30 bg-gradient-to-r from-lime/5 via-lime/10 to-transparent hover:border-lime/60 transition-all p-4"
        >
          {/* 装饰角标 */}
          <div className="absolute top-0 right-0 px-2 py-0.5 bg-lime/20 border-l border-b border-lime/40 font-mono text-[9px] uppercase tracking-wider text-lime">
            OPEN
          </div>

          <div className="flex items-center gap-4">
            {/* 图标 */}
            <div className="flex-shrink-0 w-12 h-12 border border-lime/40 bg-lime/10 flex items-center justify-center group-hover:bg-lime/20 transition-colors">
              <Terminal className="w-5 h-5 text-lime" />
            </div>

            {/* 文本 */}
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline gap-2 mb-0.5">
                <h3 className="font-display font-bold text-base text-bone group-hover:text-lime transition-colors">
                  在线编辑器
                </h3>
                <span className="font-mono text-[10px] text-bone-faint uppercase tracking-wider">
                  / PLAYGROUND
                </span>
              </div>
              <p className="font-mono text-xs text-bone-muted truncate">
                // 自由编写代码 · 多语言支持 · 自定义输入运行 · 草稿自动保存
              </p>
            </div>

            {/* 箭头 */}
            <ChevronRight className="w-5 h-5 text-lime flex-shrink-0 group-hover:translate-x-1 transition-transform" />
          </div>
        </Link>
      </motion.div>

      <div className="grid lg:grid-cols-[280px_1fr] gap-6">
        {/* 侧栏筛选 */}
        <aside className="lg:sticky lg:top-20 lg:self-start space-y-4">
          {/* 搜索 */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-bone-faint" />
            <input
              type="text"
              placeholder="搜索题目..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full bg-ink-elevated border border-ink-border pl-10 pr-3 py-2.5 font-mono text-sm text-bone placeholder:text-bone-faint focus:outline-none focus:border-lime/40 focus:shadow-glow-sm-lime transition-all"
            />
            {searchInput && (
              <button
                onClick={() => setSearchInput("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-bone-faint hover:text-bone"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* 难度筛选 */}
          <Card className="p-4">
            <h3 className="font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint mb-3">
              ▸ DIFFICULTY
            </h3>
            <div className="space-y-1.5">
              <FilterRow
                active={!problemFilter.difficulty}
                onClick={() => setProblemFilter({ difficulty: undefined })}
                label="全部"
                count={diffTotal}
                color="text-bone"
              />
              {DIFFICULTIES.map((d) => {
                return (
                  <FilterRow
                    key={d.value}
                    active={problemFilter.difficulty === d.value}
                    onClick={() =>
                      setProblemFilter({
                        difficulty: problemFilter.difficulty === d.value ? undefined : d.value,
                      })
                    }
                    label={d.label}
                    count={diffCounts[d.value] ?? 0}
                    color={difficultyColor(d.value)}
                  />
                );
              })}
            </div>
          </Card>

          {/* 标签 */}
          <Card className="p-4">
            <h3 className="font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint mb-3">
              ▸ TAGS
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {tagList.length === 0 && (
                <span className="font-mono text-[10px] text-bone-faint">暂无标签</span>
              )}
              {tagList.slice(0, 24).map((tag) => {
                const active = problemFilter.tags.includes(tag.name);
                return (
                  <button
                    key={tag.name}
                    onClick={() => toggleTag(tag.name)}
                    className={cn(
                      "px-2 py-1 text-[11px] font-mono uppercase tracking-wider border transition-all",
                      active
                        ? "bg-lime/15 border-lime/40 text-lime"
                        : "border-ink-border text-bone-muted hover:border-lime/30 hover:text-bone",
                    )}
                    title={`${tag.count} 题`}
                  >
                    {tag.name}
                    <span className="ml-1 opacity-50">{tag.count}</span>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* 重置 */}
          {(problemFilter.difficulty || problemFilter.tags.length > 0 || problemFilter.search) && (
            <button
              onClick={() => {
                setSearchInput("");
                setProblemFilter({ difficulty: undefined, tags: [], search: "" });
              }}
              className="w-full btn-danger !py-2 !text-xs"
            >
              清除筛选
            </button>
          )}
        </aside>

        {/* 题目列表 */}
        <div>
          {loading ? (
            <div className="space-y-2">
              {[...Array(8)].map((_, i) => (
                <div key={i} className="h-16 bg-ink-elevated animate-pulse border border-ink-border" />
              ))}
            </div>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-ink-border bg-ink-panel/60">
                      <th className="text-left px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint w-16">#</th>
                      <th className="text-left px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint">标题</th>
                      <th className="text-left px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint w-24">难度</th>
                      <th className="text-left px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint w-32 hidden md:table-cell">标签</th>
                      <th className="text-center px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint w-20 hidden sm:table-cell">状态</th>
                      <th className="text-right px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint w-24">通过率</th>
                      <th className="text-right px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint w-16"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((p, i) => (
                      <ProblemRow
                        key={p.id}
                        problem={p}
                        index={i}
                        isAuthenticated={isAuthenticated}
                        onToggleFavorite={handleToggleFavorite}
                        favoritePending={favoritePending.has(p.id)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
              {totalPages > 1 && (
                <div className="px-4 py-3 border-t border-ink-border">
                  <Pagination
                    page={safePage}
                    totalPages={totalPages}
                    onPageChange={setPage}
                    label={`共 ${total} 题 · 第 ${safePage} / ${totalPages} 页`}
                  />
                </div>
              )}
            </Card>
          )}

          {!loading && filtered.length === 0 && (
            <div className="text-center py-20">
              <div className="font-display text-6xl text-stroke-bone mb-4">∅</div>
              <p className="font-mono text-sm text-bone-faint">
                // NO PROBLEMS MATCH CURRENT FILTER
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ProblemRow({
  problem, index, isAuthenticated, onToggleFavorite, favoritePending,
}: {
  problem: Problem;
  index: number;
  isAuthenticated: boolean;
  onToggleFavorite: (p: Problem) => void;
  favoritePending: boolean;
}) {
  return (
    <motion.tr
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: Math.min(index * 0.02, 0.4) }}
      className="border-b border-ink-border/50 hover:bg-lime/5 group transition-colors"
    >
      <td className="px-4 py-3.5">
        <span className="font-mono text-xs text-bone-faint group-hover:text-lime transition-colors">
          {problem.id.toString().padStart(4, "0")}
        </span>
      </td>
      <td className="px-4 py-3.5">
        <Link to={`/problems/${problem.id}`} className="block">
          <div className="flex items-center gap-2 mb-0.5">
            {problem.isHidden && (
              <span
                title="隐藏题目（仅比赛报名者可见）"
                className="inline-flex items-center gap-0.5 px-1 py-0.5 bg-flame/15 border border-flame/40 text-flame font-mono text-[9px] uppercase"
              >
                <EyeOff className="w-2.5 h-2.5" />
                HIDDEN
              </span>
            )}
            {problem.teamId != null && (
              <span
                title={problem.teamVisibility === "team_only" ? "团队私有题目（仅团队成员可见）" : "团队公开题目"}
                className="inline-flex items-center gap-0.5 px-1 py-0.5 bg-aqua/15 border border-aqua/40 text-aqua font-mono text-[9px] uppercase"
              >
                <Users className="w-2.5 h-2.5" />
                {problem.teamVisibility === "team_only" ? "TEAM" : "团队"}
              </span>
            )}
            <span className="font-mono text-sm text-bone group-hover:text-lime transition-colors">
              {problem.title}
            </span>
          </div>
          <div className="text-[10px] font-mono text-bone-faint">
            {problem.titleEn}
          </div>
        </Link>
      </td>
      <td className="px-4 py-3.5">
        <DifficultyTag difficulty={problem.difficulty} />
      </td>
      <td className="px-4 py-3.5 hidden md:table-cell">
        <div className="flex flex-wrap gap-1">
          {problem.tags.slice(0, 2).map((tag) => (
            <span key={tag} className="text-[10px] font-mono text-bone-faint">
              {tag}
            </span>
          ))}
          {problem.tags.length > 2 && (
            <span className="text-[10px] font-mono text-bone-faint">+{problem.tags.length - 2}</span>
          )}
        </div>
      </td>
      <td className="px-4 py-3.5 hidden sm:table-cell">
        <div className="flex items-center justify-center">
          {problem.userStatus === "AC" ? (
            <span title="已通过" className="inline-flex items-center gap-1 text-status-ac">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span className="font-mono text-[10px] uppercase tracking-wider">AC</span>
            </span>
          ) : problem.userStatus === "Tried" ? (
            <span title="尝试过（未通过）" className="inline-flex items-center gap-1 text-status-wa">
              <Circle className="w-3 h-3 fill-status-wa/30" />
              <span className="font-mono text-[10px] uppercase tracking-wider">试过</span>
            </span>
          ) : (
            <span title="未尝试" className="inline-flex items-center gap-1 text-bone-faint">
              <Circle className="w-3 h-3 opacity-30" />
              <span className="font-mono text-[10px] uppercase tracking-wider">—</span>
            </span>
          )}
        </div>
      </td>
      <td className="px-4 py-3.5 text-right">
        <div className="flex items-center justify-end gap-2">
          <div className="w-12 h-1 bg-ink-border overflow-hidden">
            <div
              className="h-full bg-lime"
              style={{ width: `${problem.acceptance}%` }}
            />
          </div>
          <span className="font-mono text-xs text-bone-muted w-12 text-right">
            {problem.acceptance.toFixed(1)}%
          </span>
        </div>
      </td>
      <td className="px-4 py-3.5">
        <div className="flex items-center justify-end gap-2">
          {/* 收藏按钮（仅登录用户） */}
          {isAuthenticated && (
            <button
              onClick={() => onToggleFavorite(problem)}
              disabled={favoritePending}
              title={problem.isFavorited ? "取消收藏" : "收藏题目"}
              className={cn(
                "p-1 transition-colors disabled:opacity-50",
                problem.isFavorited
                  ? "text-lime hover:text-lime/80"
                  : "text-bone-faint hover:text-lime",
              )}
            >
              <Star className={cn("w-3.5 h-3.5", problem.isFavorited && "fill-lime")} />
            </button>
          )}
          <Link to={`/problems/${problem.id}`}>
            <ChevronRight className="w-4 h-4 text-bone-faint group-hover:text-lime group-hover:translate-x-1 transition-all inline-block" />
          </Link>
        </div>
      </td>
    </motion.tr>
  );
}

function FilterRow({
  active, onClick, label, count, color,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count: number;
  color: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full flex items-center justify-between px-2 py-1.5 text-sm font-mono transition-all",
        active ? "bg-lime/10 text-lime" : `text-bone-muted hover:bg-white/5 ${color}`,
      )}
    >
      <span className="flex items-center gap-2">
        {active ? <CheckCircle2 className="w-3 h-3" /> : <Circle className="w-3 h-3 opacity-30" />}
        {label}
      </span>
      <span className="text-[10px] text-bone-faint">{count}</span>
    </button>
  );
}
