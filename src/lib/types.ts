export type ParcelStatus =
  | "booking_received" | "booking_confirmed" | "received_at_origin" | "dispatched"
  | "in_transit" | "arrived_at_destination" | "out_for_delivery" | "delivered"
  | "delivery_attempted" | "delayed" | "on_hold" | "cancelled" | "returned_to_sender";
export type PaymentStatus = "pending" | "paid" | "failed" | "refunded" | "cancelled";
export type PaymentMethod = "mpesa" | "cash" | "card";
export type BookingStatus = "pending_review" | "confirmed" | "rejected" | "cancelled" | "completed";

export interface Destination { id: string; name: string; slug: string; region: string | null; description: string | null; is_popular: boolean; sort_order: number; }
export interface Branch {
  id: string; name: string; code: string; destination_id: string; address: string | null; phone: string | null;
  email: string | null; operating_hours: string | null; map_url: string | null; latitude: number | null;
  longitude: number | null; is_head_office: boolean;
}
export interface RouteRow {
  id: string; name: string; code: string; origin_destination_id: string; arrival_destination_id: string;
  estimated_delivery_text: string | null; schedule_text: string | null; status: "active" | "temporarily_unavailable" | "inactive";
  description: string | null; sort_order: number;
  route_stops: { destination_id: string; stop_order: number }[];
}
export interface PricingRule { id: string; name: string; description: string | null; max_weight_kg: number; max_declared_value: number; price: number; destination_id: string | null; route_id: string | null; }
export interface HeroSlide {
  id: string; headline: string; description: string | null; image_path: string | null; image_url: string | null; image_alt: string;
  primary_cta_label: string | null; primary_cta_href: string | null; secondary_cta_label: string | null; secondary_cta_href: string | null;
  duration_ms: number; sort_order: number;
}
export interface ServicePage { id: string; slug: string; title: string; summary: string; body: string | null; icon: string; image_path: string | null; features: string[]; }
export interface Faq { id: string; question: string; answer: string; category: string; }
export interface Testimonial { id: string; customer_name: string; location: string | null; quote: string; rating: number | null; }

export interface CompanyInfo {
  name: string; tagline: string; phone: string; phone_e164: string; whatsapp: string; email: string;
  address: string; website: string | null; logo_path: string | null;
}

export interface Quote {
  ok: boolean; error?: string; message?: string; quotable?: boolean; reason?: string; currency?: "KES";
  origin?: { id: string; name: string }; destination?: { id: string; name: string };
  route?: { id: string; name: string; estimated_delivery_text: string | null };
  tier?: { id: string; name: string; max_weight_kg: number; max_declared_value: number };
  weight_kg?: number; declared_value?: number; base_price?: number; total?: number | null;
  charges?: { code: string; name: string; amount: number }[];
  reference?: string; valid_until?: string; created_at?: string;
}

export interface TrackingEvent { status: ParcelStatus; occurred_at: string; location: string | null; description: string | null; recorded_by: string | null; }
export interface TrackingResult {
  found: boolean; message?: string; tracking_number?: string; booked_at?: string; origin?: string; destination?: string;
  origin_branch?: string; destination_branch?: string; status?: ParcelStatus; estimated_delivery_at?: string | null;
  description?: string | null; number_of_packages?: number; events?: TrackingEvent[];
}

export interface Receipt {
  booking_reference: string; receipt_number: string; tracking_number: string; created_at: string;
  status: BookingStatus; payment_status: PaymentStatus; payment_method: PaymentMethod;
  requires_custom_quote: boolean; delivery_charge: number | null; payment_reference: string | null;
  pricing: Quote; regenerated_at: string | null;
  sender: { name: string; phone: string; email: string | null; pickup_location: string; branch: string };
  receiver: { name: string; phone: string; email: string | null; destination: string; branch: string };
  parcel: { description: string; weight_kg: number; declared_value: number; number_of_packages: number };
}

export interface BookingResult {
  ok: boolean; duplicate?: boolean; error?: string; message?: string; fields?: Record<string, string>;
  booking_reference?: string; tracking_number?: string; receipt_number?: string; receipt_token?: string;
  requires_custom_quote?: boolean; delivery_charge?: number | null;
}
