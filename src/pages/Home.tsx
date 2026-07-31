import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, Sparkles, Trophy, Swords, Activity } from "lucide-react";
import HomeHero from "@/components/home/HomeHero";
import ProblemCard, { DailyProblemCard } from "@/components/home/ProblemCard";
import ContestCard from "@/components/home/ContestCard";
import LeaderboardPreview from "@/components/home/LeaderboardPreview";
import { SectionTitle } from "@/components/ui/Card";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import type { Problem, Contest, LeaderboardEntry, HomeStats } from "@/types";

export default function Home() {
  const currentUser = useAppStore((s) => s.currentUser);

  const [stats, setStats] = useState<HomeStats | null>(null);
  const [daily, setDaily] = useState<Problem | null>(null);
  const [featured, setFeatured] = useState<Problem[]>([]);
  const [contests, setContests] = useState<Contest[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myRank, setMyRank] = useState<number | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [s, d, problems, cs, lb] = await Promise.all([
          api.getStats(),
          api.getDailyProblem(),
          api.getProblems(),
          api.getContests(),
          api.getLeaderboard(),
        ]);
        setStats(s);
        setDaily(d);
        // 精选：取前 6 个（按通过率倒序，凸显高质量题目）
        setFeatured(
          [...problems]
            .sort((a, b) => (b.acceptance ?? 0) - (a.acceptance ?? 0))
            .slice(0, 6),
        );
        setContests(
          cs.sort((a, b) => {
            const order = { ongoing: 0, upcoming: 1, ended: 2 } as const;
            return order[a.status] - order[b.status];
          }).slice(0, 4),
        );
        setLeaderboard(lb);
      } catch {
        // 静默失败，UI 会用空状态显示
      }
    })();
  }, []);

  // 从排行榜中找到当前用户的真实排名
  useEffect(() => {
    if (!currentUser || leaderboard.length === 0) {
      setMyRank(null);
      return;
    }
    const entry = leaderboard.find((e) => e.username === currentUser.username);
    setMyRank(entry?.rank ?? null);
  }, [currentUser, leaderboard]);

  const todaySubmissions = stats?.todaySubmissions ?? 0;
  const ongoingCount = stats?.ongoingContests ?? 0;
  const totalProblems = stats?.totalProblems ?? 0;
  const totalUsers = stats?.totalUsers ?? 0;

  const statCards = [
    { icon: Activity, label: "今日提交", value: todaySubmissions, color: "lime" as const, change: "LIVE" },
    { icon: Sparkles, label: "注册用户", value: totalUsers, color: "aqua" as const, change: "TOTAL" },
    { icon: Trophy, label: "题目总数", value: totalProblems, color: "flame" as const, change: "BANK" },
    { icon: Swords, label: "进行中比赛", value: ongoingCount, color: "magenta" as const, change: "NOW" },
  ];

  return (
    <div>
      <HomeHero stats={stats} />

      {/* 数据看板 */}
      <section className="container mx-auto max-w-7xl px-4 lg:px-6 -mt-8 relative z-20">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {statCards.map((stat, i) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.08, duration: 0.4 }}
              className="glass p-4 hover:border-white/10 transition-all"
            >
              <div className="flex items-center justify-between mb-3">
                <stat.icon className={`w-4 h-4 text-${stat.color}`} />
                <span className={`text-[10px] font-mono uppercase tracking-wider text-${stat.color}`}>
                  {stat.change}
                </span>
              </div>
              <div className={`font-display font-bold text-3xl text-${stat.color} mb-1`}>
                {stat.value.toLocaleString()}
              </div>
              <div className="font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint">
                {stat.label}
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* 每日一题 + 精选题目 */}
      <section className="container mx-auto max-w-7xl px-4 lg:px-6 mt-20">
        <SectionTitle icon={<Sparkles className="w-3 h-3 text-lime" />}>
          每日精选 / DAILY FEATURED
        </SectionTitle>

        {daily || featured.length > 0 ? (
          <>
            <div className="grid lg:grid-cols-3 gap-4 mb-6">
              {daily && (
                <div className="lg:col-span-1">
                  <DailyProblemCard problem={daily} />
                </div>
              )}
              <div className="lg:col-span-2 grid sm:grid-cols-2 gap-4">
                {featured.slice(0, 2).map((p, i) => (
                  <ProblemCard key={p.id} problem={p} index={i} />
                ))}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {featured.slice(2, 6).map((p, i) => (
                <ProblemCard key={p.id} problem={p} index={i} />
              ))}
            </div>
          </>
        ) : (
          <EmptyState text="暂无题目，去题库看看" to="/problems" cta="浏览题库" />
        )}

        <div className="flex justify-center mt-8">
          <Link to="/problems" className="btn-ghost group">
            查看全部题目
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </Link>
        </div>
      </section>

      {/* 比赛预告 */}
      <section className="container mx-auto max-w-7xl px-4 lg:px-6 mt-24">
        <SectionTitle icon={<Swords className="w-3 h-3 text-lime" />}>
          比赛预告 / UPCOMING CONTESTS
        </SectionTitle>
        {contests.length > 0 ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-2 gap-4">
            {contests.map((c, i) => (
              <ContestCard key={c.id} contest={c} index={i} />
            ))}
          </div>
        ) : (
          <EmptyState text="暂无比赛安排" to="/contests" cta="查看比赛" />
        )}
        <div className="flex justify-center mt-8">
          <Link to="/contests" className="btn-ghost group">
            查看全部比赛
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </Link>
        </div>
      </section>

      {/* 排行榜预览 */}
      <section className="container mx-auto max-w-7xl px-4 lg:px-6 mt-24">
        <SectionTitle icon={<Trophy className="w-3 h-3 text-lime" />}>
          全球排行榜 / TOP RANKED
        </SectionTitle>
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="glass p-5">
            <div className="flex items-center justify-between mb-4">
              <span className="font-mono text-xs uppercase tracking-ultra-wide text-bone-muted">
                TOP 5 CHAMPIONS
              </span>
              <span className="font-mono text-[10px] text-bone-faint">
                // UPDATED REALTIME
              </span>
            </div>
            {leaderboard.length > 0 ? (
              <LeaderboardPreview entries={leaderboard} />
            ) : (
              <div className="py-10 text-center font-mono text-xs text-bone-faint">
                暂无排行数据
              </div>
            )}
          </div>

          {/* 你的排名 */}
          <div className="glass p-5 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <span className="font-mono text-xs uppercase tracking-ultra-wide text-bone-muted">
                YOUR POSITION
              </span>
              {currentUser && (
                <span className="font-mono text-[10px] text-lime">
                  // {(currentUser.title ?? "UNRANKED").toUpperCase()}
                </span>
              )}
            </div>

            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              {currentUser ? (
                <>
                  <div className="font-display font-bold text-7xl text-lime text-glow-lime mb-2">
                    {myRank !== null ? `#${myRank}` : "—"}
                  </div>
                  <p className="font-mono text-sm text-bone mb-1">
                    {currentUser.username} 的当前排名
                  </p>
                  <p className="font-mono text-xs text-bone-faint mb-6">
                    RATING {currentUser.rating} / MAX {currentUser.maxRating}
                  </p>
                  <Link to={`/profile/${currentUser.username}`} className="btn-primary">
                    查看个人主页
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </>
              ) : (
                <>
                  <div className="font-display font-bold text-5xl text-bone-faint mb-2">
                    GUEST
                  </div>
                  <p className="font-mono text-sm text-bone-muted mb-6">
                    登录后查看你的排名
                  </p>
                  <Link to="/login" className="btn-primary">
                    立即登录
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function EmptyState({ text, to, cta }: { text: string; to: string; cta: string }) {
  return (
    <div className="glass p-10 flex flex-col items-center justify-center gap-4">
      <p className="font-mono text-sm text-bone-faint">{text}</p>
      <Link to={to} className="btn-ghost group">
        {cta}
        <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
      </Link>
    </div>
  );
}
