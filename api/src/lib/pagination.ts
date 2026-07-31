// 通用分页工具：解析请求中的 page/pageSize，并返回安全值
export interface PageQuery {
  page: number;      // 1-based
  pageSize: number;
  offset: number;    // = (page - 1) * pageSize
  skip: number;      // 在切片前跳过前 N 项（用于 UI 排除已单独展示的项）
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;       // 跳过 skip 后的可分页总数（用于分页计算和"共 N 项"显示）
  totalAll: number;    // 原始总数（含 skip 的项）
  page: number;
  pageSize: number;
  totalPages: number;
}

export function parsePaging(req: { query: Record<string, unknown> }, defaultSize = 20): PageQuery {
  const rawPage = Number(req.query.page);
  const rawSize = Number(req.query.pageSize);
  const rawSkip = Number(req.query.skip);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;
  // 限制每页 1-100
  const pageSize = Number.isFinite(rawSize) && rawSize > 0
    ? Math.min(100, Math.max(1, Math.floor(rawSize)))
    : defaultSize;
  const skip = Number.isFinite(rawSkip) && rawSkip > 0 ? Math.floor(rawSkip) : 0;
  return {
    page,
    pageSize,
    offset: (page - 1) * pageSize,
    skip,
  };
}

export function paginate<T>(items: T[], p: PageQuery): PaginatedResult<T> {
  const totalAll = items.length;
  // 先应用 skip，再分页
  const pool = p.skip > 0 ? items.slice(p.skip) : items;
  const total = pool.length;
  const totalPages = Math.max(1, Math.ceil(total / p.pageSize));
  const safePage = Math.min(p.page, totalPages);
  const start = (safePage - 1) * p.pageSize;
  const sliced = pool.slice(start, start + p.pageSize);
  return {
    items: sliced,
    total,
    totalAll,
    page: safePage,
    pageSize: p.pageSize,
    totalPages,
  };
}
