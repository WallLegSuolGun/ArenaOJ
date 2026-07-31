import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Mail, Lock, User, ArrowRight, Terminal, Github, Chrome } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { Button } from "@/components/ui/Button";

export default function Login() {
  const navigate = useNavigate();
  const { login, isAuthLoading } = useAppStore();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!username || !password) {
      setError("请填写用户名和密码");
      return;
    }
    const res = await login(username, password);
    if (res.ok) {
      navigate("/");
    } else {
      setError(res.error ?? "登录失败");
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-12 relative">
      {/* 背景大字装饰 */}
      <div
        aria-hidden
        className="absolute inset-0 flex items-center justify-center pointer-events-none select-none"
      >
        <span className="font-display font-bold text-[24vw] text-stroke-bone opacity-[0.03] tracking-tighter">
          LOGIN
        </span>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-md relative z-10"
      >
        <div className="text-center mb-8">
          <Link to="/" className="inline-flex items-center gap-2 mb-6">
            <div className="w-10 h-10 bg-lime flex items-center justify-center clip-corner">
              <Terminal className="w-5 h-5 text-ink-base" strokeWidth={2.5} />
            </div>
            <span className="font-display font-bold text-xl text-bone">
              CODE<span className="text-lime">/</span>ARENA
            </span>
          </Link>
          <h1 className="font-display font-bold text-3xl text-bone mb-2">
            欢迎回来<span className="terminal-cursor" />
          </h1>
          <p className="font-mono text-xs text-bone-faint">
            // AUTHENTICATE TO ENTER THE ARENA
          </p>
        </div>

        <form onSubmit={handleSubmit} className="glass p-6 space-y-4">
          {/* 用户名 */}
          <div>
            <label className="font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint mb-1.5 block">
              ▸ USERNAME / 用户名
            </label>
            <div className="relative">
              <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-bone-faint" />
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="输入你的用户名"
                className="input-field !pl-10"
                autoComplete="username"
              />
            </div>
          </div>

          {/* 密码 */}
          <div>
            <label className="font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint mb-1.5 block">
              ▸ PASSWORD / 密码
            </label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-bone-faint" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="input-field !pl-10"
                autoComplete="current-password"
              />
            </div>
          </div>

          {error && (
            <motion.div
              initial={{ opacity: 0, y: -5 }}
              animate={{ opacity: 1, y: 0 }}
              className="px-3 py-2 bg-magenta/10 border border-magenta/40 text-magenta font-mono text-xs"
            >
              // ERROR: {error}
            </motion.div>
          )}

          <div className="flex items-center justify-between text-xs">
            <label className="flex items-center gap-2 font-mono text-bone-muted cursor-pointer">
              <input type="checkbox" className="accent-lime" />
              记住我
            </label>
            <a href="#" className="font-mono text-aqua hover:text-lime transition-colors">
              忘记密码?
            </a>
          </div>

          <Button
            type="submit"
            variant="primary"
            loading={isAuthLoading}
            icon={ArrowRight}
            className="w-full"
          >
            登录
          </Button>

          {/* 分隔线 */}
          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-ink-border" />
            <span className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">OR</span>
            <div className="flex-1 h-px bg-ink-border" />
          </div>

          {/* 第三方登录 */}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-ghost !py-2 !text-xs">
              <Github className="w-3.5 h-3.5" />
              GitHub
            </button>
            <button type="button" className="btn-ghost !py-2 !text-xs">
              <Chrome className="w-3.5 h-3.5" />
              Google
            </button>
          </div>
        </form>

        <p className="text-center mt-6 font-mono text-xs text-bone-faint">
          还没有账号?
          <Link to="/register" className="text-lime hover:text-lime-glow ml-1.5 transition-colors">
            立即注册 →
          </Link>
        </p>
      </motion.div>
    </div>
  );
}
