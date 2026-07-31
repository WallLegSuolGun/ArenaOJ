import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { Flame, Clock, ChevronRight, Trophy } from "lucide-react";
import type { Problem } from "@/types";
import { DifficultyTag } from "@/components/ui/Tags";
import { Card } from "@/components/ui/Card";
import { formatNumber, difficultyBg } from "@/lib/utils";

interface ProblemCardProps {
  problem: Problem;
  index?: number;
}

export default function ProblemCard({ problem, index = 0 }: ProblemCardProps) {
  const tagsToShow = problem.tags.slice(0, 3);
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-50px" }}
      transition={{ duration: 0.4, delay: index * 0.05 }}
    >
      <Link to={`/problems/${problem.id}`} className="block group">
        <Card hover glow="lime" className="h-full p-5 flex flex-col">
          {/* 顶部 */}
          <div className="flex items-start justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-bone-faint">
                #{problem.id.toString().padStart(4, "0")}
              </span>
              <DifficultyTag difficulty={problem.difficulty} />
            </div>
            <span className="font-mono text-xs text-lime">
              {problem.acceptance.toFixed(1)}%
            </span>
          </div>

          {/* 标题 */}
          <h3 className="font-display font-bold text-lg text-bone group-hover:text-lime transition-colors mb-1">
            {problem.title}
          </h3>
          <p className="text-xs font-mono text-bone-faint mb-3 line-clamp-1">
            {problem.titleEn}
          </p>

          {/* 描述 */}
          <p className="text-sm text-bone-muted leading-relaxed mb-4 flex-1 line-clamp-2">
            {problem.description}
          </p>

          {/* 标签 */}
          <div className="flex flex-wrap gap-1.5 mb-4">
            {tagsToShow.map((tag) => (
              <span key={tag} className="tag-chip">
                {tag}
              </span>
            ))}
            {problem.tags.length > 3 && (
              <span className="text-[10px] font-mono text-bone-faint">
                +{problem.tags.length - 3}
              </span>
            )}
          </div>

          {/* 底部统计 */}
          <div className="flex items-center justify-between pt-3 border-t border-ink-border">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1 text-[10px] font-mono text-bone-faint">
                <Clock className="w-3 h-3" />
                {problem.totalSubmissions.toLocaleString()}
              </span>
              <span className="flex items-center gap-1 text-[10px] font-mono text-bone-faint">
                <Trophy className="w-3 h-3" />
                {formatNumber(problem.acSubmissions)}
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-bone-faint group-hover:text-lime group-hover:translate-x-1 transition-all" />
          </div>

          {/* 难度色条 - 左侧装饰 */}
          <div
            aria-hidden
            className={`absolute left-0 top-0 bottom-0 w-1 ${difficultyBg(problem.difficulty)}`}
          />
        </Card>
      </Link>
    </motion.div>
  );
}

interface DailyProblemCardProps {
  problem: Problem;
}

export function DailyProblemCard({ problem }: DailyProblemCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.4 }}
    >
      <Link to={`/problems/${problem.id}`} className="block group">
        <Card hover glow="magenta" className="p-6 relative overflow-hidden">
          {/* 背景 BIG ICON */}
          <Flame
            className="absolute -right-6 -bottom-6 w-32 h-32 text-magenta/5 group-hover:text-magenta/10 transition-colors"
            strokeWidth={1.5}
          />
          <div className="relative">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-8 h-8 bg-magenta/10 border border-magenta/40 flex items-center justify-center">
                <Flame className="w-4 h-4 text-magenta" />
              </div>
              <div>
                <span className="block font-mono text-[10px] uppercase tracking-ultra-wide text-magenta font-bold">
                  每日一题
                </span>
                <span className="font-mono text-[10px] text-bone-faint">
                  {new Date().toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" })}
                </span>
              </div>
            </div>

            <h3 className="font-display font-bold text-2xl text-bone group-hover:text-lime transition-colors mb-1">
              {problem.title}
            </h3>
            <p className="text-xs font-mono text-bone-faint mb-4">
              {problem.titleEn}
            </p>

            <p className="text-sm text-bone-muted leading-relaxed mb-5 line-clamp-3">
              {problem.description}
            </p>

            <div className="flex items-center justify-between">
              <DifficultyTag difficulty={problem.difficulty} />
              <span className="flex items-center gap-1 text-xs font-mono text-lime group-hover:gap-2 transition-all">
                立即挑战 <ChevronRight className="w-4 h-4" />
              </span>
            </div>
          </div>
        </Card>
      </Link>
    </motion.div>
  );
}
