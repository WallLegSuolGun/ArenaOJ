import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

interface AvatarProps {
  text: string;
  size?: "sm" | "md" | "lg" | "xl";
  ring?: boolean;
  className?: string;
  to?: string;
}

const SIZES = {
  sm: "w-6 h-6 text-[10px]",
  md: "w-8 h-8 text-xs",
  lg: "w-12 h-12 text-sm",
  xl: "w-16 h-16 text-base",
};

export default function Avatar({ text, size = "md", ring, className, to }: AvatarProps) {
  const initial = text.slice(0, 2).toUpperCase();
  const Comp = to ? Link : "div";
  return (
    <Comp
      to={to ?? "#"}
      className={cn(
        "relative inline-flex items-center justify-center bg-gradient-to-br from-lime/20 via-ink-panel to-magenta/20 border border-lime/30 font-mono font-bold text-lime clip-corner",
        SIZES[size],
        ring && "ring-2 ring-lime/30 ring-offset-2 ring-offset-ink-base",
        className,
      )}
    >
      {initial}
    </Comp>
  );
}
