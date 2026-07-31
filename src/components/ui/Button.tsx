import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

interface ButtonLinkProps {
  to: string;
  children: React.ReactNode;
  variant?: "primary" | "ghost" | "danger";
  icon?: LucideIcon;
  className?: string;
}

export function ButtonLink({ to, children, variant = "ghost", icon: Icon, className }: ButtonLinkProps) {
  const base =
    variant === "primary"
      ? "btn-primary"
      : variant === "danger"
      ? "btn-danger"
      : "btn-ghost";
  return (
    <Link to={to} className={cn(base, "group", className)}>
      {Icon && <Icon className="w-4 h-4" />}
      {children}
    </Link>
  );
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "ghost" | "danger";
  icon?: LucideIcon;
  loading?: boolean;
}

export function Button({
  children,
  variant = "ghost",
  icon: Icon,
  loading,
  disabled,
  className,
  ...rest
}: ButtonProps) {
  const base =
    variant === "primary"
      ? "btn-primary"
      : variant === "danger"
      ? "btn-danger"
      : "btn-ghost";
  return (
    <button
      className={cn(base, "group", loading && "animate-pulse", className)}
      disabled={disabled || loading}
      {...rest}
    >
      {Icon && <Icon className={cn("w-4 h-4", loading && "animate-spin")} />}
      {children}
    </button>
  );
}
