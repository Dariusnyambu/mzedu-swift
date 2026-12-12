import type { BookingStatus, ParcelStatus, PaymentMethod, PaymentStatus } from "./types";

const kes = new Intl.NumberFormat("en-KE", { maximumFractionDigits: 2 });
export const formatKES = (n: number | null | undefined) => (n == null ? "—" : `KSh ${kes.format(Number(n))}`);
export const formatKg = (n: number | null | undefined) => (n == null ? "—" : `${kes.format(Number(n))} KG`);

const tz = "Africa/Nairobi";
export const formatDateTime = (iso?: string | null) =>
  iso ? new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: tz }).format(new Date(iso)) : "—";
export const formatDate = (iso?: string | null) =>
  iso ? new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: tz }).format(new Date(iso)) : "—";

export const PARCEL_STATUS_LABEL: Record<ParcelStatus, string> = {
  booking_received: "Booking Received", booking_confirmed: "Booking Confirmed",
  received_at_origin: "Received at Origin Branch", dispatched: "Dispatched", in_transit: "In Transit",
  arrived_at_destination: "Arrived at Destination Branch", out_for_delivery: "Out for Delivery",
  delivered: "Delivered", delivery_attempted: "Delivery Attempted", delayed: "Delayed", on_hold: "On Hold",
  cancelled: "Cancelled", returned_to_sender: "Returned to Sender",
};
/** Main forward path shown as the progress bar on the tracking page. */
export const PARCEL_PROGRESS: ParcelStatus[] = [
  "booking_received", "booking_confirmed", "received_at_origin", "dispatched",
  "in_transit", "arrived_at_destination", "out_for_delivery", "delivered",
];
export const PARCEL_STATUS_TONE: Record<ParcelStatus, "neutral" | "progress" | "success" | "warning" | "danger"> = {
  booking_received: "neutral", booking_confirmed: "progress", received_at_origin: "progress", dispatched: "progress",
  in_transit: "progress", arrived_at_destination: "progress", out_for_delivery: "progress", delivered: "success",
  delivery_attempted: "warning", delayed: "warning", on_hold: "warning", cancelled: "danger", returned_to_sender: "danger",
};
export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  pending: "Payment Pending", paid: "Paid", failed: "Payment Failed", refunded: "Refunded", cancelled: "Cancelled",
};
export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = { mpesa: "M-Pesa", cash: "Cash at branch", card: "Card" };
export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  pending_review: "Pending Review", confirmed: "Confirmed", rejected: "Rejected", cancelled: "Cancelled", completed: "Completed",
};

export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
export const waHref = (number: string, text?: string) =>
  `https://wa.me/${number.replace(/\D/g, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
