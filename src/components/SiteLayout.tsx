import { MessageCircle } from "lucide-react";
import { Header } from "./Header";
import { Footer } from "./Footer";
import { useCompany } from "@/lib/queries";
import { waHref } from "@/lib/format";
import { trackEvent } from "@/lib/analytics";

export function SiteLayout({ children }: { children: React.ReactNode }) {
  const c = useCompany();
  return (
    <div className="min-h-screen flex flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] rounded bg-orange px-3 py-2 text-white">Skip to content</a>
      <Header />
      <main id="main" className="flex-1">{children}</main>
      <Footer />
      <a href={waHref(c.whatsapp, "Hello Mzedu Swift, I'd like help with a parcel.")} target="_blank" rel="noreferrer"
        onClick={() => trackEvent("click_whatsapp", { source: "floating" })}
        className="fixed bottom-5 right-5 z-40 rounded-full bg-[#25D366] text-white p-4 shadow-lg hover:scale-105 transition"
        aria-label="Chat with Mzedu Swift on WhatsApp">
        <MessageCircle className="h-6 w-6" />
      </a>
    </div>
  );
}
