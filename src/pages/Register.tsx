import { useState, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Mail, Lock, User, ArrowRight, Terminal, Github, Chrome, CheckCircle2, XCircle } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

export default function Register() {
  const navigate = useNavigate();
  const { register, isAuthLoading } = useAppStore();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");

  // 密码强度
  const strength = useMemo(() => {
    let s = 0;
    if (password.length >= 6) s++;
    if (password.length >= 10) s++;
    if (/[A-Z]/.test(password)) s++;
    if (/[0-9]/.test(password)) s++;
    if (/[^A-Za-z0-9]/.test(password)) s++;
    return s;
  }, [password]);

  const strengthLabel = ["", "极弱", "弱", "中", "强", "极强"][strength];
  const strengthColor = ["", "text-status-wa", "text-status-tle", "text-status-ce", "text-lime", "text-lime"][strength];

  const validations = [
    { label: "至少 6 个字符", ok: password.length >= 6 },
    { label: "包含大写字母", ok: /[A-Z]/.test(password) },
    { label: "包含数字", ok: /[0-9]/.test(password) },
    { label: "包含特殊字符", ok: /[^A-Za-z0-9]/.test(password) },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!username || !email || !password) {
      setError("请填写所有字段");
      return;
    }
    if (password !== confirm) {
      setError("两次密码不一致");
      return;
    }
    if (strength < 3) {
      setError("密码强度不足，建议增加复杂度");
      return;
    }
    const res = await register(username, email, password);
    if (res.ok) {
      navigate("/");
    } else {
      setError(res.error ?? "注册失败");
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-12 relative">
      {/* 背景大字 */}
      <div
        aria-hidden
        className="absolute inset-0 flex items-center justify-center pointer-events-none select-none"
      >
        <span className="font-display font-bold text-[24vw] text-stroke-bone opacity-[0.03] tracking-tighter">
          JOIN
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
            加入竞技场<span className="terminal-cursor" />
          </h1>
          <p className="font-mono text-xs text-bone-faint">
            // CREATE YOUR ARENA IDENTITY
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
                placeholder="3-20 位字符"
                className="input-field !pl-10"
                autoComplete="username"
              />
            </div>
          </div>

          {/* 邮箱 */}
          <div>
            <label className="font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint mb-1.5 block">
              ▸ EMAIL / 邮箱
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-bone-faint" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="input-field !pl-10"
                autoComplete="email"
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
                autoComplete="new-password"
              />
            </div>
            {/* 密码强度条 */}
            {password && (
              <div className="mt-2">
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div
                      key={i}
                      className={cn(
                        "h-1 flex-1 transition-all",
                        i <= strength
                          ? strength <= 2 ? "bg-status-wa"
                          : strength <= 3 ? "bg-status-tle"
                          : "bg-lime"
                          : "bg-ink-border",
                      )}
                    />
                  ))}
                  <span className={cn("ml-2 font-mono text-[10px] uppercase tracking-wider", strengthColor)}>
                    {strengthLabel}
                  </span>
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-1">
                  {validations.map((v) => (
                    <div key={v.label} className="flex items-center gap-1 text-[10px] font-mono">
                      {v.ok ? (
                        <CheckCircle2 className="w-3 h-3 text-lime" />
                      ) : (
                        <XCircle className="w-3 h-3 text-bone-faint" />
                      )}
                      <span className={v.ok ? "text-bone" : "text-bone-faint"}>{v.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 确认密码 */}
          <div>
            <label className="font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint mb-1.5 block">
              ▸ CONFIRM / 确认密码
            </label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-bone-faint" />
              <input
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="••••••••"
                className={cn(
                  "input-field !pl-10",
                  confirm && password !== confirm && "!border-status-wa/60",
                )}
                autoComplete="new-password"
              />
              {confirm && password === confirm && (
                <CheckCircle2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-lime" />
              )}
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

          <Button
            type="submit"
            variant="primary"
            loading={isAuthLoading}
            icon={ArrowRight}
            className="w-full"
          >
            创建账号
          </Button>

          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-ink-border" />
            <span className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">OR</span>
            <div className="flex-1 h-px bg-ink-border" />
          </div>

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
          已有账号?
          <Link to="/login" className="text-lime hover:text-lime-glow ml-1.5 transition-colors">
            立即登录 →
          </Link>
        </p>
      </motion.div>
    </div>
  );
}
