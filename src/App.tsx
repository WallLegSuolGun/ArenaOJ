import { BrowserRouter as Router, Routes, Route, useLocation } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import { lazy, Suspense, useEffect } from "react";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import GridBackground from "@/components/layout/GridBackground";
import PageTransition from "@/components/layout/PageTransition";
import ScrollToTop from "@/components/layout/ScrollToTop";
import { ModalProvider } from "@/components/ui/Modal";
import AnnouncementPopup from "@/components/AnnouncementPopup";
import { useAppStore } from "@/store/useAppStore";

const Home = lazy(() => import("@/pages/Home"));
const Problems = lazy(() => import("@/pages/Problems"));
const ProblemDetail = lazy(() => import("@/pages/ProblemDetail"));
const Playground = lazy(() => import("@/pages/Playground"));
const Contests = lazy(() => import("@/pages/Contests"));
const ContestDetail = lazy(() => import("@/pages/ContestDetail"));
const Leaderboard = lazy(() => import("@/pages/Leaderboard"));
const Submissions = lazy(() => import("@/pages/Submissions"));
const Profile = lazy(() => import("@/pages/Profile"));
const Login = lazy(() => import("@/pages/Login"));
const Register = lazy(() => import("@/pages/Register"));
const Admin = lazy(() => import("@/pages/Admin"));
const ProblemEdit = lazy(() => import("@/pages/admin/ProblemEdit"));
const Teams = lazy(() => import("@/pages/Teams"));
const TeamDetail = lazy(() => import("@/pages/TeamDetail"));
const NotFound = lazy(() => import("@/pages/NotFound"));

function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center pt-16">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-lime/30 border-t-lime animate-spin" />
        <span className="font-mono text-xs text-bone-muted uppercase tracking-ultra-wide">
          Loading<span className="animate-pulse">...</span>
        </span>
      </div>
    </div>
  );
}

function AnimatedRoutes() {
  const location = useLocation();
  return (
    <AnimatePresence mode="wait">
      <Suspense fallback={<PageLoader />}>
        <Routes location={location} key={location.pathname}>
          <Route path="/" element={<PageTransition><Home /></PageTransition>} />
          <Route path="/problems" element={<PageTransition><Problems /></PageTransition>} />
          <Route path="/problems/:id" element={<PageTransition><ProblemDetail /></PageTransition>} />
        <Route path="/playground" element={<PageTransition><Playground /></PageTransition>} />
          <Route path="/contests" element={<PageTransition><Contests /></PageTransition>} />
          <Route path="/contests/:id" element={<PageTransition><ContestDetail /></PageTransition>} />
          <Route path="/leaderboard" element={<PageTransition><Leaderboard /></PageTransition>} />
          <Route path="/submissions" element={<PageTransition><Submissions /></PageTransition>} />
          <Route path="/profile/:username" element={<PageTransition><Profile /></PageTransition>} />
          <Route path="/teams" element={<PageTransition><Teams /></PageTransition>} />
          <Route path="/teams/:id" element={<PageTransition><TeamDetail /></PageTransition>} />
          <Route path="/login" element={<PageTransition><Login /></PageTransition>} />
          <Route path="/register" element={<PageTransition><Register /></PageTransition>} />
          <Route path="/admin" element={<PageTransition><Admin /></PageTransition>} />
          <Route path="/admin/problems/new" element={<PageTransition><ProblemEdit /></PageTransition>} />
          <Route path="/admin/problems/:id/edit" element={<PageTransition><ProblemEdit /></PageTransition>} />
          <Route path="*" element={<PageTransition><NotFound /></PageTransition>} />
        </Routes>
      </Suspense>
    </AnimatePresence>
  );
}

export default function App() {
  const refreshCurrentUser = useAppStore((s) => s.refreshCurrentUser);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);

  // 应用启动时：如果 localStorage 里有 token，就用它刷新用户信息
  // 这样即使数据库中用户信息变化（角色变更、rating 更新），
  // 或 localStorage 中残留旧的 mock 数据（neo_coder），都能被真实数据覆盖
  useEffect(() => {
    refreshCurrentUser();
  }, [refreshCurrentUser]);

  return (
    <ModalProvider>
      <Router>
        <ScrollToTop />
        <GridBackground />
        <Navbar />
        <main className="relative z-10 pt-16">
          <AnimatedRoutes />
        </main>
        <Footer />
      </Router>
      {/* 登录后站点提醒弹窗：仅在已登录时挂载，避免未登录用户的无谓渲染 */}
      {isAuthenticated && <AnnouncementPopup />}
    </ModalProvider>
  );
}
