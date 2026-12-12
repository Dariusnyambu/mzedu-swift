import { useQuery } from "@tanstack/react-query";
import { supabase, supabaseConfigured } from "./supabase";
import type { Branch, CompanyInfo, Destination, Faq, HeroSlide, PricingRule, RouteRow, ServicePage, Testimonial } from "./types";

/** Fallbacks used only for company contact details before Supabase is connected. */
export const DEFAULT_COMPANY: CompanyInfo = {
  name: "Mzedu Swift", tagline: "Speed You Trust", phone: "0796 166024", phone_e164: "+254796166024",
  whatsapp: "254796166024", email: "mzeduswift@gmail.com", address: "Nairobi, Kenya", website: null, logo_path: null,
};

const STALE = 60_000;

async function select<T>(table: string, build: (q: any) => any): Promise<T[]> {
  if (!supabaseConfigured) return [];
  const { data, error } = await build(supabase.from(table).select("*"));
  if (error) throw error;
  return (data ?? []) as T[];
}

export const useDestinations = () =>
  useQuery({ queryKey: ["destinations"], staleTime: STALE,
    queryFn: () => select<Destination>("destinations", (q) => q.eq("is_active", true).order("sort_order")) });

export const useBranches = () =>
  useQuery({ queryKey: ["branches"], staleTime: STALE,
    queryFn: () => select<Branch>("branches", (q) => q.eq("is_active", true).order("is_head_office", { ascending: false }).order("name")) });

export const useRoutes = () =>
  useQuery({ queryKey: ["routes"], staleTime: STALE,
    queryFn: async () => {
      if (!supabaseConfigured) return [] as RouteRow[];
      const { data, error } = await supabase.from("routes").select("*, route_stops(destination_id, stop_order)")
        .neq("status", "inactive").order("sort_order");
      if (error) throw error;
      return (data ?? []) as RouteRow[];
    } });

export const usePricing = () =>
  useQuery({ queryKey: ["pricing"], staleTime: STALE,
    queryFn: () => select<PricingRule>("pricing_rules", (q) => q.eq("is_active", true).is("destination_id", null).is("route_id", null).order("price")) });

export const useHeroSlides = () =>
  useQuery({ queryKey: ["hero_slides"], staleTime: STALE,
    queryFn: () => select<HeroSlide>("hero_slides", (q) => q.eq("is_active", true).order("sort_order")) });

export const useServices = () =>
  useQuery({ queryKey: ["services"], staleTime: STALE,
    queryFn: () => select<ServicePage>("service_pages", (q) => q.eq("is_active", true).order("sort_order")) });

export const useFaqs = () =>
  useQuery({ queryKey: ["faqs"], staleTime: STALE,
    queryFn: () => select<Faq>("faqs", (q) => q.eq("is_active", true).order("sort_order")) });

export const useTestimonials = () =>
  useQuery({ queryKey: ["testimonials"], staleTime: STALE,
    queryFn: () => select<Testimonial>("testimonials", (q) => q.eq("is_approved", true).order("sort_order")) });

export function useSetting<T>(key: string, fallback: T) {
  const q = useQuery({ queryKey: ["setting", key], staleTime: STALE,
    queryFn: async () => {
      if (!supabaseConfigured) return null;
      const { data, error } = await supabase.from("site_settings").select("value").eq("key", key).maybeSingle();
      if (error) throw error;
      return (data?.value ?? null) as T | null;
    } });
  return { ...q, value: { ...fallback, ...(q.data ?? {}) } as T };
}

export const useCompany = () => useSetting<CompanyInfo>("company_info", DEFAULT_COMPANY).value;
