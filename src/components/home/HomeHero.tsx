import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, Terminal, Cpu, Zap, Activity } from "lucide-react";
import CountUp from "@/components/ui/CountUp";
import { ButtonLink } from "@/components/ui/Button";
import type { HomeStats } from "@/types";

interface HomeHeroProps {
  stats?: HomeStats | null;
}

export default function HomeHero({ stats }: HomeHeroProps) {
  const totalProblems = stats?.totalProblems ?? 0;
  const totalSubmissions = stats?.totalSubmissions ?? 0;
  const totalContests = (stats?.ongoingContests ?? 0) + (stats?.upcomingContests ?? 0);
  const totalUsers = stats?.totalUsers ?? 0;

  const STATS = [
    { icon: Terminal, label: "TOTAL PROBLEMS", value: totalProblems, suffix: "+", color: "text-lime" },
    { icon: Cpu, label: "SUBMISSIONS", value: totalSubmissions, color: "text-aqua" },
    { icon: Zap, label: "CONTESTS", value: totalContests, color: "text-flame" },
    { icon: Activity, label: "ACTIVE USERS", value: totalUsers, color: "text-magenta" },
  ];

  const HERO_LINES = [
    "// COMPILING REALITY FROM RAW CODE",
    `// ${totalProblems} PROBLEMS · ${totalContests} CONTESTS · ${totalUsers} ENGINEERS ONLINE`,
    "// INITIALIZING ARENA... READY.",
  ];

  return (
    <section className="relative min-h-[88vh] flex flex-col justify-center overflow-hidden">
      {/* 大背景标题装饰 */}
      <div
        aria-hidden
        className="absolute inset-0 flex items-center justify-center pointer-events-none select-none"
      >
        <span className="font-display font-bold text-[28vw] md:text-[20vw] text-stroke-bone leading-none opacity-[0.04] tracking-tighter">
          ARENA
        </span>
      </div>

      {/* 顶部 marquee */}
      <div className="absolute top-0 left-0 right-0 border-y border-ink-border bg-ink-elevated/40 backdrop-blur-sm overflow-hidden">
        <div className="flex animate-marquee whitespace-nowrap py-2">
          {[...Array(8)].map((_, i) => (
            <span key={i} className="mx-8 font-mono text-xs uppercase tracking-ultra-wide text-bone-faint flex items-center gap-3">
              <span className="text-lime">◆</span> WEEKLY ROUND #156 ONGOING
              <span className="text-magenta">▲</span> ALGORITHM CUP 2026 REGISTRATION OPEN
              <span className="text-flame">●</span> NEW PROBLEM "MATRIX POWER" ADDED
              <span className="text-aqua">★</span> NEO_CODER ACHIEVED EXPERT TITLE
            </span>
          ))}
        </div>
      </div>

      <div className="container mx-auto max-w-7xl px-4 lg:px-6 pt-20">
        <div className="grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-8">
            {/* 终端式头部 */}
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.1, duration: 0.5 }}
              className="font-mono text-xs text-bone-faint space-y-1"
            >
              {HERO_LINES.map((line, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.2 + i * 0.15 }}
                  className="flex items-center gap-2"
                >
                  <span className="text-lime">▸</span>
                  {line}
                </motion.div>
              ))}
            </motion.div>

            {/* 巨型标题 */}
            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5, duration: 0.6 }}
              className="font-display font-bold text-5xl md:text-7xl lg:text-8xl leading-[0.95] tracking-tight"
            >
              <span className="block text-bone">在代码</span>
              <span className="block">
                <span className="text-lime text-glow-lime">竞技场</span>
                <span className="terminal-cursor" />
              </span>
              <span className="block text-stroke-bone">中觉醒</span>
            </motion.h1>

            {/* 副标题 */}
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.8 }}
              className="font-mono text-sm md:text-base text-bone-muted max-w-xl leading-relaxed"
            >
              <span className="text-lime">在终端与图形之间，重写刷题体验</span>
            </motion.p>

            {/* CTA 按钮 */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 1 }}
              className="flex flex-wrap gap-3"
            >
              <ButtonLink to="/problems" variant="primary" icon={Terminal}>
                进入题库
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </ButtonLink>
              <ButtonLink to="/contests" variant="ghost" icon={Zap}>
                查看比赛
              </ButtonLink>
            </motion.div>

            {/* 装饰 stats */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1.2 }}
              className="flex flex-wrap gap-8 pt-4 border-t border-ink-border"
            >
              {STATS.map((s) => (
                <div key={s.label} className="flex flex-col gap-1">
                  <span className="font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint">
                    {s.label}
                  </span>
                  <span className={`font-display font-bold text-2xl ${s.color}`}>
                    <CountUp end={s.value} suffix={s.suffix ?? ""} duration={2} />
                  </span>
                </div>
              ))}
            </motion.div>
          </div>

          {/* 右侧装饰 - 终端窗口 */}
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.6, duration: 0.6 }}
            className="lg:col-span-5 relative"
          >
            <div className="relative bg-ink-elevated/80 backdrop-blur-xl border border-lime/20 shadow-glow-lime clip-corner">
              {/* 窗口头部 */}
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-ink-border bg-ink-panel/60">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-status-wa/60" />
                  <span className="w-2.5 h-2.5 rounded-full bg-status-tle/60" />
                  <span className="w-2.5 h-2.5 rounded-full bg-status-ac/60" />
                </div>
                <span className="font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint">
                  ~/codearena/judge.cpp
                </span>
              </div>
              {/* 代码片段 */}
              <div className="p-5 font-mono text-xs leading-relaxed">
                <pre className="text-bone-muted">
                  <span className="text-magenta">#include</span>{" "}
                  <span className="text-aqua">{'<iostream>'}</span>
                  {"\n"}
                  <span className="text-magenta">using namespace</span>{" "}
                  <span className="text-lime">std</span>;
                  {"\n\n"}
                  <span className="text-flame">int</span>{" "}
                  <span className="text-lime">main</span>
                  <span className="text-bone">() {"{"}</span>
                  {"\n  "}
                  <span className="text-flame">int</span> a, b;
                  {"\n  "}
                  <span className="text-aqua">cin</span> {">>"} a {">>"} b;
                  {"\n  "}
                  <span className="text-aqua">cout</span> {"<<"} a + b;
                  {"\n  "}
                  <span className="text-magenta">return</span>{" "}
                  <span className="text-flame">0</span>;
                  {"\n"}
                  <span className="text-bone">{"}"}</span>
                </pre>

                {/* 输出区 */}
                <div className="mt-4 pt-3 border-t border-ink-border">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-status-ac animate-pulse" />
                    <span className="text-[10px] uppercase tracking-ultra-wide text-status-ac font-bold">
                      ACCEPTED · 4ms · 1024KB
                    </span>
                  </div>
                  <pre className="text-status-ac text-xs">
                    {"✓ Test 1: Passed\n✓ Test 2: Passed\n✓ Test 3: Passed\n→ Score: 100/100"}
                  </pre>
                </div>
              </div>
            </div>

            {/* 装饰角标 */}
            <div className="absolute -top-3 -right-3 bg-lime text-ink-base px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider">
              LIVE JUDGE
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
