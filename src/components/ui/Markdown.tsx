import { useMemo } from "react";
import { marked } from "marked";
import markedKatex from "marked-katex-extension";
import "katex/dist/katex.min.css";

// 配置 marked：开启 GFM、换行转 <br>
marked.use({
  gfm: true,
  breaks: true,
});

// 启用 KaTeX 数学公式支持（$...$ 行内，$$...$$ 块级）
// nonStandard: 放宽分隔符限制，允许 $ 后紧跟任意字符（如 ($...$)、中文紧贴 $ 等）
marked.use(
  markedKatex({
    throwOnError: false,
    output: "html",
    nonStandard: true,
  }),
);

interface MarkdownProps {
  /** Markdown 文本 */
  children: string;
  /** 自定义 className（外层容器） */
  className?: string;
}

/**
 * 预处理 Markdown 文本以修复常见的表格解析问题：
 * 1. 规范化换行符：将 \r\n 和 \r 统一为 \n（避免 Windows 换行符破坏 GFM 表格解析）
 * 2. 修复缺失分隔行的表格：如果检测到表格头行紧跟数据行（缺少 |---| 分隔行），自动插入
 *    仅在表格的"第一行（表头）→ 第二行"位置插入分隔行，避免对已经规范化的表格重复插入
 */
function preprocessMarkdown(md: string): string {
  if (!md) return "";
  // 1. 规范化换行符
  let out = md.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  // 2. 修复缺失分隔行的表格
  //    判断是否为分隔行：仅包含 |、-、:、空格
  const isSeparator = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) return false;
    // 去掉 | 和空格后，应该只剩 -、:
    const content = trimmed.replace(/[|\s]/g, "");
    return content.length > 0 && /^[-:]+$/.test(content);
  };
  const isTableRow = (line: string) => line.trimStart().startsWith("|");

  const lines = out.split("\n");
  const result: string[] = [];
  // 跟踪当前是否在表格块内、表格是否已经有分隔行
  let inTable = false;
  let tableHasSeparator = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const nextLine = lines[i + 1];
    result.push(line);

    if (!isTableRow(line)) {
      // 离开表格块，重置状态
      inTable = false;
      tableHasSeparator = false;
      continue;
    }

    // 当前行是表格行
    if (!inTable) {
      // 表格起始：标记进入表格，尚未见到分隔行
      inTable = true;
      tableHasSeparator = false;
    }
    if (isSeparator(line)) {
      tableHasSeparator = true;
    }

    // 仅在表格"未见过分隔行"且下一行也是数据行时插入
    if (!tableHasSeparator && nextLine !== undefined && isTableRow(nextLine) && !isSeparator(nextLine)) {
      const colCount = Math.max(0, line.split("|").length - 2);
      const cols = Math.max(2, colCount);
      const sep = "| " + Array(cols).fill("---").join(" | ") + " |";
      result.push(sep);
      tableHasSeparator = true; // 标记已插入分隔行
    }
  }
  return result.join("\n");
}

/**
 * 渲染 Markdown 文本为 HTML。
 * - 仅管理员可写描述，输入来源可信，使用 dangerouslySetInnerHTML 直接渲染。
 * - 图片 URL 形如 `/uploads/...`，前端通过 Vite 代理或直接走同源 API。
 * - 支持 GFM、换行转 <br>、KaTeX 数学公式（$...$ 与 $$...$$）。
 */
export default function Markdown({ children, className }: MarkdownProps) {
  const html = useMemo(() => {
    if (!children) return "";
    try {
      const processed = preprocessMarkdown(children);
      return marked.parse(processed, { async: false }) as string;
    } catch {
      // 解析失败时退化为纯文本
      return `<p>${escapeHtml(children)}</p>`;
    }
  }, [children]);

  return (
    <div
      className={["markdown-body", className].filter(Boolean).join(" ")}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
