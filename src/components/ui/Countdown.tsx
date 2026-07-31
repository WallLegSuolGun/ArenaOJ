import { useEffect, useState } from "react";
import { countdownParts, padZero } from "@/lib/utils";

interface CountdownProps {
  target: number;
  variant?: "compact" | "full";
  className?: string;
  onEnd?: () => void;
}

export default function Countdown({ target, variant = "full", className, onEnd }: CountdownProps) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (now >= target) onEnd?.();
  }, [now, target, onEnd]);

  const { days, hours, mins, secs, done } = countdownParts(target, now);

  if (done) {
    return <span className={className}>已结束</span>;
  }

  if (variant === "compact") {
    return (
      <span className={className}>
        {days > 0 ? `${days}d ` : ""}
        {padZero(hours)}:{padZero(mins)}:{padZero(secs)}
      </span>
    );
  }

  return (
    <div className={`flex items-center gap-2 font-mono ${className ?? ""}`}>
      {days > 0 && (
        <>
          <TimeBlock value={days} label="天" />
          <Colon />
        </>
      )}
      <TimeBlock value={hours} label="时" />
      <Colon />
      <TimeBlock value={mins} label="分" />
      <Colon />
      <TimeBlock value={secs} label="秒" />
    </div>
  );
}

function TimeBlock({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-col items-center">
      <div className="px-2 py-1 bg-ink-base border border-lime/30 min-w-[3rem] text-center">
        <span className="text-lime font-bold text-lg font-mono">{padZero(value)}</span>
      </div>
      <span className="text-[9px] uppercase tracking-wider text-bone-faint mt-1">{label}</span>
    </div>
  );
}

function Colon() {
  return <span className="text-lime text-2xl font-bold animate-pulse">:</span>;
}
