import { Link } from "react-router-dom";
import { Code2 } from "lucide-react";

export default function Footer() {
  return (
    <footer className="relative mt-32 border-t border-ink-border bg-ink-base">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-px h-12 bg-gradient-to-b from-lime to-transparent" />

      <div className="container mx-auto max-w-7xl px-4 lg:px-6 py-12">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8 mb-8">
          <div className="col-span-2 md:col-span-1">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-7 h-7 bg-lime flex items-center justify-center clip-corner">
                <Code2 className="w-4 h-4 text-ink-base" strokeWidth={2.5} />
              </div>
              <span className="font-display font-bold text-bone">
                CODE<span className="text-lime">/</span>ARENA
              </span>
            </div>
            <p className="text-xs font-mono text-bone-faint leading-relaxed">
              在终端与图形之间，重写刷题体验。
            </p>
          </div>

          <FooterCol title="系统">
            <FooterLink to="/problems">题库</FooterLink>
            <FooterLink to="/contests">比赛</FooterLink>
            <FooterLink to="/leaderboard">排行榜</FooterLink>
          </FooterCol>

          <FooterCol title="资源">
            <FooterLink to="/problems">题解</FooterLink>
            <FooterLink to="/contests">训练</FooterLink>
            <FooterLink to="/">API 文档</FooterLink>
          </FooterCol>

          <FooterCol title="关于">
            <FooterLink to="/">关于我们</FooterLink>
            <FooterLink to="/">服务条款</FooterLink>
            <FooterLink to="/">隐私政策</FooterLink>
          </FooterCol>
        </div>

        <div className="divider-x mb-6" />

        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-mono text-bone-faint uppercase tracking-wider">
              © 2026 CodeArena // Built with React + Express + MySQL
            </span>
            <span className="text-[10px] font-mono text-bone-faint">
              <span className="text-lime">●</span> SYSTEM ONLINE · LATENCY 12MS · 247 ACTIVE
            </span>
          </div>
        </div>

        <div className="mt-6 pt-6 border-t border-ink-border/50 text-center">
          <a
            href="https://beian.miit.gov.cn"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[10px] font-mono text-bone-faint hover:text-bone-muted transition-colors"
          >
            滇ICP备2025059815号-1
          </a>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="font-display text-xs uppercase tracking-ultra-wide text-lime mb-3">
        {title}
      </h4>
      <ul className="space-y-2">
        {children}
      </ul>
    </div>
  );
}

function FooterLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <li>
      <Link to={to} className="text-sm font-mono text-bone-muted hover:text-lime transition-colors">
        {children}
      </Link>
    </li>
  );
}
