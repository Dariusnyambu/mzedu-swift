import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ImagePlus, Trash2 } from "lucide-react";
import { supabase, storageUrl } from "@/lib/supabase";
import { rpcOrThrow } from "@/lib/admin/data";
import { validateImage } from "@/lib/admin/upload";
import { aSecondary } from "../primitives";
import { cn } from "@/lib/utils";

const PUBLIC_KEYS = ["setting", "hero_slides", "services", "faqs", "testimonials"];
const invalidatePublic = (qc: ReturnType<typeof useQueryClient>) => PUBLIC_KEYS.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

/** Reads one settings row as an admin (includes non-public keys). */
export function useSettingRow<T extends object>(key: string, fallback: T) {
  const q = useQuery({
    queryKey: ["admin", "setting", key],
    queryFn: async () => {
      const { data, error } = await supabase.from("site_settings").select("value,is_public").eq("key", key).maybeSingle();
      if (error) throw error;
      return data as { value: T; is_public: boolean } | null;
    },
  });
  return { ...q, value: { ...fallback, ...((q.data?.value as T) ?? {}) } as T, isPublic: q.data?.is_public ?? true, exists: !!q.data };
}

/**
 * Saves a settings row. RLS silently matches 0 rows when you lack permission, so we ask for the
 * updated row back and surface a clear error instead of pretending it saved.
 */
export function useSaveSetting(key: string, success = "Saved — the website is updated") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (value: unknown) => {
      const { data, error } = await supabase.from("site_settings").update({ value }).eq("key", key).select("key");
      if (error) throw new Error(error.message);
      if (!data?.length) {
        const ins = await supabase.from("site_settings").insert({ key, value, is_public: true });
        if (ins.error) throw new Error("You don't have permission to change this setting (Super Admin only).");
      }
    },
    onSuccess: () => { toast.success(success); qc.invalidateQueries({ queryKey: ["admin", "setting", key] }); invalidatePublic(qc); },
    onError: (e) => toast.error((e as Error).message),
  });
}

export function useReorder(table: "hero_slides" | "faqs" | "service_pages" | "testimonials") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => rpcOrThrow("reorder_items", { p_table: table, p_ids: ids }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin", table] }); invalidatePublic(qc); },
    onError: (e) => toast.error((e as Error).message),
  });
}

export function moveId(ids: string[], i: number, d: -1 | 1) {
  const n = [...ids]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n;
}

export function ReorderButtons({ index, count, onMove }: { index: number; count: number; onMove: (d: -1 | 1) => void }) {
  return (
    <div className="flex flex-col">
      <button type="button" aria-label="Move up" disabled={index === 0} onClick={() => onMove(-1)} className="p-1 hover:text-orange disabled:opacity-25"><ArrowUp className="h-4 w-4" /></button>
      <button type="button" aria-label="Move down" disabled={index === count - 1} onClick={() => onMove(1)} className="p-1 hover:text-orange disabled:opacity-25"><ArrowDown className="h-4 w-4" /></button>
    </div>
  );
}

/** File picker with live preview. The file is only uploaded when the surrounding form is saved. */
export function ImageField({ label, currentPath, currentUrl, file, onFile, onClear, hint }: {
  label: string; currentPath?: string | null; currentUrl?: string | null; file: File | null; onFile: (f: File) => void; onClear?: () => void; hint?: string;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!file) { setPreview(null); return; } const u = URL.createObjectURL(file); setPreview(u); return () => URL.revokeObjectURL(u); }, [file]);
  const shown = preview ?? storageUrl(currentPath) ?? currentUrl ?? null;
  return (
    <div className="space-y-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="flex items-center gap-3">
        <div className={cn("h-20 w-32 rounded-lg border border-dashed border-border bg-muted/40 overflow-hidden flex items-center justify-center shrink-0")}>
          {shown ? <img src={shown} alt="" className="h-full w-full object-cover" /> : <ImagePlus className="h-6 w-6 text-muted-foreground" />}
        </div>
        <div className="space-y-1.5">
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/avif" aria-label={label} className="sr-only" data-testid="image-input"
            onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; try { validateImage(f); onFile(f); } catch (err) { toast.error((err as Error).message); } e.target.value = ""; }} />
          <div className="flex gap-2">
            <button type="button" className={aSecondary} onClick={() => input.current?.click()}><ImagePlus className="h-4 w-4" />{shown ? "Replace image" : "Choose image"}</button>
            {onClear && (shown) ? <button type="button" className={aSecondary} onClick={onClear} aria-label="Remove image"><Trash2 className="h-4 w-4" /></button> : null}
          </div>
          <p className="text-xs text-muted-foreground">{hint ?? "JPEG, PNG or WebP up to 10 MB. Resized and compressed automatically."}</p>
        </div>
      </div>
    </div>
  );
}
