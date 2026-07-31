import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Trophy, TrendingUp, TrendingDown, Minus, Crown, Medal } from "lucide-react";
import { api } from "@/lib/api";
import type { LeaderboardEntry } from "@/types";
import { Card, SectionTitle } from "@/components/ui/Card";
import Avatar from "@/components/ui/Avatar";
import { cn } from "@/lib/utils";
import Pagination from "@/components/ui/Pagination";

const PAGE_SIZE = 20;

export default function Leaderboard() {
  const [top3, setTop3] = useState<LeaderboardEntry[]>([]);
  const [rest, setRest] = useState<LeaderboardEntry[]>([]);
  const [totalAll, setTotalAll] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  // Top 3 拉取（首页一次性，不随分页变化）
  useEffect(() => {
    (async () => {
      try {
        const res = await api.getLeaderboardPaged({ page: 1, pageSize: 3 });
        setTop3(res.items);
        setTotalAll(res.totalAll);
      } catch {
        setTop3([]);
      }
    })();
  }, []);

  // 第 4 名起分页拉取
  // 注意：当总用户数 ≤ 3 时，不应用 skip（避免表格空），直接展示所有用户
  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const skip = totalAll > 3 ? 3 : 0;
        const res = await api.getLeaderboardPaged({ page, pageSize: PAGE_SIZE, skip });
        setRest(res.items);
        setTotalPages(res.totalPages);
      } catch {
        setRest([]);
        setTotalPages(1);
      } finally {
        setLoading(false);
      }
    })();
  }, [page, totalAll]);

  const safePage = Math.min(page, totalPages);

  return (
    <div className="container mx-auto max-w-7xl px-4 lg:px-6 py-8">
      {/* 头部 */}
      <div className="mb-10">
        <SectionTitle icon={<Trophy className="w-3 h-3 text-lime" />}>
          GLOBAL LEADERBOARD / 全球排行榜
        </SectionTitle>
        <h1 className="font-display font-bold text-4xl md:text-5xl text-bone mt-4 mb-2">
          群雄<span className="text-lime text-glow-lime">争霸</span>
        </h1>
        <p className="font-mono text-sm text-bone-faint">
          // {totalAll} RATED PLAYERS · TOP 0.1% ELITE TIER
        </p>
      </div>

      {/* Top 3 颁奖台 */}
      {!loading && top3.length >= 3 && (
        <div className="grid sm:grid-cols-3 gap-4 mb-8">
          {/* 第二名 */}
          <PodiumCard entry={top3[1]} rank={2} delay={0.1} />
          {/* 第一名 */}
          <PodiumCard entry={top3[0]} rank={1} delay={0.2} highlight />
          {/* 第三名 */}
          <PodiumCard entry={top3[2]} rank={3} delay={0.3} />
        </div>
      )}

      {/* 完整排行表 */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-ink-border bg-ink-panel/60">
                <th className="text-left px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint w-16">排名</th>
                <th className="text-left px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint">用户</th>
                <th className="text-left px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint hidden sm:table-cell">头衔</th>
                <th className="text-right px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint">Rating</th>
                <th className="text-right px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint hidden sm:table-cell">最高</th>
                <th className="text-right px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint hidden md:table-cell">AC</th>
                <th className="text-right px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint hidden md:table-cell">AC率</th>
                <th className="text-right px-4 py-3 font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint w-20">趋势</th>
              </tr>
            </thead>
            <tbody>
              {rest.length === 0 && !loading && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center">
                    <p className="font-mono text-sm text-bone-faint">// 暂无排行数据，成为第一个上榜的玩家吧</p>
                  </td>
                </tr>
              )}
              {rest.map((entry, i) => (
                <LeaderboardRow key={entry.username} entry={entry} rank={entry.rank} index={i} />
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
              label={`第 ${safePage} / ${totalPages} 页`}
            />
          </div>
        )}
        {loading && (
          <div className="py-10 text-center">
            <div className="w-6 h-6 border-2 border-lime/30 border-t-lime animate-spin mx-auto" />
          </div>
        )}
      </Card>
    </div>
  );
}

