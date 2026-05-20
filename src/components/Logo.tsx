import logoMark from "@/assets/logo-mark.png";

export function Logo({ variant = "dark" }: { variant?: "dark" | "light" }) {
  const textColor = variant === "light" ? "text-white" : "text-navy";
  return (
    <a href="/" className="flex items-center gap-2.5 group">
      <img src={logoMark} alt="Mzedu Swift" width={36} height={36} className="h-9 w-9 transition-transform group-hover:scale-110" />
      <div className="leading-none">
        <div className={`font-display text-xl font-extrabold tracking-tight ${textColor}`}>
          MZEDU <span className="text-orange">SWIFT</span>
        </div>
        <div className={`text-[10px] font-semibold tracking-[0.25em] ${variant === "light" ? "text-white/70" : "text-muted-foreground"}`}>
          SPEED YOU TRUST
        </div>
      </div>
    </a>
  );
}
