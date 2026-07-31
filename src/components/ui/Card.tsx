import { cn } from "@/lib/utils";

interface CardProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  hover?: boolean;
  glow?: "lime" | "magenta" | "aqua" | "flame" | "none";
  corner?: boolean;
}

export function Card({ children, className, style, hover, glow = "none", corner }: CardProps) {
  const glowClass =
    glow === "lime"
      ? "hover:shadow-glow-lime hover:border-lime/40"
      : glow === "magenta"
      ? "hover:shadow-glow-magenta hover:border-magenta/40"
      : glow === "aqua"
      ? "hover:shadow-glow-aqua hover:border-aqua/40"
      : glow === "flame"
      ? "hover:shadow-glow-flame hover:border-flame/40"
      : "";

  return (
    <div
      style={style}
      className={cn(
        "relative bg-ink-elevated border border-ink-border transition-all duration-300",
        hover && "hover:border-white/20 hover:-translate-y-0.5",
        glowClass,
        corner && "clip-corner",
        className,
      )}
    >
      {children}
    </div>
  );
}

interface SectionTitleProps {
  children: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}

export function SectionTitle({ children, icon, className }: SectionTitleProps) {
  return (
    <div className={cn("flex items-center gap-3 mb-6", className)}>
      <span className="text-lime text-xs">▸</span>
      {icon}
      <h2 className="font-display text-xs uppercase tracking-ultra-wide text-bone-muted">
        {children}
      </h2>
      <div className="flex-1 h-px bg-gradient-to-r from-white/10 to-transparent" />
    </div>
  );
}
