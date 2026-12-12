import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useHeroSlides } from "@/lib/queries";
import { storageUrl } from "@/lib/supabase";
import { trackEvent } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import type { HeroSlide } from "@/lib/types";
import heroVan from "@/assets/hero-van.webp";
import heroParcels from "@/assets/hero-parcels.webp";
import heroRoad from "@/assets/hero-road.webp";

// Bundled fallbacks, used until real photography is uploaded via the CMS.
const FALLBACK_IMAGES = [heroVan, heroRoad, heroParcels, heroVan];
const FALLBACK_SLIDES: HeroSlide[] = [
  { id: "f1", headline: "Your Parcels, Our Priority.", description: "Reliable and convenient parcel delivery connecting people, businesses and destinations.", image_path: null, image_url: null, image_alt: "Courier van loaded with parcels", primary_cta_label: "Book a Parcel", primary_cta_href: "/book", secondary_cta_label: "Track Your Parcel", secondary_cta_href: "/track", duration_ms: 6500, sort_order: 1 },
  { id: "f2", headline: "Moving Goods. Connecting Destinations.", description: "Count on Mzedu Swift to move your goods safely and efficiently across our delivery network.", image_path: null, image_url: null, image_alt: "Delivery vehicle on the road", primary_cta_label: "Explore Our Routes", primary_cta_href: "/routes", secondary_cta_label: "Calculate Delivery Cost", secondary_cta_href: "/calculator", duration_ms: 6500, sort_order: 2 },
  { id: "f3", headline: "Every Parcel Matters.", description: "From collection to delivery, we make moving your parcels simple and convenient.", image_path: null, image_url: null, image_alt: "Parcels stacked and ready for dispatch", primary_cta_label: "Send a Parcel", primary_cta_href: "/book", secondary_cta_label: "Track Your Delivery", secondary_cta_href: "/track", duration_ms: 6500, sort_order: 3 },
  { id: "f4", headline: "Your Delivery Journey Starts Here.", description: "Get your delivery estimate, book your parcel and follow its journey with our tracking system.", image_path: null, image_url: null, image_alt: "Courier van ready for delivery", primary_cta_label: "Calculate Cost", primary_cta_href: "/calculator", secondary_cta_label: "Book Now", secondary_cta_href: "/book", duration_ms: 6500, sort_order: 4 },
];

function CTA({ href, label, primary }: { href: string | null; label: string | null; primary?: boolean }) {
  if (!href || !label) return null;
  const cls = primary
    ? "inline-flex items-center gap-2 rounded-full bg-gradient-brand px-6 py-3.5 font-semibold text-white shadow-brand hover:opacity-95 transition"
    : "inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 backdrop-blur px-6 py-3.5 font-semibold text-white hover:bg-white/20 transition";
  const onClick = () => { if (href.startsWith("/book")) trackEvent("click_book_parcel", { source: "hero" }); };
  if (/^https?:/.test(href)) return <a href={href} className={cls} onClick={onClick}>{label}</a>;
  return <Link to={href} className={cls} onClick={onClick}>{label}{primary ? <ArrowRight className="h-4 w-4" /> : null}</Link>;
}

