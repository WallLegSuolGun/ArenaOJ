import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Swords, Radio, Calendar, Archive } from "lucide-react";
import { api } from "@/lib/api";
import type { Contest } from "@/types";
import ContestCard from "@/components/home/ContestCard";
import { Card } from "@/components/ui/Card";
import { SectionTitle } from "@/components/ui/Card";
import Pagination from "@/components/ui/Pagination";

const ENDED_PAGE_SIZE = 12;

export default function Contests() {
  const [ongoing, setOngoing] = useState<Contest[]>([]);
  const [upcoming, setUpcoming] = useState<Contest[]>([]);
  const [ended, setEnded] = useState<Contest[]>([]);
  const [endedTotal, setEndedTotal] = useState(0);
  const [endedTotalPages, setEndedTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [endedPage, setEndedPage] = useState(1);

  // 进行中 / 即将开始：通常很少，直接全量拉取（page=1, pageSize=100）
  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [ong, upc] = await Promise.all([
          api.getContestsPaged({ status: "ongoing", page: 1, pageSize: 100 }),
          api.getContestsPaged({ status: "upcoming", page: 1, pageSize: 100 }),
        ]);
        setOngoing(ong.items);
        setUpcoming(upc.items);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // 历史比赛：分页拉取
  useEffect(() => {
    (async () => {
      try {
        const res = await api.getContestsPaged({ status: "ended", page: endedPage, pageSize: ENDED_PAGE_SIZE });
        setEnded(res.items);
        setEndedTotal(res.total);
        setEndedTotalPages(res.totalPages);
      } catch {
        setEnded([]);
        setEndedTotal(0);
        setEndedTotalPages(1);
      }
    })();
  }, [endedPage]);

  const endedSafePage = Math.min(endedPage, endedTotalPages);

  return (
    <div className="container mx-auto max-w-7xl px-4 lg:px-6 py-8">
      {/* 头部 */}
      <div className="mb-10">
        <div className="flex items-center gap-3 mb-3">
          <Swords className="w-4 h-4 text-lime" />
          <span className="font-mono text-xs uppercase tracking-ultra-wide text-bone-muted">
            ARENA / 比赛
          </span>
        </div>
        <h1 className="font-display font-bold text-4xl md:text-5xl text-bone mb-2">
          竞技<span className="text-lime text-glow-lime">赛场</span>
        </h1>
        <p className="font-mono text-sm text-bone-faint">
          // {ongoing.length + upcoming.length + endedTotal} CONTESTS · {ongoing.length} LIVE · {upcoming.length} UPCOMING
        </p>
      </div>

      {loading ? (
        <div className="grid sm:grid-cols-2 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-48 bg-ink-elevated animate-pulse border border-ink-border" />
          ))}
        </div>
      ) : (
        <div className="space-y-12">
          {/* 进行中 */}
          {ongoing.length > 0 && (
            <section>
              <SectionTitle icon={<Radio className="w-3 h-3 text-lime animate-pulse" />}>
                进行中 / LIVE NOW
              </SectionTitle>
              <div className="grid sm:grid-cols-2 gap-4">
                {ongoing.map((c, i) => (
                  <ContestCard key={c.id} contest={c} index={i} />
                ))}
              </div>
            </section>
          )}

          {/* 即将开始 */}
          {upcoming.length > 0 && (
            <section>
              <SectionTitle icon={<Calendar className="w-3 h-3 text-aqua" />}>
                即将开始 / UPCOMING
              </SectionTitle>
              <div className="grid sm:grid-cols-2 gap-4">
                {upcoming.map((c, i) => (
                  <ContestCard key={c.id} contest={c} index={i} />
                ))}
              </div>
            </section>
          )}

          {/* 已结束 */}
          {ended.length > 0 && (
            <section>
              <SectionTitle icon={<Archive className="w-3 h-3 text-bone-faint" />}>
                历史比赛 / ARCHIVE
              </SectionTitle>
              <div className="grid sm:grid-cols-2 gap-4">
                {ended.map((c, i) => (
                  <ContestCard key={c.id} contest={c} index={i} />
                ))}
              </div>
              {endedTotalPages > 1 && (
                <div className="mt-4">
                  <Pagination
                    page={endedSafePage}
                    totalPages={endedTotalPages}
                    onPageChange={setEndedPage}
                    label={`共 ${endedTotal} 场历史比赛 · 第 ${endedSafePage} / ${endedTotalPages} 页`}
                  />
                </div>
              )}
            </section>
          )}

          {ongoing.length === 0 && upcoming.length === 0 && ended.length === 0 && (
            <Card className="p-20 text-center">
              <Swords className="w-12 h-12 text-bone-faint mx-auto mb-4" />
              <p className="font-mono text-sm text-bone-faint">
                // NO CONTESTS AVAILABLE
              </p>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
