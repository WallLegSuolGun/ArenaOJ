import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Calendar, Users, ChevronRight } from "lucide-react";
import type { Contest } from "@/types";
import { Card } from "@/components/ui/Card";
import Countdown from "@/components/ui/Countdown";
import { formatDateTime } from "@/lib/utils";

interface ContestCardProps {
  contest: Contest;
  index?: number;
  variant?: "default" | "compact";
}

const ACCENT_CLASSES = {
  lime: "text-lime border-lime/40 bg-lime/5",
  magenta: "text-magenta border-magenta/40 bg-magenta/5",
  flame: "text-flame border-flame/40 bg-flame/5",
  aqua: "text-aqua border-aqua/40 bg-aqua/5",
};

export default function ContestCard({ contest, index = 0, variant = "default" }: ContestCardProps) {
  const isLive = contest.status === "ongoing";
  const isUpcoming = contest.status === "upcoming";
  const accent = ACCENT_CLASSES[contest.accentColor];

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-30px" }}
      transition={{ duration: 0.4, delay: index * 0.08 }}
    >
      <Link to={`/contests/${contest.id}`} className="block group">
        <Card hover glow={contest.accentColor} className="h-full p-5 flex flex-col">
          {/* 顶部状态 */}
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              {isLive && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-lime/15 border border-lime/40 text-lime text-[10px] font-mono uppercase tracking-wider font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-lime animate-pulse" />
                  LIVE
                </span>
              )}
              {isUpcoming && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-aqua/10 border border-aqua/40 text-aqua text-[10px] font-mono uppercase tracking-wider">
                  UPCOMING
                </span>
              )}
              {contest.status === "ended" && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-white/5 border border-white/10 text-bone-faint text-[10px] font-mono uppercase tracking-wider">
                  ENDED
                </span>
              )}
              <span className={`px-2 py-0.5 border text-[10px] font-mono uppercase tracking-wider ${accent}`}>
                {contest.type}
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-bone-faint group-hover:text-lime group-hover:translate-x-1 transition-all" />
          </div>

          {/* 标题 */}
          <h3 className="font-display font-bold text-lg text-bone group-hover:text-lime transition-colors mb-2">
            {contest.title}
          </h3>

          {/* 描述 */}
          {variant === "default" && (
            <p className="text-sm text-bone-muted leading-relaxed mb-4 flex-1 line-clamp-2">
              {contest.description}
            </p>
          )}

          {/* 信息条 */}
          <div className="flex items-center gap-3 text-xs font-mono text-bone-faint mb-4">
            <span className="flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              {formatDateTime(contest.startTime)}
            </span>
            <span className="w-px h-3 bg-ink-border" />
            <span className="flex items-center gap-1">
              <Users className="w-3 h-3" />
              {contest.participants.toLocaleString()}
            </span>
          </div>

          {/* 倒计时 / 主办方 */}
          <div className="pt-3 border-t border-ink-border">
            {isLive && (
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-ultra-wide text-bone-faint">
                  剩余时间
                </span>
                <Countdown target={contest.endTime} variant="compact" className="text-lime font-bold" />
              </div>
            )}
            {isUpcoming && (
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-ultra-wide text-bone-faint">
                  开始倒计时
                </span>
                <Countdown target={contest.startTime} variant="compact" className="text-aqua font-bold" />
              </div>
            )}
            {contest.status === "ended" && (
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-ultra-wide text-bone-faint">
                  主办方
                </span>
                <span className="text-xs font-mono text-bone-muted truncate ml-2">
                  {contest.organizer}
                </span>
              </div>
            )}
          </div>
        </Card>
      </Link>
    </motion.div>
  );
}
