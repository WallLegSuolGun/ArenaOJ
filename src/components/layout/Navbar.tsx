import { Link, NavLink, useNavigate } from "react-router-dom";
import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Code2, Trophy, FileCode2, Swords, LayoutGrid, LogIn, LogOut,
  Menu, X, User as UserIcon, Shield, History, Users,
} from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { to: "/", label: "首页", icon: LayoutGrid },
  { to: "/problems", label: "题库", icon: FileCode2 },
  { to: "/contests", label: "比赛", icon: Swords },
  { to: "/submissions", label: "提交", icon: History },
  { to: "/leaderboard", label: "排行榜", icon: Trophy },
  { to: "/teams", label: "团队", icon: Users },
];

export default function Navbar() {
  const navigate = useNavigate();
  const { currentUser, isAuthenticated, logout } = useAppStore();
  const [mobileOpen, setMobileOpen] = useState(false);
  const isBanned = currentUser?.role === "banned";

  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-ink-base/80 backdrop-blur-xl border-b border-ink-border">
      {/* 顶部细线装饰 */}
      <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-lime/40 to-transparent" />

      {/* 封禁用户横幅 */}
      {isBanned && (
        <div className="bg-flame/15 border-b border-flame/30 px-4 py-1.5 text-center font-mono text-[11px] uppercase tracking-wider text-flame flex items-center justify-center gap-2">
          <Shield className="w-3 h-3" />
          账号已被封禁 · 部分功能不可用
        </div>
      )}

      <div className="container mx-auto max-w-7xl px-4 lg:px-6">
        <div className="flex items-center justify-between h-16">
          {/* Logo */}
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="relative">
              <div className="w-9 h-9 bg-lime flex items-center justify-center clip-corner group-hover:shadow-glow-sm-lime transition-all">
                <Code2 className="w-5 h-5 text-ink-base" strokeWidth={2.5} />
              </div>
              <div className="absolute -bottom-1 -right-1 w-2 h-2 bg-magenta animate-pulse" />
            </div>
            <div className="flex flex-col leading-none">
              <span className="font-display font-bold text-lg text-bone tracking-tight">
                CODE<span className="text-lime">/</span>ARENA
              </span>
              <span className="text-[9px] font-mono text-bone-faint uppercase tracking-ultra-wide">
                v0.1 // ONLINE
              </span>
            </div>
          </Link>

          {/* 桌面导航 */}
          <nav className="hidden md:flex items-center gap-1">
            {NAV_LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === "/"}
                className={({ isActive }) =>
                  cn(
                    "relative px-4 py-2 font-mono text-sm uppercase tracking-wider transition-colors group",
                    isActive ? "text-lime" : "text-bone-muted hover:text-bone",
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span className="flex items-center gap-2">
                      <link.icon className="w-3.5 h-3.5" />
                      {link.label}
                    </span>
                    {isActive && (
                      <motion.div
                        layoutId="nav-active"
                        className="absolute -bottom-px left-0 right-0 h-0.5 bg-lime"
                        transition={{ type: "spring", stiffness: 400, damping: 30 }}
                      />
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          {/* 用户区 */}
          <div className="hidden md:flex items-center gap-3">
            {isAuthenticated && currentUser ? (
              <>
                {currentUser.role === "admin" && (
                  <Link
                    to="/admin"
                    className="p-2 text-bone-muted hover:text-magenta hover:border-magenta/40 border border-ink-border transition-colors flex items-center gap-1.5"
                    aria-label="管理控制台"
                    title="管理控制台"
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span className="font-mono text-[10px] uppercase tracking-wider">Admin</span>
                  </Link>
                )}
                <Link
                  to={`/profile/${currentUser.username}`}
                  className="flex items-center gap-2 px-2 py-1 border border-ink-border hover:border-lime/40 transition-colors group"
                >
                  <Avatar username={currentUser.avatar} />
                  <div className="flex flex-col leading-none">
                    <span className="text-xs font-mono text-bone group-hover:text-lime transition-colors">
                      {currentUser.username}
                    </span>
                    <span className="text-[10px] font-mono text-lime">
                      {currentUser.rating}
                    </span>
                  </div>
                </Link>
                <button
                  onClick={() => {
                    logout();
                    navigate("/");
                  }}
                  className="p-2 text-bone-muted hover:text-magenta transition-colors"
                  aria-label="退出登录"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn-ghost !py-2 !px-4 !text-xs">
                  <LogIn className="w-3.5 h-3.5" />
                  登录
                </Link>
                <Link to="/register" className="btn-primary !py-2 !px-4 !text-xs">
                  注册
                </Link>
              </>
            )}
          </div>

          {/* 移动端按钮 */}
          <button
            className="md:hidden p-2 text-bone"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="菜单"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* 移动端展开菜单 */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.nav
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="md:hidden overflow-hidden bg-ink-elevated border-t border-ink-border"
          >
            <div className="container mx-auto px-4 py-3 flex flex-col gap-1">
              {NAV_LINKS.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  end={link.to === "/"}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-3 px-3 py-2.5 font-mono text-sm uppercase tracking-wider",
                      isActive ? "text-lime bg-lime/5" : "text-bone-muted",
                    )
                  }
                >
                  <link.icon className="w-4 h-4" />
                  {link.label}
                </NavLink>
              ))}
              <div className="h-px bg-ink-border my-2" />
              {isAuthenticated && currentUser ? (
                <>
                  {currentUser.role === "admin" && (
                    <Link
                      to="/admin"
                      onClick={() => setMobileOpen(false)}
                      className="flex items-center gap-3 px-3 py-2.5 font-mono text-sm text-magenta"
                    >
                      <Shield className="w-4 h-4" />
                      管理控制台
                    </Link>
                  )}
                  <Link
                    to={`/profile/${currentUser.username}`}
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-3 px-3 py-2.5 font-mono text-sm text-bone-muted"
                  >
                    <UserIcon className="w-4 h-4" />
                    {currentUser.username}
                  </Link>
                  <button
                    onClick={() => {
                      logout();
                      setMobileOpen(false);
                      navigate("/");
                    }}
                    className="flex items-center gap-3 px-3 py-2.5 font-mono text-sm text-magenta text-left"
                  >
                    <LogOut className="w-4 h-4" />
                    退出
                  </button>
                </>
              ) : (
                <>
                  <Link to="/login" onClick={() => setMobileOpen(false)} className="px-3 py-2.5 font-mono text-sm text-bone-muted">
                    登录
                  </Link>
                  <Link to="/register" onClick={() => setMobileOpen(false)} className="px-3 py-2.5 font-mono text-sm text-lime">
                    注册
                  </Link>
                </>
              )}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}

function Avatar({ username }: { username: string }) {
  return (
    <div className="w-7 h-7 bg-gradient-to-br from-lime/20 to-magenta/20 border border-lime/40 flex items-center justify-center">
      <span className="text-[10px] font-mono font-bold text-lime">
        {username.slice(0, 2).toUpperCase()}
      </span>
    </div>
  );
}
