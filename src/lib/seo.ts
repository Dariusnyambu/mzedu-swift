import { supabase, supabaseConfigured } from "./supabase";

export interface SeoEntry { title?: string; description?: string; og_image?: string | null; canonical?: string | null; noindex?: boolean }
export interface SeoDefaults { title?: string; description?: string; og_image?: string | null; canonical_base?: string | null; indexing?: boolean }
export interface SeoData { defaults: SeoDefaults; pages: Record<string, SeoEntry> }

let cache: { at: number; data: SeoData } | null = null;

/** Loads SEO settings from Supabase (admin-editable). Never throws: pages fall back to built-in text. */
export async function fetchSeo(): Promise<SeoData | null> {
  if (!supabaseConfigured) return null;
  if (cache && Date.now() - cache.at < 60_000) return cache.data;
  try {
    const { data, error } = await supabase.from("site_settings").select("key,value").in("key", ["seo_defaults", "page_seo"]);
    if (error) return cache?.data ?? null;
    const get = (k: string) => data?.find((r) => r.key === k)?.value;
    const out = { defaults: (get("seo_defaults") ?? {}) as SeoDefaults, pages: (get("page_seo") ?? {}) as Record<string, SeoEntry> };
    cache = { at: Date.now(), data: out };
    return out;
  } catch { return cache?.data ?? null; }
}

const imageUrl = (v?: string | null) => {
  if (!v) return null;
  if (/^https?:\/\//.test(v)) return v;
  const base = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  return base ? `${base}/storage/v1/object/public/site-media/${v}` : null;
};

/**
 * Builds <head> content for a page: admin-configured values win, then the page's built-in
 * fallback. Used in route `head()` so it is present in the server-rendered HTML.
 */
export function seoHead(path: string, fallback: { title: string; description?: string }, seo?: SeoData | null) {
  const d = seo?.defaults ?? {};
  const p = seo?.pages?.[path] ?? {};
  const title = p.title || fallback.title || d.title;
  const description = p.description || fallback.description || d.description;
  const image = imageUrl(p.og_image ?? d.og_image);
  const noindex = d.indexing === false || p.noindex === true;
  const canonical = p.canonical || (d.canonical_base ? `${d.canonical_base.replace(/\/$/, "")}${path === "/" ? "" : path}` : null);
  const meta: Record<string, string>[] = [{ title: title! }];
  if (description) meta.push({ name: "description", content: description }, { property: "og:description", content: description });
  meta.push({ property: "og:title", content: title! }, { property: "og:type", content: "website" });
  if (image) meta.push({ property: "og:image", content: image }, { name: "twitter:card", content: "summary_large_image" });
  if (noindex) meta.push({ name: "robots", content: "noindex, nofollow" });
  return { meta, links: canonical ? [{ rel: "canonical", href: canonical }] : [] };
}