function PodiumCard({ entry, rank, delay, highlight }: { entry: LeaderboardEntry; rank: number; delay: number; highlight?: boolean }) {
  const colors = {
    1: { color: "text-lime", bg: "bg-lime/10", border: "border-lime/40", icon: Crown, label: "冠军" },
    2: { color: "text-bone", bg: "bg-bone/10", border: "border-bone/30", icon: Medal, label: "亚军" },
    3: { color: "text-flame", bg: "bg-flame/10", border: "border-flame/40", icon: Trophy, label: "季军" },
  } as const;
  const cfg = colors[rank as 1 | 2 | 3];
  const Icon = cfg.icon;

  return (
    <motion.div
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.5 }}
    >
      <Link to={`/profile/${entry.username}`}>
        <Card className={cn("p-6 text-center group relative overflow-hidden", cfg.border, cfg.bg, highlight && "shadow-glow-lime")}>
          {/* 排名背景大字 */}
          <span
            aria-hidden
            className={cn("absolute -top-2 -right-2 font-display font-bold text-7xl opacity-10", cfg.color)}
          >
            #{rank}
          </span>
          <div className="relative">
            <Icon className={cn("w-8 h-8 mx-auto mb-3", cfg.color)} />
            <Avatar text={entry.avatar} size="xl" className="mx-auto mb-3" ring={highlight} />
            <h3 className="font-display font-bold text-lg text-bone group-hover:text-lime transition-colors mb-1">
              {entry.username}
            </h3>
            {entry.title && (
              <span className="inline-block text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 border border-ink-border text-bone-faint mb-3">
                {entry.title}
              </span>
            )}
            <div className={cn("font-display font-bold text-4xl mb-1", cfg.color)}>
              {entry.rating}
            </div>
            <span className="font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint">
              {cfg.label} · AC {entry.solved}
            </span>
          </div>
        </Card>
      </Link>
    </motion.div>
  );
}

function LeaderboardRow({ entry, rank, index }: { entry: LeaderboardEntry; rank: number; index: number }) {
  return (
    <motion.tr
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: Math.min(index * 0.02, 0.4) }}
      className="border-b border-ink-border/50 hover:bg-lime/5 transition-colors group"
    >
      <td className="px-4 py-3">
        <span className="font-display font-bold text-bone-muted">#{rank}</span>
      </td>
      <td className="px-4 py-3">
        <Link to={`/profile/${entry.username}`} className="flex items-center gap-2.5">
          <Avatar text={entry.avatar} size="sm" />
          <span className="font-mono text-sm text-bone group-hover:text-lime transition-colors">
            {entry.username}
          </span>
        </Link>
      </td>
      <td className="px-4 py-3 hidden sm:table-cell">
        {entry.title && (
          <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 border border-ink-border text-bone-faint">
            {entry.title}
          </span>
        )}
      </td>
      <td className="px-4 py-3 text-right">
        <span className="font-display font-bold text-lime">{entry.rating}</span>
      </td>
      <td className="px-4 py-3 text-right font-mono text-xs text-bone-muted hidden sm:table-cell">
        {entry.maxRating}
      </td>
      <td className="px-4 py-3 text-right font-mono text-xs text-bone-muted hidden md:table-cell">
        {entry.solved}
      </td>
      <td className="px-4 py-3 text-right font-mono text-xs text-bone-muted hidden md:table-cell">
        {entry.acRate}%
      </td>
      <td className="px-4 py-3 text-right">
        <div className="flex items-center justify-end gap-1 font-mono text-xs">
          {entry.trend === "up" && <TrendingUp className="w-3.5 h-3.5 text-lime" />}
          {entry.trend === "down" && <TrendingDown className="w-3.5 h-3.5 text-magenta" />}
          {entry.trend === "same" && <Minus className="w-3.5 h-3.5 text-bone-faint" />}
          <span className={entry.trend === "up" ? "text-lime" : entry.trend === "down" ? "text-magenta" : "text-bone-faint"}>
            {entry.trendValue}
          </span>
        </div>
      </td>
    </motion.tr>
  );
}
