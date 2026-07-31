import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer,
  RadarChart, PolarGrid, PolarAngleAxis, Radar, Legend,
} from "recharts";
import {
  Trophy, Target, GitBranch, Activity, Calendar, Award,
  Flame, Zap, Brain, Network, Gauge, Swords, Crown, Star, TrendingUp,
  KeyRound, X, History,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import type { User } from "@/types";
import { Card, SectionTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import Avatar from "@/components/ui/Avatar";
import CountUp from "@/components/ui/CountUp";
import { cn, formatDate, timeAgo } from "@/lib/utils";

const ACHIEVEMENT_ICONS: Record<string, typeof Trophy> = {
  Trophy, Flame, Zap, Award, Brain, Network, Gauge, Swords, Crown, Star,
};

export default function Profile() {
  const { username } = useParams();
  const { currentUser } = useAppStore();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // 修改密码 modal
  const [pwdOpen, setPwdOpen] = useState(false);
  const [oldPwd, setOldPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [pwdSubmitting, setPwdSubmitting] = useState(false);
  const [pwdError, setPwdError] = useState("");
  const [pwdSuccess, setPwdSuccess] = useState(false);

  const isOwnProfile = !!currentUser && !!username && currentUser.username === username;

  const handleChangePassword = async () => {
    setPwdError("");
    if (!oldPwd || !newPwd || !confirmPwd) {
      setPwdError("请填写所有字段");
      return;
    }
    if (newPwd.length < 6) {
      setPwdError("新密码至少 6 位");
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdError("两次输入的新密码不一致");
      return;
    }
    setPwdSubmitting(true);
    try {
      const result = await api.changePassword(oldPwd, newPwd);
      if (result.ok) {
        setPwdSuccess(true);
        setOldPwd(""); setNewPwd(""); setConfirmPwd("");
        setTimeout(() => {
          setPwdOpen(false);
          setPwdSuccess(false);
        }, 1500);
      } else {
        setPwdError(result.error || "修改失败");
      }
    } finally {
      setPwdSubmitting(false);
    }
  };

  useEffect(() => {
    if (!username) return;
    (async () => {
      setLoading(true);
      try {
        const u = await api.getUser(username);
        setUser(u);
      } finally {
        setLoading(false);
      }
    })();
  }, [username]);

  if (loading) {
    return (
      <div className="container mx-auto max-w-7xl px-4 py-20">
        <div className="animate-pulse space-y-4">
          <div className="h-32 bg-ink-elevated" />
          <div className="h-64 bg-ink-elevated" />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container mx-auto max-w-7xl px-4 py-20 text-center">
        <p className="font-mono text-bone-faint">// USER NOT FOUND</p>
      </div>
    );
  }

  // 准备图表数据
  const ratingData = user.ratingHistory.map((r, i) => ({
    name: `#${i + 1}`,
    rating: r.rating,
    contest: r.contestName,
  }));
  const radarData = Object.entries(user.tagStats).slice(0, 8).map(([tag, count]) => ({
    tag,
    count,
  }));

  return (
    <div className="container mx-auto max-w-7xl px-4 lg:px-6 py-6">
      {/* 头部 - 个人卡片 */}
      <Card className="p-6 mb-6 relative overflow-hidden">
        {/* 背景大字 */}
        <div
          aria-hidden
          className="absolute -right-4 -top-4 font-display font-bold text-[10rem] text-stroke-bone opacity-5 select-none"
        >
          {user.username.slice(0, 6).toUpperCase()}
        </div>

        <div className="relative grid lg:grid-cols-12 gap-6 items-center">
          {/* 头像与基本信息 */}
          <div className="lg:col-span-4 flex items-center gap-4">
            <Avatar text={user.avatar} size="xl" ring className="!w-24 !h-24 !text-3xl" />
            <div>
              <div className="flex items-center gap-2 mb-1">
                <h1 className="font-display font-bold text-2xl text-bone">
                  {user.username}
                </h1>
                {user.title && (
                  <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 border border-lime/40 text-lime bg-lime/5">
                    {user.title}
                  </span>
                )}
              </div>
              <p className="text-sm text-bone-muted max-w-md">{user.bio}</p>
              <div className="flex items-center gap-3 mt-2 text-xs font-mono text-bone-faint">
                <span className="flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  加入于 {formatDate(user.joinedAt)}
                </span>
                <span className="flex items-center gap-1">
                  <TrendingUp className="w-3 h-3" />
                  排名 #{user.rank}
                </span>
              </div>
            </div>
          </div>

          {/* 数据统计 */}
          <div className="lg:col-span-8 grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatBox icon={Trophy} label="RATING" value={user.rating} max={user.maxRating} color="lime" />
            <StatBox icon={Target} label="SOLVED" value={user.solvedCount} color="aqua" />
            <StatBox icon={GitBranch} label="SUBMISSIONS" value={user.submissionCount} color="flame" />
            <StatBox icon={Activity} label="AC RATE" value={user.acRate} suffix="%" color="magenta" />
            {isOwnProfile && (
              <button
                onClick={() => { setPwdOpen(true); setPwdError(""); setPwdSuccess(false); }}
                className="flex items-center justify-center gap-2 px-3 py-2 border border-ink-border hover:border-lime/40 hover:bg-lime/5 transition-colors font-mono text-xs uppercase tracking-wider text-bone-muted hover:text-lime"
              >
                <KeyRound className="w-3.5 h-3.5" />
                修改密码
              </button>
            )}
            <Link
              to={`/submissions?username=${encodeURIComponent(user.username)}`}
              className="flex items-center justify-center gap-2 px-3 py-2 border border-ink-border hover:border-lime/40 hover:bg-lime/5 transition-colors font-mono text-xs uppercase tracking-wider text-bone-muted hover:text-lime"
            >
              <History className="w-3.5 h-3.5" />
              查看全部提交
            </Link>
          </div>
        </div>
      </Card>

      {/* 修改密码 Modal */}
      {pwdOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-ink-panel border border-ink-border w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display font-bold text-lg text-bone flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-lime" />
                修改密码
              </h3>
              <button onClick={() => setPwdOpen(false)} className="text-bone-faint hover:text-bone">
                <X className="w-4 h-4" />
              </button>
            </div>
            {pwdSuccess ? (
              <p className="text-lime text-sm py-4 text-center">✓ 密码修改成功</p>
            ) : (
              <div className="space-y-3">
                <input
                  type="password"
                  placeholder="旧密码"
                  value={oldPwd}
                  onChange={(e) => setOldPwd(e.target.value)}
                  className="w-full bg-ink border border-ink-border px-3 py-2 text-bone focus:border-lime/40 outline-none"
                />
                <input
                  type="password"
                  placeholder="新密码（至少 6 位）"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  className="w-full bg-ink border border-ink-border px-3 py-2 text-bone focus:border-lime/40 outline-none"
                />
                <input
                  type="password"
                  placeholder="确认新密码"
                  value={confirmPwd}
                  onChange={(e) => setConfirmPwd(e.target.value)}
                  className="w-full bg-ink border border-ink-border px-3 py-2 text-bone focus:border-lime/40 outline-none"
                />
                {pwdError && <p className="text-magenta text-xs">{pwdError}</p>}
                <div className="flex gap-2 pt-2">
                  <Button
                    onClick={handleChangePassword}
                    disabled={pwdSubmitting}
                    className="flex-1"
                  >
                    {pwdSubmitting ? "提交中..." : "确认修改"}
                  </Button>
                  <button
                    onClick={() => setPwdOpen(false)}
                    className="px-4 py-2 border border-ink-border text-bone-muted hover:text-bone"
                  >
                    取消
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Rating 历史 */}
        <Card className="lg:col-span-2 p-5">
          <SectionTitle icon={<TrendingUp className="w-3 h-3 text-lime" />}>
            RATING 历史 / RATING TIMELINE
          </SectionTitle>
          <div className="h-64 mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={ratingData}>
                <defs>
                  <linearGradient id="ratingGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#BFFF00" stopOpacity={0.8} />
                    <stop offset="100%" stopColor="#BFFF00" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="name" tick={{ fill: "#484F58", fontSize: 10, fontFamily: "monospace" }} stroke="#1F2937" />
                <YAxis tick={{ fill: "#484F58", fontSize: 10, fontFamily: "monospace" }} stroke="#1F2937" domain={["dataMin - 100", "dataMax + 100"]} />
                <Tooltip
                  contentStyle={{
                    background: "#11161F",
                    border: "1px solid rgba(191,255,0,0.3)",
                    fontSize: "12px",
                    fontFamily: "monospace",
                  }}
                  labelStyle={{ color: "#BFFF00" }}
                  itemStyle={{ color: "#E6EDF3" }}
                />
                <Line
                  type="monotone"
                  dataKey="rating"
                  stroke="#BFFF00"
                  strokeWidth={2}
                  dot={{ fill: "#BFFF00", r: 4 }}
                  activeDot={{ r: 6, fill: "#FF2E88" }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          {/* 历史列表 */}
          <div className="mt-4 space-y-1 max-h-32 overflow-y-auto scrollbar-hide">
            {[...user.ratingHistory].reverse().map((r, i) => (
              <div key={i} className="flex items-center gap-3 px-2 py-1.5 text-xs font-mono hover:bg-white/5">
                <span className="text-bone-faint w-20">{formatDate(r.date)}</span>
                <span className="text-bone flex-1 truncate">{r.contestName}</span>
                <span className="text-bone-faint">#{r.rank}</span>
                <span className={cn(
                  "font-bold",
                  i < user.ratingHistory.length - 1 && r.rating > user.ratingHistory[user.ratingHistory.length - 2 - i].rating
                    ? "text-lime"
                    : "text-magenta",
                )}>
                  {r.rating}
                </span>
              </div>
            ))}
          </div>
        </Card>

        {/* 解题雷达 */}
        <Card className="p-5">
          <SectionTitle icon={<Target className="w-3 h-3 text-lime" />}>
            能力雷达 / SKILL RADAR
          </SectionTitle>
          <div className="h-64 mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="#1F2937" />
                <PolarAngleAxis dataKey="tag" tick={{ fill: "#8B949E", fontSize: 10, fontFamily: "monospace" }} />
                <Radar
                  name="解题数"
                  dataKey="count"
                  stroke="#BFFF00"
                  fill="#BFFF00"
                  fillOpacity={0.3}
                  strokeWidth={2}
                />
                <Legend wrapperStyle={{ fontSize: 10, fontFamily: "monospace" }} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* 提交热力图 */}
      <Card className="p-5 mt-6">
        <SectionTitle icon={<Activity className="w-3 h-3 text-lime" />}>
          提交热力图 / SUBMISSION HEATMAP
        </SectionTitle>
        <Heatmap data={user.submissionHeatmap} />
      </Card>

      {/* 成就 */}
      <Card className="p-5 mt-6">
        <SectionTitle icon={<Award className="w-3 h-3 text-lime" />}>
          成就徽章 / ACHIEVEMENTS ({user.achievements.length})
        </SectionTitle>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mt-4">
          {user.achievements.map((a, i) => {
            const Icon = ACHIEVEMENT_ICONS[a.icon] ?? Award;
            const colorClass =
              a.color === "lime" ? "text-lime border-lime/40 bg-lime/5"
              : a.color === "magenta" ? "text-magenta border-magenta/40 bg-magenta/5"
              : a.color === "flame" ? "text-flame border-flame/40 bg-flame/5"
              : "text-aqua border-aqua/40 bg-aqua/5";
            return (
              <motion.div
                key={a.id}
                initial={{ opacity: 0, scale: 0.9 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.05 }}
                className={cn("p-4 border text-center", colorClass)}
              >
                <Icon className="w-8 h-8 mx-auto mb-2" />
                <div className="font-mono text-xs font-bold text-bone mb-1">{a.name}</div>
                <div className="text-[10px] font-mono text-bone-faint leading-tight">
                  {a.description}
                </div>
                <div className="text-[9px] font-mono text-bone-faint mt-2">
                  {timeAgo(a.unlockedAt)}
                </div>
              </motion.div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

function StatBox({
  icon: Icon, label, value, max, suffix, color,
}: {
  icon: typeof Trophy;
  label: string;
  value: number;
  max?: number;
  suffix?: string;
  color: "lime" | "magenta" | "flame" | "aqua";
}) {
  return (
    <div className="p-3 bg-ink-base border border-ink-border hover:border-white/10 transition-colors">
      <div className="flex items-center justify-between mb-1.5">
        <Icon className={cn(
          "w-3.5 h-3.5",
          color === "lime" && "text-lime",
          color === "magenta" && "text-magenta",
          color === "flame" && "text-flame",
          color === "aqua" && "text-aqua",
        )} />
        <span className="font-mono text-[9px] uppercase tracking-wider text-bone-faint">{label}</span>
      </div>
      <div className={cn(
        "font-display font-bold text-2xl",
        color === "lime" && "text-lime",
        color === "magenta" && "text-magenta",
        color === "flame" && "text-flame",
        color === "aqua" && "text-aqua",
      )}>
        <CountUp end={value} suffix={suffix ?? ""} duration={1.6} />
      </div>
      {max && (
        <div className="font-mono text-[10px] text-bone-faint mt-0.5">
          MAX: {max}
        </div>
      )}
    </div>
  );
}

function Heatmap({ data }: { data: { date: string; count: number }[] }) {
  // 13 周 x 7 天的网格
  const weeks = 13;
  const days = 7;
  const today = new Date();
  const start = new Date(today);
  start.setDate(today.getDate() - (weeks * 7 - 1));

  const cells: { date: string; count: number }[][] = [];
  for (let w = 0; w < weeks; w++) {
    const week: { date: string; count: number }[] = [];
    for (let d = 0; d < days; d++) {
      const date = new Date(start);
      date.setDate(start.getDate() + w * 7 + d);
      const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      const cell = data.find((c) => c.date === dateStr);
      week.push({ date: dateStr, count: cell?.count ?? 0 });
    }
    cells.push(week);
  }

  const getLevel = (count: number) => {
    if (count === 0) return "bg-ink-base border-ink-border";
    if (count < 3) return "bg-lime/20 border-lime/30";
    if (count < 8) return "bg-lime/40 border-lime/50";
    if (count < 15) return "bg-lime/60 border-lime/70";
    return "bg-lime border-lime";
  };

  const totalSubs = data.reduce((s, c) => s + c.count, 0);

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <span className="font-mono text-xs text-bone-faint">
          共 {totalSubs} 次提交 · 过去 {weeks} 周
        </span>
        <div className="flex items-center gap-1 text-[10px] font-mono text-bone-faint">
          <span>少</span>
          <div className="w-3 h-3 bg-ink-base border border-ink-border" />
          <div className="w-3 h-3 bg-lime/20 border border-lime/30" />
          <div className="w-3 h-3 bg-lime/40 border border-lime/50" />
          <div className="w-3 h-3 bg-lime/60 border border-lime/70" />
          <div className="w-3 h-3 bg-lime border-lime" />
          <span>多</span>
        </div>
      </div>
      <div className="flex gap-1 overflow-x-auto scrollbar-hide pb-2">
        {cells.map((week, wi) => (
          <div key={wi} className="flex flex-col gap-1">
            {week.map((cell, di) => (
              <div
                key={di}
                title={`${cell.date}: ${cell.count} 次提交`}
                className={cn("w-3 h-3 border", getLevel(cell.count))}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
