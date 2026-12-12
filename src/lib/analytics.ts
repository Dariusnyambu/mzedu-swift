import { supabase, supabaseConfigured } from "./supabase";

/**
 * Privacy-conscious analytics: anonymous random IDs only (no IP, names,
 * phones or booking data). The database whitelists event names and property
 * keys, and dedupes on event_id.
 */
export type SiteEvent =
  | "page_view" | "click_book_parcel" | "booking_started" | "booking_completed" | "calculator_used"
  | "quotation_downloaded" | "tracking_search" | "contact_submitted" | "click_whatsapp" | "click_phone";

function id(storage: Storage | undefined, key: string): string {
  try {
    const existing = storage?.getItem(key);
    if (existing) return existing;
    const fresh = crypto.randomUUID();
    storage?.setItem(key, fresh);
    return fresh;
  } catch {
    return crypto.randomUUID();
  }
}

function device(): "mobile" | "tablet" | "desktop" {
  const w = window.innerWidth;
  return w < 640 ? "mobile" : w < 1024 ? "tablet" : "desktop";
}

let firstReferrer: string | null | undefined;
const sentOnce = new Set<string>();

export function trackEvent(event: SiteEvent, properties: Record<string, string | number | boolean> = {}, onceKey?: string) {
  if (typeof window === "undefined" || !supabaseConfigured) return;
  if (onceKey) {
    if (sentOnce.has(onceKey)) return; // guards React re-renders / StrictMode double effects
    sentOnce.add(onceKey);
  }
  if (firstReferrer === undefined) {
    try {
      const r = document.referrer ? new URL(document.referrer).host : null;
      firstReferrer = r && r !== location.host ? r : null;
    } catch { firstReferrer = null; }
  }
  const params = new URLSearchParams(location.search);
  // Supabase query builders are lazy: .then() is what actually sends the request.
  supabase.rpc("log_site_event", {
    e: {
      event_id: crypto.randomUUID(),
      event_name: event,
      page_path: location.pathname,
      visitor_id: id(localStorage, "mzs_vid"),
      session_id: id(sessionStorage, "mzs_sid"),
      referrer_host: firstReferrer,
      utm_source: params.get("utm_source"),
      utm_medium: params.get("utm_medium"),
      utm_campaign: params.get("utm_campaign"),
      device_type: device(),
      properties,
    },
  }).then(() => undefined, () => undefined); // analytics must never break the page
}
