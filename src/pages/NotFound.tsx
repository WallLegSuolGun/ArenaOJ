import { Link } from "react-router-dom";
import { Home as HomeIcon } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center">
      <div className="font-display text-[10rem] md:text-[16rem] leading-none text-stroke-lime font-bold">
        404
      </div>
      <p className="font-mono text-bone-muted text-sm uppercase tracking-ultra-wide mb-8">
        // SIGNAL LOST · ROUTE NOT FOUND
      </p>
      <Link to="/" className="btn-primary">
        <HomeIcon className="w-4 h-4" />
        返回首页
      </Link>
    </div>
  );
}
