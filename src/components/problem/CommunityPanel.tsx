/**
 * 题目社区面板：讨论区 + 题解区
 * 支持团队归属（创建时可选择归属团队，仅团队管理员可创建团队私有内容）
 */
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  MessageSquare, FileCode2, Heart, Trash2, Reply, Eye, EyeOff,
  Loader2, Send, AlertTriangle, Users, ChevronDown,
  ChevronRight, Award, Lock, Globe,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import { useModal } from "@/components/ui/Modal";
import type { Discussion, Solution, Language, Team, ResourceTeamVisibility } from "@/types";
import { Card } from "@/components/ui/Card";
import Avatar from "@/components/ui/Avatar";
import Markdown from "@/components/ui/Markdown";
import MarkdownEditor from "@/components/ui/MarkdownEditor";
import { cn, formatDateTime } from "@/lib/utils";

type Tab = "discussions" | "solutions";

interface Props {
  problemId: number;
  // 当前用户是否已 AC（用于题解撰写提示）
  hasAc: boolean;
}

export default function CommunityPanel({ problemId, hasAc }: Props) {
  const [tab, setTab] = useState<Tab>("discussions");

  return (
    <Card className="overflow-hidden">
      {/* 标签栏 */}
      <div className="flex items-center gap-1 border-b border-ink-border">
        <TabButton active={tab === "discussions"} onClick={() => setTab("discussions")} icon={MessageSquare}>
          讨论区
        </TabButton>
        <TabButton active={tab === "solutions"} onClick={() => setTab("solutions")} icon={FileCode2}>
          题解
        </TabButton>
      </div>

      <div className="p-4">
        {tab === "discussions" ? (
          <DiscussionsTab problemId={problemId} />
        ) : (
          <SolutionsTab problemId={problemId} hasAc={hasAc} />
        )}
      </div>
    </Card>
  );
}

function TabButton({
  active, onClick, icon: Icon, children,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof MessageSquare;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "relative px-4 py-2.5 font-mono text-xs uppercase tracking-wider transition-colors flex items-center gap-2 -mb-px border-b-2",
        active
          ? "text-lime border-lime"
          : "text-bone-muted border-transparent hover:text-bone hover:border-ink-border",
      )}
    >
      <Icon className="w-3.5 h-3.5" />
      {children}
    </button>
  );
}

// ============ 团队标签 ============
function TeamBadge({
  teamId, teamName, teamVisibility,
}: {
  teamId: number | null | undefined;
  teamName: string | null | undefined;
  teamVisibility?: ResourceTeamVisibility;
}) {
  if (teamId == null) return null;
  const isPrivate = teamVisibility === "team_only";
  return (
    <Link
      to={`/teams/${teamId}`}
      title={isPrivate ? `团队私有（仅 ${teamName ?? "团队"} 成员可见）` : `归属团队：${teamName ?? "团队"}`}
      className={cn(
        "inline-flex items-center gap-1 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider border transition-colors",
        isPrivate
          ? "bg-aqua/15 border-aqua/40 text-aqua hover:bg-aqua/25"
          : "bg-aqua/10 border-aqua/30 text-aqua/80 hover:bg-aqua/20",
      )}
    >
      {isPrivate ? <Lock className="w-2.5 h-2.5" /> : <Users className="w-2.5 h-2.5" />}
      {teamName ?? "TEAM"}
      {isPrivate && <span>ONLY</span>}
    </Link>
  );
}

