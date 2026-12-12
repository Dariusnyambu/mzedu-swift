// Lazy-loaded PDF helpers: @react-pdf/renderer is only downloaded when a
// customer actually generates a document, and never runs during SSR.
import type { CompanyInfo, Quote, Receipt } from "../types";
import logoMark from "@/assets/logo-mark.png";

/** Company logo for PDFs: the uploaded one if reachable, otherwise the bundled mark (never a broken image). */
async function resolveLogo(company: CompanyInfo): Promise<string> {
  const base = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  if (company.logo_path && base) {
    try {
      const url = /^https?:/.test(company.logo_path) ? company.logo_path : `${base}/storage/v1/object/public/site-media/${company.logo_path}`;
      const blob = await (await fetch(url)).blob();
      if (blob.type.startsWith("image/") && blob.type !== "image/svg+xml") {
        return await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(blob); });
      }
    } catch { /* fall through */ }
  }
  return absolute(logoMark);
}

function absolute(url: string) {
  return new URL(url, window.location.origin).toString();
}

async function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function print(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const frame = Object.assign(document.createElement("iframe"), { src: url });
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.onload = () => { frame.contentWindow?.focus(); frame.contentWindow?.print(); };
  document.body.appendChild(frame);
  setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 120_000);
}

export function trackingUrl(tracking: string) {
  return `${window.location.origin}/track?t=${encodeURIComponent(tracking)}`;
}

export async function quotationBlob(quote: Quote, company: CompanyInfo, description?: string) {
  const [{ pdf }, { QuotationDocument }] = await Promise.all([import("@react-pdf/renderer"), import("./QuotationDocument")]);
  return pdf(QuotationDocument({ quote, company, description, logoSrc: await resolveLogo(company) })).toBlob();
}

export async function receiptBlob(r: Receipt, company: CompanyInfo) {
  const [{ pdf }, { ReceiptDocument }, QR] = await Promise.all([
    import("@react-pdf/renderer"), import("./ReceiptDocument"), import("qrcode"),
  ]);
  const trackUrl = trackingUrl(r.tracking_number);
  const qrSrc = await QR.toDataURL(trackUrl, { margin: 1, width: 300, color: { dark: "#0B1F5C" } });
  return pdf(ReceiptDocument({ r, company, logoSrc: await resolveLogo(company), qrSrc, trackUrl })).toBlob();
}

export const downloadQuotation = async (q: Quote, c: CompanyInfo, d?: string) =>
  save(await quotationBlob(q, c, d), `Mzedu-Swift-Quotation-${q.reference ?? "estimate"}.pdf`);
export const printQuotation = async (q: Quote, c: CompanyInfo, d?: string) => print(await quotationBlob(q, c, d));
export const downloadReceipt = async (r: Receipt, c: CompanyInfo) =>
  save(await receiptBlob(r, c), `Mzedu-Swift-Receipt-${r.booking_reference}.pdf`);
export const printReceipt = async (r: Receipt, c: CompanyInfo) => print(await receiptBlob(r, c));

async function qrFor(tracking: string) {
  const QR = await import("qrcode");
  return QR.toDataURL(trackingUrl(tracking), { margin: 1, width: 300, color: { dark: "#0B1F5C" } });
}
export async function labelBlob(r: Receipt, c: CompanyInfo) {
  const [{ pdf }, { LabelDocument }] = await Promise.all([import("@react-pdf/renderer"), import("./LabelDocument")]);
  return pdf(LabelDocument({ r, company: c, logoSrc: await resolveLogo(c), qrSrc: await qrFor(r.tracking_number) })).toBlob();
}
export async function deliveryNoteBlob(r: Receipt, c: CompanyInfo, deliveredAt: string | null) {
  const [{ pdf }, { DeliveryNoteDocument }] = await Promise.all([import("@react-pdf/renderer"), import("./LabelDocument")]);
  return pdf(DeliveryNoteDocument({ r, company: c, logoSrc: await resolveLogo(c), deliveredAt })).toBlob();
}
export const downloadLabel = async (r: Receipt, c: CompanyInfo) => save(await labelBlob(r, c), `Label-${r.tracking_number}.pdf`);
export const printLabel = async (r: Receipt, c: CompanyInfo) => print(await labelBlob(r, c));
export const downloadDeliveryNote = async (r: Receipt, c: CompanyInfo, d: string | null) => save(await deliveryNoteBlob(r, c, d), `Delivery-Note-${r.tracking_number}.pdf`);
