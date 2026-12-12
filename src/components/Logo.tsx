import logoMark from "@/assets/logo-mark.png";
import { useCompany } from "@/lib/queries";
import { storageUrl } from "@/lib/supabase";

/** Uses the logo uploaded in Admin → Settings, falling back to the bundled mark. */
export function Logo({ variant = "dark" }: { variant?: "dark" | "light" }) {
  const company = useCompany();
  const textColor = variant === "light" ? "text-white" : "text-navy";
  const [first, ...rest] = (company.name || "Mzedu Swift").toUpperCase().split(" ");
  return (
    <a href="/" className="flex items-center gap-2.5 group">
      <img src={storageUrl(company.logo_path) ?? logoMark} alt={company.name} width={36} height={36} className="h-9 w-9 object-contain transition-transform group-hover:scale-110" />
      <div className="leading-none">
        <div className={`font-display text-xl font-extrabold tracking-tight ${textColor}`}>
          {first} <span className="text-orange">{rest.join(" ")}</span>
        </div>
        <div className={`text-[10px] font-semibold tracking-[0.25em] ${variant === "light" ? "text-white/70" : "text-muted-foreground"}`}>
          {(company.tagline || "Speed You Trust").toUpperCase()}
        </div>
      </div>
    </a>
  );
}