// ============ 讨论区 ============
function DiscussionsTab({ problemId }: { problemId: number }) {
  const { currentUser, isAuthenticated } = useAppStore();
  const modal = useModal();
  const [discussions, setDiscussions] = useState<Discussion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [content, setContent] = useState("");
  const [isSpoiler, setIsSpoiler] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // 团队归属
  const [teamOptions, setTeamOptions] = useState<Team[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<number | null>(null);
  const [teamVisibility, setTeamVisibility] = useState<ResourceTeamVisibility>("public");
  // 回复状态
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyContent, setReplyContent] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.getDiscussions(problemId);
      setDiscussions(list);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [problemId]);

  useEffect(() => {
    load();
  }, [load]);

  // 加载当前用户可管理的团队列表（用于创建团队私有讨论）
  useEffect(() => {
    if (!isAuthenticated) {
      setTeamOptions([]);
      return;
    }
    api.getMyTeams().then((teams) => {
      // 仅显示当前用户为 owner/admin 的团队
      setTeamOptions(teams.filter((t) => t.myRole === "owner" || t.myRole === "admin"));
    }).catch(() => setTeamOptions([]));
  }, [isAuthenticated]);

  const handleCreate = async () => {
    const trimmed = content.trim();
    if (!trimmed) {
      await modal.alert({ message: "内容不能为空", variant: "warning" });
      return;
    }
    if (!isAuthenticated) {
      await modal.alert({ message: "请先登录后再发言", variant: "info" });
      return;
    }
    setSubmitting(true);
    try {
      const created = await api.createDiscussion(problemId, {
        content: trimmed,
        isSpoiler,
        teamId: selectedTeamId,
        teamVisibility: selectedTeamId != null ? teamVisibility : "public",
      });
      setDiscussions((list) => [created, ...list]);
      setContent("");
      setIsSpoiler(false);
      setSelectedTeamId(null);
      setTeamVisibility("public");
      setComposing(false);
    } catch (e) {
      await modal.alert({ message: `发布失败：${(e as Error).message}`, variant: "danger" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (parentId: string) => {
    const trimmed = replyContent.trim();
    if (!trimmed) {
      await modal.alert({ message: "回复内容不能为空", variant: "warning" });
      return;
    }
    setSubmitting(true);
    try {
      const created = await api.createDiscussion(problemId, {
        content: trimmed,
        parentId,
        teamId: selectedTeamId,
        teamVisibility: selectedTeamId != null ? teamVisibility : "public",
      });
      setDiscussions((list) =>
        list.map((d) =>
          d.id === parentId
            ? { ...d, replies: [...(d.replies ?? []), created], replyCount: d.replyCount + 1 }
            : d,
        ),
      );
      setReplyContent("");
      setReplyingTo(null);
    } catch (e) {
      await modal.alert({ message: `回复失败：${(e as Error).message}`, variant: "danger" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleLike = async (discussion: Discussion) => {
    if (!isAuthenticated) {
      await modal.alert({ message: "请先登录后再点赞", variant: "info" });
      return;
    }
    // 乐观更新
    const newLiked = !discussion.liked;
    const delta = newLiked ? 1 : -1;
    const updateOne = (d: Discussion) =>
      d.id === discussion.id
        ? { ...d, liked: newLiked, likeCount: Math.max(0, d.likeCount + delta) }
        : d;
    setDiscussions((list) =>
      list.map((d) => ({
        ...updateOne(d),
        replies: d.replies?.map(updateOne),
      })),
    );
    try {
      await api.toggleDiscussionLike(discussion.id);
    } catch (e) {
      // 回滚
      setDiscussions((list) =>
        list.map((d) => ({
          ...updateOne(d),
          replies: d.replies?.map(updateOne),
        })),
      );
      await modal.alert({ message: `操作失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await modal.confirm({
      title: "删除评论",
      message: "确认删除此评论？回复也会一并删除。",
      confirmText: "删除",
      variant: "danger",
    });
    if (!ok) return;
    try {
      await api.deleteDiscussion(id);
      setDiscussions((list) =>
        list
          .filter((d) => d.id !== id)
          .map((d) => ({
            ...d,
            replies: (d.replies ?? []).filter((r) => r.id !== id),
          })),
      );
    } catch (e) {
      await modal.alert({ message: `删除失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-8">
        <Loader2 className="w-5 h-5 text-lime animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 border border-magenta/30 bg-magenta/5 text-magenta font-mono text-xs">
        <AlertTriangle className="w-4 h-4 inline mr-1" />
        加载失败：{error}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 发表评论 */}
      {isAuthenticated ? (
        <div className="border border-ink-border bg-ink-base/50">
          {!composing ? (
            <button
              onClick={() => setComposing(true)}
              className="w-full px-3 py-2.5 text-left font-mono text-xs text-bone-faint hover:text-bone transition-colors"
            >
              + 发表评论...
            </button>
          ) : (
            <div className="p-3 space-y-3">
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="发表你的看法（支持纯文本，最多 8000 字）..."
                maxLength={8000}
                className="w-full bg-transparent px-2 py-2 font-mono text-sm text-bone min-h-[100px] focus:outline-none resize-y border border-ink-border focus:border-lime/40"
              />
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 font-mono text-[11px] text-bone-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isSpoiler}
                    onChange={(e) => setIsSpoiler(e.target.checked)}
                    className="accent-lime"
                  />
                  <EyeOff className="w-3 h-3" /> 包含剧透
                </label>
                <TeamSelector
                  teamOptions={teamOptions}
                  selectedTeamId={selectedTeamId}
                  onSelect={setSelectedTeamId}
                  teamVisibility={teamVisibility}
                  onVisibilityChange={setTeamVisibility}
                />
                <div className="flex-1" />
                <button
                  onClick={() => { setComposing(false); setContent(""); }}
                  className="btn-ghost !py-1.5 !px-3 !text-xs"
                >
                  取消
                </button>
                <button
                  onClick={handleCreate}
                  disabled={submitting || !content.trim()}
                  className="btn-primary !py-1.5 !px-3 !text-xs flex items-center gap-1.5"
                >
                  {submitting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                  发布
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="p-3 border border-ink-border bg-ink-base/30 text-center">
          <p className="font-mono text-xs text-bone-faint">
            <Link to="/login" className="text-lime hover:underline">登录</Link> 后参与讨论
          </p>
        </div>
      )}

      {/* 评论列表 */}
      {discussions.length === 0 ? (
        <div className="py-8 text-center">
          <MessageSquare className="w-8 h-8 text-bone-faint mx-auto mb-2" />
          <p className="font-mono text-xs text-bone-muted">暂无讨论</p>
          <p className="font-mono text-[10px] text-bone-faint mt-1">发表第一条评论开始讨论</p>
        </div>
      ) : (
        <div className="space-y-3">
          {discussions.map((d) => (
            <DiscussionItem
              key={d.id}
              discussion={d}
              currentUserId={currentUser?.id}
              isAdmin={currentUser?.role === "admin"}
              onLike={() => handleToggleLike(d)}
              onDelete={() => handleDelete(d.id)}
              onReply={() => { setReplyingTo(d.id); setReplyContent(""); }}
              isReplying={replyingTo === d.id}
              replyContent={replyContent}
              onReplyContentChange={setReplyContent}
              onSubmitReply={() => handleReply(d.id)}
              onCancelReply={() => setReplyingTo(null)}
              submitting={submitting}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function DiscussionItem({
  discussion, currentUserId, isAdmin, onLike, onDelete, onReply,
  isReplying, replyContent, onReplyContentChange, onSubmitReply, onCancelReply, submitting,
}: {
  discussion: Discussion;
  currentUserId?: string;
  isAdmin?: boolean;
  onLike: () => void;
  onDelete: () => void;
  onReply: () => void;
  isReplying: boolean;
  replyContent: string;
  onReplyContentChange: (v: string) => void;
  onSubmitReply: () => void;
  onCancelReply: () => void;
  submitting: boolean;
}) {
  const [revealed, setRevealed] = useState(!discussion.isSpoiler);
  const canDelete = currentUserId && (discussion.userId === currentUserId || isAdmin);

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="border border-ink-border bg-ink-base/30 p-3"
    >
      <div className="flex items-start gap-3">
        <Avatar text={discussion.username} size="sm" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <Link to={`/user/${discussion.username}`} className="font-mono text-xs text-bone hover:text-lime transition-colors">
              {discussion.username}
            </Link>
            <span className="font-mono text-[10px] text-bone-faint">{formatDateTime(discussion.createdAt)}</span>
            {discussion.isSpoiler && (
              <span className="inline-flex items-center gap-0.5 px-1 py-0.5 bg-flame/15 border border-flame/40 text-flame font-mono text-[9px] uppercase">
                <EyeOff className="w-2.5 h-2.5" /> SPOILER
              </span>
            )}
            <TeamBadge
              teamId={discussion.teamId}
              teamName={discussion.teamName}
              teamVisibility={discussion.teamVisibility}
            />
          </div>

          {discussion.isSpoiler && !revealed ? (
            <button
              onClick={() => setRevealed(true)}
              className="w-full text-left p-2 border border-flame/30 bg-flame/5 font-mono text-[11px] text-flame/80 hover:bg-flame/10 transition-colors"
            >
              <Eye className="w-3 h-3 inline mr-1" />
              此评论包含剧透，点击显示
            </button>
          ) : (
            <div className="text-sm text-bone-muted leading-relaxed whitespace-pre-wrap break-words">
              {discussion.content}
            </div>
          )}

          {/* 操作栏 */}
          <div className="flex items-center gap-3 mt-2">
            <button
              onClick={onLike}
              className={cn(
                "inline-flex items-center gap-1 font-mono text-[11px] transition-colors",
                discussion.liked ? "text-magenta" : "text-bone-faint hover:text-magenta",
              )}
            >
              <Heart className={cn("w-3 h-3", discussion.liked && "fill-magenta")} />
              {discussion.likeCount}
            </button>
            <button
              onClick={onReply}
              className="inline-flex items-center gap-1 font-mono text-[11px] text-bone-faint hover:text-lime transition-colors"
            >
              <Reply className="w-3 h-3" />
              {discussion.replyCount > 0 ? discussion.replyCount : "回复"}
            </button>
            {canDelete && (
              <button
                onClick={onDelete}
                className="inline-flex items-center gap-1 font-mono text-[11px] text-bone-faint hover:text-magenta transition-colors ml-auto"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* 回复输入框 */}
          {isReplying && (
            <div className="mt-3 pt-3 border-t border-ink-border space-y-2">
              <textarea
                value={replyContent}
                onChange={(e) => onReplyContentChange(e.target.value)}
                placeholder={`回复 @${discussion.username}...`}
                maxLength={8000}
                className="w-full bg-transparent px-2 py-2 font-mono text-xs text-bone min-h-[60px] focus:outline-none resize-y border border-ink-border focus:border-lime/40"
              />
              <div className="flex justify-end gap-2">
                <button onClick={onCancelReply} className="btn-ghost !py-1 !px-2.5 !text-[11px]">取消</button>
                <button
                  onClick={onSubmitReply}
                  disabled={submitting || !replyContent.trim()}
                  className="btn-primary !py-1 !px-2.5 !text-[11px] flex items-center gap-1"
                >
                  {submitting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                  回复
                </button>
              </div>
            </div>
          )}

          {/* 回复列表 */}
          {discussion.replies && discussion.replies.length > 0 && (
            <div className="mt-3 pt-3 border-t border-ink-border space-y-2.5">
              {discussion.replies.map((r) => {
                const canDeleteReply = currentUserId && (r.userId === currentUserId || isAdmin);
                return (
                  <div key={r.id} className="flex items-start gap-2.5">
                    <Avatar text={r.username} size="sm" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-0.5">
                        <Link to={`/user/${r.username}`} className="font-mono text-[11px] text-bone hover:text-lime transition-colors">
                          {r.username}
                        </Link>
                        <span className="font-mono text-[10px] text-bone-faint">{formatDateTime(r.createdAt)}</span>
                        <TeamBadge
                          teamId={r.teamId}
                          teamName={r.teamName}
                          teamVisibility={r.teamVisibility}
                        />
                      </div>
                      <div className="text-xs text-bone-muted leading-relaxed whitespace-pre-wrap break-words">
                        {r.content}
                      </div>
                      <div className="flex items-center gap-3 mt-1">
                        <button
                          onClick={onLike}
                          className={cn(
                            "inline-flex items-center gap-1 font-mono text-[10px] transition-colors",
                            r.liked ? "text-magenta" : "text-bone-faint hover:text-magenta",
                          )}
                        >
                          <Heart className={cn("w-2.5 h-2.5", r.liked && "fill-magenta")} />
                          {r.likeCount}
                        </button>
                        {canDeleteReply && (
                          <button
                            onClick={onDelete}
                            className="inline-flex items-center gap-1 font-mono text-[10px] text-bone-faint hover:text-magenta transition-colors"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}

// ============ 题解区 ============
function SolutionsTab({ problemId, hasAc }: { problemId: number; hasAc: boolean }) {
  const { currentUser, isAuthenticated } = useAppStore();
  const modal = useModal();
  const [solutions, setSolutions] = useState<Solution[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [language, setLanguage] = useState<Language | "">("");
  const [submitting, setSubmitting] = useState(false);
  // 团队归属
  const [teamOptions, setTeamOptions] = useState<Team[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<number | null>(null);
  const [teamVisibility, setTeamVisibility] = useState<ResourceTeamVisibility>("public");
  // 展开的题解
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [expandedContent, setExpandedContent] = useState<string>("");
  const [loadingContent, setLoadingContent] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.getSolutions(problemId);
      setSolutions(list);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [problemId]);

  useEffect(() => {
    load();
  }, [load]);

  // 加载可管理团队
  useEffect(() => {
    if (!isAuthenticated) {
      setTeamOptions([]);
      return;
    }
    api.getMyTeams().then((teams) => {
      setTeamOptions(teams.filter((t) => t.myRole === "owner" || t.myRole === "admin"));
    }).catch(() => setTeamOptions([]));
  }, [isAuthenticated]);

  const handleCreate = async () => {
    const t = title.trim();
    const c = content.trim();
    if (!c) {
      await modal.alert({ message: "题解内容不能为空", variant: "warning" });
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.createSolution(problemId, {
        title: t || "Untitled",
        content: c,
        language: language || null,
        teamId: selectedTeamId,
        teamVisibility: selectedTeamId != null ? teamVisibility : "public",
      });
      if (res.ok) {
        await load();
        setTitle(""); setContent(""); setLanguage("");
        setSelectedTeamId(null); setTeamVisibility("public");
        setComposing(false);
        // 提示用户题解需等待审核
        await modal.alert({
          message: "题解已提交，等待管理员审核通过后将公开显示。审核前仅你自己可见。",
          variant: "info",
        });
      }
    } catch (e) {
      await modal.alert({ message: `发布失败：${(e as Error).message}`, variant: "danger" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleLike = async (solution: Solution) => {
    if (!isAuthenticated) {
      await modal.alert({ message: "请先登录后再点赞", variant: "info" });
      return;
    }
    const newLiked = !solution.liked;
    const delta = newLiked ? 1 : -1;
    setSolutions((list) =>
      list.map((s) =>
        s.id === solution.id
          ? { ...s, liked: newLiked, likeCount: Math.max(0, s.likeCount + delta) }
          : s,
      ),
    );
    try {
      await api.toggleSolutionLike(solution.id);
    } catch (e) {
      // 回滚
      setSolutions((list) =>
        list.map((s) =>
          s.id === solution.id
            ? { ...s, liked: solution.liked, likeCount: solution.likeCount }
            : s,
        ),
      );
      await modal.alert({ message: `操作失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await modal.confirm({
      title: "删除题解",
      message: "确认删除此题解？此操作不可撤销。",
      confirmText: "删除",
      variant: "danger",
    });
    if (!ok) return;
    try {
      await api.deleteSolution(id);
      setSolutions((list) => list.filter((s) => s.id !== id));
      if (expandedId === id) setExpandedId(null);
    } catch (e) {
      await modal.alert({ message: `删除失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  const handleExpand = async (solution: Solution) => {
    if (expandedId === solution.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(solution.id);
    // 列表只返回内容片段，展开时拉取完整内容
    if (!solution.content || solution.content.length < 200) {
      // 可能已经包含完整内容，直接用
      setExpandedContent(solution.content);
      return;
    }
    setLoadingContent(true);
    try {
      const full = await api.getSolution(solution.id);
      setExpandedContent(full.content);
    } catch (e) {
      setExpandedContent(solution.content);
    } finally {
      setLoadingContent(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-8">
        <Loader2 className="w-5 h-5 text-lime animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 border border-magenta/30 bg-magenta/5 text-magenta font-mono text-xs">
        <AlertTriangle className="w-4 h-4 inline mr-1" />
        加载失败：{error}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 撰写题解 */}
      {isAuthenticated ? (
        hasAc ? (
          <div className="border border-ink-border bg-ink-base/50">
            {!composing ? (
              <button
                onClick={() => setComposing(true)}
                className="w-full px-3 py-2.5 text-left font-mono text-xs text-bone-faint hover:text-bone transition-colors"
              >
                + 撰写题解...
              </button>
            ) : (
              <div className="p-3 space-y-3">
                <div className="grid sm:grid-cols-2 gap-2">
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="题解标题（可选）"
                    maxLength={128}
                    className="bg-transparent px-2 py-1.5 font-mono text-xs text-bone border border-ink-border focus:border-lime/40 focus:outline-none"
                  />
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as Language | "")}
                    className="bg-transparent px-2 py-1.5 font-mono text-xs text-bone border border-ink-border focus:border-lime/40 focus:outline-none"
                  >
                    <option value="">不指定语言</option>
                    <option value="C++">C++</option>
                    <option value="Python">Python</option>
                    <option value="Java">Java</option>
                    <option value="JavaScript">JavaScript</option>
                  </select>
                </div>
                <MarkdownEditor value={content} onChange={setContent} minHeight="240px" />
                <div className="flex flex-wrap items-center gap-2">
                  <TeamSelector
                    teamOptions={teamOptions}
                    selectedTeamId={selectedTeamId}
                    onSelect={setSelectedTeamId}
                    teamVisibility={teamVisibility}
                    onVisibilityChange={setTeamVisibility}
                  />
                  <div className="flex-1" />
                  <button
                    onClick={() => { setComposing(false); setContent(""); setTitle(""); }}
                    className="btn-ghost !py-1.5 !px-3 !text-xs"
                  >
                    取消
                  </button>
                  <button
                    onClick={handleCreate}
                    disabled={submitting || !content.trim()}
                    className="btn-primary !py-1.5 !px-3 !text-xs flex items-center gap-1.5"
                  >
                    {submitting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                    发布题解
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="p-3 border border-flame/30 bg-flame/5 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-flame shrink-0" />
            <p className="font-mono text-xs text-flame/80">
              需要先 AC 此题才能撰写题解
            </p>
          </div>
        )
      ) : (
        <div className="p-3 border border-ink-border bg-ink-base/30 text-center">
          <p className="font-mono text-xs text-bone-faint">
            <Link to="/login" className="text-lime hover:underline">登录</Link> 后查看题解
          </p>
        </div>
      )}

      {/* 题解列表 */}
      {solutions.length === 0 ? (
        <div className="py-8 text-center">
          <FileCode2 className="w-8 h-8 text-bone-faint mx-auto mb-2" />
          <p className="font-mono text-xs text-bone-muted">暂无题解</p>
          <p className="font-mono text-[10px] text-bone-faint mt-1">AC 后撰写第一篇题解</p>
        </div>
      ) : (
        <div className="space-y-2">
          {solutions.map((s) => {
            const isExpanded = expandedId === s.id;
            const canDelete = currentUser && (s.authorId === currentUser.id || currentUser.role === "admin");
            return (
              <motion.div
                key={s.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="border border-ink-border bg-ink-base/30"
              >
                <button
                  onClick={() => handleExpand(s)}
                  className="w-full text-left p-3 hover:bg-ink-elevated/30 transition-colors"
                >
                  <div className="flex items-start gap-3">
                    <Avatar text={s.authorName} size="sm" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-0.5">
                        <Link
                          to={`/user/${s.authorName}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-mono text-xs text-bone hover:text-lime transition-colors"
                        >
                          {s.authorName}
                        </Link>
                        {s.isOfficial && (
                          <span className="inline-flex items-center gap-0.5 px-1 py-0.5 bg-lime/15 border border-lime/40 text-lime font-mono text-[9px] uppercase">
                            <Award className="w-2.5 h-2.5" /> OFFICIAL
                          </span>
                        )}
                        {/* 审核状态徽章：仅非 approved 状态显示，告知作者当前审核进度 */}
                        {s.reviewStatus === "pending" && (
                          <span
                            title="此题解正在等待管理员审核，审核通过后将对其他用户公开"
                            className="inline-flex items-center gap-0.5 px-1 py-0.5 bg-flame/15 border border-flame/40 text-flame font-mono text-[9px] uppercase"
                          >
                            审核中
                          </span>
                        )}
                        {s.reviewStatus === "rejected" && (
                          <span
                            title={s.reviewReason ? `管理员拒绝原因：${s.reviewReason}` : "此题解已被管理员拒绝公开"}
                            className="inline-flex items-center gap-0.5 px-1 py-0.5 bg-status-wa/15 border border-status-wa/40 text-status-wa font-mono text-[9px] uppercase"
                          >
                            已拒绝
                          </span>
                        )}
                        {s.language && (
                          <span className="px-1 py-0.5 bg-aqua/10 border border-aqua/30 text-aqua font-mono text-[9px] uppercase">
                            {s.language}
                          </span>
                        )}
                        <TeamBadge
                          teamId={s.teamId}
                          teamName={s.teamName}
                          teamVisibility={s.teamVisibility}
                        />
                        <span className="font-mono text-[10px] text-bone-faint">{formatDateTime(s.createdAt)}</span>
                        {isExpanded ? (
                          <ChevronDown className="w-3 h-3 text-bone-faint ml-auto" />
                        ) : (
                          <ChevronRight className="w-3 h-3 text-bone-faint ml-auto" />
                        )}
                      </div>
                      <div className="font-display text-sm text-bone mb-1 truncate">
                        {s.title || "Untitled"}
                      </div>
                      <div className="flex items-center gap-3 font-mono text-[10px] text-bone-faint">
                        <span className="flex items-center gap-0.5">
                          <Eye className="w-2.5 h-2.5" /> {s.viewCount}
                        </span>
                        <span className="flex items-center gap-0.5">
                          <Heart className={cn("w-2.5 h-2.5", s.liked && "fill-magenta text-magenta")} /> {s.likeCount}
                        </span>
                      </div>
                    </div>
                  </div>
                </button>

                <AnimatePresence>
                  {isExpanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="px-3 pb-3 pt-2 border-t border-ink-border">
                        {loadingContent ? (
                          <div className="flex justify-center py-4">
                            <Loader2 className="w-4 h-4 text-lime animate-spin" />
                          </div>
                        ) : (
                          <Markdown className="text-sm text-bone-muted leading-relaxed">
                            {expandedContent || s.content}
                          </Markdown>
                        )}
                        <div className="flex items-center gap-2 mt-3 pt-3 border-t border-ink-border">
                          <button
                            onClick={() => handleToggleLike(s)}
                            className={cn(
                              "inline-flex items-center gap-1 px-2 py-1 font-mono text-[11px] border transition-colors",
                              s.liked
                                ? "border-magenta/40 bg-magenta/10 text-magenta"
                                : "border-ink-border text-bone-muted hover:border-magenta/40 hover:text-magenta",
                            )}
                          >
                            <Heart className={cn("w-3 h-3", s.liked && "fill-magenta")} />
                            {s.liked ? "已赞" : "点赞"} ({s.likeCount})
                          </button>
                          {canDelete && (
                            <button
                              onClick={() => handleDelete(s.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 font-mono text-[11px] border border-ink-border text-bone-faint hover:text-magenta hover:border-magenta/40 transition-colors"
                            >
                              <Trash2 className="w-3 h-3" /> 删除
                            </button>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============ 团队选择器 ============
function TeamSelector({
  teamOptions, selectedTeamId, onSelect, teamVisibility, onVisibilityChange,
}: {
  teamOptions: Team[];
  selectedTeamId: number | null;
  onSelect: (id: number | null) => void;
  teamVisibility: ResourceTeamVisibility;
  onVisibilityChange: (v: ResourceTeamVisibility) => void;
}) {
  const [open, setOpen] = useState(false);

  if (teamOptions.length === 0) return null;

  const selected = teamOptions.find((t) => t.id === selectedTeamId);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "inline-flex items-center gap-1 px-2 py-1 font-mono text-[11px] border transition-colors",
          selected
            ? "border-aqua/40 bg-aqua/10 text-aqua"
            : "border-ink-border text-bone-faint hover:border-aqua/30 hover:text-aqua",
        )}
      >
        {selected ? <Lock className="w-3 h-3" /> : <Users className="w-3 h-3" />}
        {selected ? `归属 ${selected.name}` : "归属团队"}
        <ChevronDown className="w-3 h-3" />
      </button>

      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="absolute z-50 mt-1 w-64 bg-ink-elevated border border-ink-border shadow-2xl p-2"
            >
              <div className="font-mono text-[10px] uppercase tracking-wider text-bone-faint mb-1.5 px-1">
                归属团队（仅你可管理的团队）
              </div>
              <button
                type="button"
                onClick={() => { onSelect(null); setOpen(false); }}
                className={cn(
                  "w-full text-left px-2 py-1.5 font-mono text-[11px] flex items-center gap-2 hover:bg-ink-base/50 transition-colors",
                  selectedTeamId == null && "text-lime",
                )}
              >
                <Globe className="w-3 h-3" />
                无（全局公开）
              </button>
              {teamOptions.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => { onSelect(t.id); setOpen(false); }}
                  className={cn(
                    "w-full text-left px-2 py-1.5 font-mono text-[11px] flex items-center gap-2 hover:bg-ink-base/50 transition-colors",
                    selectedTeamId === t.id && "text-aqua",
                  )}
                >
                  <span className="w-5 h-5 inline-flex items-center justify-center bg-gradient-to-br from-lime/20 to-magenta/20 border border-lime/30 text-lime text-[10px]">
                    {t.avatar}
                  </span>
                  {t.name}
                  <span className="text-[9px] text-bone-faint ml-auto">{t.myRole}</span>
                </button>
              ))}

              {selectedTeamId != null && (
                <div className="mt-2 pt-2 border-t border-ink-border px-1">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-bone-faint mb-1">
                    可见性
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => onVisibilityChange("public")}
                      className={cn(
                        "flex-1 px-2 py-1 font-mono text-[10px] border transition-colors flex items-center justify-center gap-1",
                        teamVisibility === "public"
                          ? "border-lime/40 bg-lime/10 text-lime"
                          : "border-ink-border text-bone-faint hover:text-bone",
                      )}
                    >
                      <Globe className="w-2.5 h-2.5" /> 公开
                    </button>
                    <button
                      type="button"
                      onClick={() => onVisibilityChange("team_only")}
                      className={cn(
                        "flex-1 px-2 py-1 font-mono text-[10px] border transition-colors flex items-center justify-center gap-1",
                        teamVisibility === "team_only"
                          ? "border-aqua/40 bg-aqua/10 text-aqua"
                          : "border-ink-border text-bone-faint hover:text-bone",
                      )}
                    >
                      <Lock className="w-2.5 h-2.5" /> 仅团队
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
