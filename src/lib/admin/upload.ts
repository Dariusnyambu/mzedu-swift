import { supabase } from "../supabase";

const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/avif"];
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Scales an image down to `maxWidth` (never up) and re-encodes as WebP for fast page loads. */
export async function prepareImage(file: File, maxWidth: number, quality = 0.82): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxWidth / bmp.width);
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/webp", quality));
  if (!blob) throw new Error("This browser couldn't process the image. Try a JPEG or PNG.");
  return blob;
}

export function validateImage(file: File) {
  if (!ALLOWED.includes(file.type)) throw new Error("Use a JPEG, PNG, WebP or AVIF image.");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("That image is over 10 MB. Choose a smaller one.");
}

/**
 * Uploads an optimised full-size image plus a 960px "-sm" variant (used as a responsive srcset
 * source) to the public `site-media` bucket. Returns the storage path of the full-size file.
 */
export async function uploadSiteImage(file: File, folder: string, opts: { maxWidth?: number; withSmall?: boolean } = {}): Promise<string> {
  validateImage(file);
  const id = crypto.randomUUID();
  const path = `${folder}/${id}.webp`;
  const full = await prepareImage(file, opts.maxWidth ?? 1920);
  const up = await supabase.storage.from("site-media").upload(path, full, { contentType: "image/webp", cacheControl: "31536000" });
  if (up.error) throw new Error(up.error.message.includes("row-level security") ? "You don't have permission to upload images." : up.error.message);
  if (opts.withSmall) {
    const small = await prepareImage(file, 960, 0.8);
    await supabase.storage.from("site-media").upload(`${folder}/${id}-sm.webp`, small, { contentType: "image/webp", cacheControl: "31536000" });
  }
  return path;
}

/** Best-effort cleanup of an image and its small variant after replacing/deleting it. */
export async function removeSiteImage(path?: string | null) {
  if (!path || /^https?:/.test(path)) return;
  await supabase.storage.from("site-media").remove([path, path.replace(/\.webp$/, "-sm.webp")]);
}
