import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { supabase } from "../supabase";

export type Filter = [column: string, op: "eq" | "in" | "gte" | "lt" | "is" | "or", value: unknown];
export interface ListParams { search?: string; filters?: Filter[]; sort?: { column: string; asc: boolean }; page: number; pageSize: number }

/**
 * Builds the ILIKE pattern for search. Phone-like input is normalised so staff can type
 * "0712 345 678" and still match the stored "+254712345678"; everything else is matched
 * literally (LIKE wildcards escaped).
 */
export function like(raw: string): string {
  const t = raw.toLowerCase().trim();
  if (/^[+\d][\d\s()-]{5,}$/.test(t)) {
    const d = t.replace(/\D/g, "");
    return `%${d.startsWith("0") ? `254${d.slice(1)}` : d}%`;
  }
  return `%${t.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

function build(table: string, p: Omit<ListParams, "page" | "pageSize">, count = true) {
  let q = supabase.from(table).select("*", count ? { count: "exact" } : undefined);
  if (p.search?.trim()) q = q.ilike("search_text", like(p.search));
  for (const [col, op, v] of p.filters ?? []) {
    if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) continue;
    q = op === "in" ? q.in(col, v as unknown[]) : op === "is" ? q.is(col, v as null) : op === "or" ? q.or(v as string) : (q as any)[op](col, v);
  }
  if (p.sort) q = q.order(p.sort.column, { ascending: p.sort.asc, nullsFirst: false });
  return q;
}

/** Server-side paginated, filtered, sorted list from a (RLS-protected) table or view. */
export function useList<T>(table: string, p: ListParams, enabled = true) {
  return useQuery({
    queryKey: ["list", table, p], enabled, placeholderData: keepPreviousData,
    queryFn: async () => {
      const from = p.page * p.pageSize;
      const { data, count, error } = await build(table, p).range(from, from + p.pageSize - 1);
      if (error) throw error;
      return { rows: (data ?? []) as T[], total: count ?? 0 };
    },
  });
}

/** All rows matching the same filters (for CSV export), capped for safety. */
export async function fetchAll<T>(table: string, p: Omit<ListParams, "page" | "pageSize">, cap = 10000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < cap; from += 1000) {
    const { data, error } = await build(table, p, false).range(from, from + 999);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function rpcOrThrow<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}
