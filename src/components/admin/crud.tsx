import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/lib/supabase";
import { Spinner } from "@/components/site/ui";
import { aPrimary, aSecondary } from "./primitives";

/** Public-site query keys to refresh after admin edits, so the website reflects changes immediately. */
const PUBLIC_KEYS = ["branches", "routes", "destinations", "pricing", "hero_slides", "services", "faqs", "testimonials", "setting"];

export function useSave(table: string, opts: { onDone?: () => void; success?: string } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: Record<string, unknown> }) => {
      const res = id ? await supabase.from(table).update(values).eq("id", id) : await supabase.from(table).insert(values);
      if (res.error) throw new Error(friendly(res.error.message, res.error.code));
    },
    onSuccess: () => {
      toast.success(opts.success ?? "Saved");
      qc.invalidateQueries({ queryKey: ["admin", table] });
      PUBLIC_KEYS.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      opts.onDone?.();
    },
    onError: (e) => toast.error((e as Error).message),
  });
}

export function friendly(msg: string, code?: string) {
  if (code === "23505") return "That name or code is already in use.";
  if (code === "23503") return "This record is used by existing bookings, so it can't be deleted. Deactivate it instead.";
  if (code === "23514") return "Some values are outside the allowed range. Check the form and try again.";
  if (code === "42501" || /row-level security/.test(msg)) return "You don't have permission to do that.";
  return msg;
}

export function EditDialog({ title, open, onClose, onSubmit, busy, children, wide }: {
  title: string; open: boolean; onClose: () => void; onSubmit: () => void; busy: boolean; children: React.ReactNode; wide?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className={(wide ? "max-w-2xl" : "max-w-lg") + " max-h-[90vh] overflow-y-auto"}>
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="space-y-3">
          {children}
          <DialogFooter className="pt-2"><button type="button" className={aSecondary} onClick={onClose} disabled={busy}>Cancel</button>
            <button className={aPrimary} disabled={busy}>{busy ? <Spinner /> : null}Save</button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export const nul = (v: string) => (v.trim() === "" ? null : v.trim());
export const num = (v: string) => (v.trim() === "" ? null : Number(v));
