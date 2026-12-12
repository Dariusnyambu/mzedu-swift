import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** True when the public Supabase env vars are present. */
export const supabaseConfigured = Boolean(url && anonKey);

/**
 * Browser/SSR client using the anon key only. All protection comes from RLS
 * and SECURITY DEFINER database functions — the service-role key is never
 * shipped to the frontend.
 */
export const supabase: SupabaseClient = createClient(
  url ?? "http://localhost:54321",
  anonKey ?? "public-anon-key-not-configured",
  {
    auth: {
      persistSession: typeof window !== "undefined",
      autoRefreshToken: typeof window !== "undefined",
      storageKey: "mzedu-auth",
    },
  },
);

/**
 * Turns a raw database/API error into something a customer can act on. The technical detail is
 * logged to the console (and a short code is appended) so support can diagnose it.
 */
export function friendlyError(fn: string, error: { message?: string; code?: string; details?: string; hint?: string }): string {
  console.error(`[Mzedu Swift] ${fn} failed`, error);
  const msg = error.message ?? "";
  const code = error.code ? ` (error ${error.code})` : "";
  // Function missing from the API (migrations not run / schema cache stale)
  if (error.code === "PGRST202" || /Could not find the function|schema cache/i.test(msg)) {
    return `This feature isn't fully set up yet. Please call us to book or get a quote.${code}`;
  }
  // Server-side function failed internally (e.g. a missing database extension)
  if (error.code === "42883" || /function .* does not exist/i.test(msg)) {
    return `We hit a system problem while processing this. Please try again shortly or call us.${code}`;
  }
  if (error.code === "42501" || /permission denied|row-level security/i.test(msg)) {
    return `You don't have permission to do that.${code}`;
  }
  if (/Failed to fetch|NetworkError|fetch failed|timeout/i.test(msg)) {
    return "We couldn't reach our servers. Check your internet connection and try again.";
  }
  // Business-rule messages raised on purpose by our own functions are already user-friendly.
  if (error.code === "P0001" && msg) return msg;
  return `Something went wrong on our side. Please try again or call us.${code}`;
}

/** Calls a database function and throws a readable error on failure. */
export async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabaseConfigured) throw new Error("The booking system isn't connected yet. Please call us to book.");
  let res;
  try { res = await supabase.rpc(fn, args); }
  catch (e) { throw new Error(friendlyError(fn, { message: (e as Error).message })); }
  if (res.error) throw new Error(friendlyError(fn, res.error));
  return res.data as T;
}

export function storageUrl(path?: string | null): string | null {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  return supabase.storage.from("site-media").getPublicUrl(path).data.publicUrl;
}
