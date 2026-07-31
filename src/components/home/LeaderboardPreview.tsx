import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Crown, TrendingUp, Minus, TrendingDown, ChevronRight } from "lucide-react";
import type { LeaderboardEntry } from "@/types";
import Avatar from "@/components/ui/Avatar";

interface LeaderboardPreviewProps {
  entries: LeaderboardEntry[];
}

export default function LeaderboardPreview({ entries }: LeaderboardPreviewProps) {
  const top5 = entries.slice(0, 5);

  return (
    <div className="space-y-2">
      {top5.map((entry, i) => {
        const isGold = i === 0;
        const isSilver = i === 1;
        const isBronze = i === 2;
        return (
          <motion.div
            key={entry.username}
            initial={{ opacity: 0, x: -10 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ delay: i * 0.05, duration: 0.3 }}
          >
            <Link
              to={`/profile/${entry.username}`}
              className={`group flex items-center gap-3 p-3 border transition-all hover:border-lime/40 hover:bg-lime/5 ${
                isGold
                  ? "border-lime/30 bg-lime/5"
                  : isSilver
                  ? "border-bone/20 bg-bone/5"
                  : isBronze
                  ? "border-flame/30 bg-flame/5"
                  : "border-ink-border bg-ink-elevated/40"
              }`}
            >
              {/* 排名 */}
              <div
                className={`w-8 h-8 flex items-center justify-center font-display font-bold text-sm ${
                  isGold
                    ? "text-lime"
                    : isSilver
                    ? "text-bone"
                    : isBronze
                    ? "text-flame"
                    : "text-bone-muted"
                }`}
              >
                {isGold ? <Crown className="w-4 h-4" /> : `#${entry.rank}`}
              </div>

              <Avatar text={entry.avatar} size="md" />

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm text-bone group-hover:text-lime transition-colors truncate">
                    {entry.username}
                  </span>
                  {entry.title && (
                    <span className="text-[9px] font-mono text-bone-faint uppercase tracking-wider px-1.5 py-0.5 border border-ink-border">
                      {entry.title}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 text-[10px] font-mono text-bone-faint mt-0.5">
                  <span>AC: {entry.solved}</span>
                  <span>·</span>
                  <span>Max: {entry.maxRating}</span>
                </div>
              </div>

              {/* Rating */}
              <div className="flex flex-col items-end">
                <span className="font-display font-bold text-lg text-lime">
                  {entry.rating}
                </span>
                <div className="flex items-center gap-1 text-[10px] font-mono">
                  {entry.trend === "up" && <TrendingUp className="w-3 h-3 text-lime" />}
                  {entry.trend === "down" && <TrendingDown className="w-3 h-3 text-magenta" />}
                  {entry.trend === "same" && <Minus className="w-3 h-3 text-bone-faint" />}
                  <span className={entry.trend === "up" ? "text-lime" : entry.trend === "down" ? "text-magenta" : "text-bone-faint"}>
                    {entry.trendValue}
                  </span>
                </div>
              </div>

              <ChevronRight className="w-4 h-4 text-bone-faint group-hover:text-lime group-hover:translate-x-1 transition-all" />
            </Link>
          </motion.div>
        );
      })}
    </div>
  );
}