export function HeroSlider({ preview, limit }: { preview?: HeroSlide[]; limit?: number }) {
  const { data, isLoading } = useHeroSlides();
  const all = preview ?? (data && data.length ? data : isLoading ? [] : FALLBACK_SLIDES);
  const slides = limit ? all.slice(0, limit) : all;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const reduce = useReducedMotion();
  const touchX = useRef<number | null>(null);
  const count = slides.length;
  const current = slides[index % Math.max(count, 1)];

  const go = useCallback((n: number) => setIndex((i) => (count ? (i + n + count) % count : 0)), [count]);
  const goTo = (n: number) => { setIndex(n); setUserPaused(true); };

  useEffect(() => {
    if (!count || paused || userPaused || reduce) return;
    const t = setTimeout(() => go(1), current?.duration_ms ?? 6500);
    return () => clearTimeout(t);
  }, [index, count, paused, userPaused, reduce, go, current]);

  if (!current) return <section className="h-[78vh] min-h-[520px] bg-gradient-hero" aria-busy="true" />;

  const img = storageUrl(current.image_path) ?? current.image_url ?? FALLBACK_IMAGES[index % FALLBACK_IMAGES.length];
  // Uploaded slides have a 960px "-sm" sibling; let the browser pick the right size for the screen.
  const hasSm = !!current.image_path && /^hero\/.+\.webp$/.test(current.image_path);
  const srcSet = hasSm ? `${storageUrl(current.image_path!.replace(/\.webp$/, "-sm.webp"))} 960w, ${img} 1920w` : undefined;

  return (
    <section
      className={cn("relative overflow-hidden bg-navy text-white", preview ? "h-[480px]" : "h-[82vh] min-h-[560px] max-h-[820px]")}
      aria-roledescription="carousel" aria-label="Mzedu Swift highlights"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)} onBlurCapture={() => setPaused(false)}
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX; setUserPaused(true); }}
      onTouchEnd={(e) => {
        if (touchX.current == null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
        touchX.current = null;
      }}
    >
      <AnimatePresence initial={false}>
        <motion.div key={current.id} className="absolute inset-0"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 1.1 }}>
          <motion.img src={img} srcSet={srcSet} sizes="100vw" alt={current.image_alt} className="h-full w-full object-cover"
            initial={{ scale: reduce ? 1 : 1.08 }} animate={{ scale: 1 }} transition={{ duration: reduce ? 0 : 7, ease: "easeOut" }}
            fetchPriority={index === 0 ? "high" : "auto"} decoding="async" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#06123a]/95 via-[#06123a]/75 to-[#06123a]/20" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#06123a]/80 via-transparent to-transparent" />
        </motion.div>
      </AnimatePresence>

      <div className="relative z-10 container mx-auto h-full px-4 flex items-center">
        <AnimatePresence mode="wait">
          <motion.div key={current.id} className="max-w-2xl space-y-6"
            initial={{ opacity: 0, y: reduce ? 0 : 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduce ? 0 : -12 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            role="group" aria-roledescription="slide" aria-label={`${index + 1} of ${count}`}>
            <div className="text-xs font-semibold uppercase tracking-[0.25em] text-orange">Mzedu Swift · Speed You Trust</div>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-7xl font-extrabold leading-[1.03] text-balance">{current.headline}</h1>
            {current.description ? <p className="text-lg text-white/85 max-w-xl">{current.description}</p> : null}
            <div className="flex flex-wrap gap-3 pt-1">
              <CTA href={current.primary_cta_href} label={current.primary_cta_label} primary />
              <CTA href={current.secondary_cta_href} label={current.secondary_cta_label} />
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {count > 1 ? (
        <div className="absolute z-20 bottom-20 inset-x-0">
          <div className="container mx-auto px-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2" role="tablist" aria-label="Choose slide">
              {slides.map((s, i) => (
                <button key={s.id} role="tab" aria-selected={i === index} aria-label={`Go to slide ${i + 1}: ${s.headline}`}
                  onClick={() => goTo(i)} className="group relative h-1.5 w-10 sm:w-14 overflow-hidden rounded-full bg-white/25">
                  {i === index ? (
                    <motion.span key={`${s.id}-${index}-${paused || userPaused}`} className="absolute inset-y-0 left-0 bg-orange"
                      initial={{ width: paused || userPaused || reduce ? "100%" : "0%" }} animate={{ width: "100%" }}
                      transition={{ duration: paused || userPaused || reduce ? 0 : (s.duration_ms ?? 6500) / 1000, ease: "linear" }} />
                  ) : null}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => setUserPaused((p) => !p)} aria-label={userPaused ? "Resume slideshow" : "Pause slideshow"}
                className="h-11 w-11 rounded-full border border-white/25 bg-white/10 backdrop-blur flex items-center justify-center hover:bg-white/20">
                {userPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              </button>
              <button onClick={() => { go(-1); setUserPaused(true); }} aria-label="Previous slide"
                className="h-11 w-11 rounded-full border border-white/25 bg-white/10 backdrop-blur flex items-center justify-center hover:bg-white/20">
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button onClick={() => { go(1); setUserPaused(true); }} aria-label="Next slide"
                className="h-11 w-11 rounded-full border border-white/25 bg-white/10 backdrop-blur flex items-center justify-center hover:bg-white/20">
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
