// pagination.js – the page envelope every list endpoint returns, and helpers for database-level search.

/**
 * { items, total, page, pageSize, pages, pagination: { page, limit, pageSize, total, totalPages, hasNextPage, hasPreviousPage } }
 * `pages` (at least 1) is kept for older clients; totalPages is 0 when nothing matches.
 * A page past the end answers an empty `items` with the real totals (hasPreviousPage tells the client to go back).
 */
export function paged(items, total, { page, pageSize }, extra = {}) {
  const totalPages = Math.ceil(total / pageSize);
  return {
    items,
    total,
    page,
    pageSize,
    pages: Math.max(1, totalPages),
    pagination: {
      page, limit: pageSize, pageSize, total, totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
    ...extra,
  };
}

/** Prisma skip/take for a page */
export const skipTake = ({ page, pageSize }) => ({ skip: (page - 1) * pageSize, take: pageSize });

// Prisma's `contains` becomes LIKE '%…%' WITHOUT escaping: a search for "%" or "_" would match everything.
// The text is escaped here (backslash is PostgreSQL's default LIKE escape), so it is always matched literally.
const escapeLike = (text) => String(text).replace(/[\\%_]/g, (c) => `\\${c}`);

/** A Prisma "contains, any case" filter, matched literally */
export const like = (text) => ({ contains: escapeLike(text), mode: 'insensitive' });

/** A Prisma "equals, any case" filter. Prisma uses ILIKE for it too, so it is escaped the same way. */
export const sameText = (text) => ({ equals: escapeLike(text), mode: 'insensitive' });

/** For raw SQL ILIKE: the text escaped and wrapped in % */
export const ilikePattern = (text) => `%${escapeLike(text)}%`;

/** Prisma orderBy from an allowlist: SORTS[sortBy](order), always ending with the id so pages never overlap */
export function orderByOf(sorts, sortBy, order, tieBreak = { id: 'asc' }) {
  const build = sorts[sortBy];
  if (!build) throw new Error(`No sort "${sortBy}"`);   // unreachable: the schema only lets allowed values through
  return [...[].concat(build(order)), tieBreak];
}
