import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";

/**
 * 路由切换时自动滚动到顶部
 * - 排除带 hash 的链接（如 /problems#tag-dp，让浏览器自动滚动到锚点）
 * - 使用 useLayoutEffect 而非 useEffect，确保在 framer-motion 的 layoutId
 *   动画计算位置之前完成滚动，避免导航栏指示条从错误位置开始动画
 */
export default function ScrollToTop() {
  const { pathname, hash, key } = useLocation();

  useLayoutEffect(() => {
    if (hash) {
      // 有锚点：尝试滚动到对应元素
      const el = document.querySelector(hash);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
    }
    // 默认滚到顶部（同步执行，在浏览器绘制前完成）
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
  }, [pathname, hash, key]);

  return null;
}
