import { fetchSeo, seoHead } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/site/LegalPage";

export const Route = createFileRoute("/terms")({
  loader: () => fetchSeo(),
  head: ({ loaderData }) => seoHead("/terms", { title: "Terms & Conditions — Mzedu Swift", description: undefined }, loaderData),
  component: () => (
    <LegalPage title="Terms & Conditions" sections={[
      ["Bookings", "A booking is made when you submit the booking form and receive a booking reference and tracking number. A quotation from the cost calculator is an estimate only and is not a booking."],
      ["Charges", "Delivery charges are calculated by our system from the pickup location, destination, parcel weight and declared value under the rates in effect when you book. Parcels outside our published rates require a custom quotation, which we will confirm with you before processing. No charge applies to a custom-quote booking until you agree to the price."],
      ["Payment", "Payment may be made by M-Pesa or cash at the branch (and by card where available). A booking shows as paid only after payment has been confirmed and recorded."],
      ["Accurate information", "You must provide accurate sender, receiver and parcel information, including a truthful description and declared value. Incorrect information may delay delivery or affect any claim."],
      ["Packaging and prohibited items", "Parcels must be packed securely for transport. We do not carry items that are illegal, dangerous or hazardous, or that we otherwise decline to carry. We may refuse or hold a parcel we reasonably believe breaches these terms."],
      ["Delivery times", "Delivery times shown on our website are estimates, not guarantees. Delays can occur due to circumstances outside our control. Tracking updates reflect what our branches record."],
      ["Collection", "The receiver may be asked to show identification and/or the booking reference when collecting a parcel."],
      ["Cancellations", "Contact us as soon as possible to cancel a booking. Bookings that have already been dispatched may not be cancellable."],
      ["Claims", "Report loss or damage to us promptly with your booking reference. Each claim is assessed individually, taking into account the declared value and the circumstances."],
      ["Changes", "We may update these terms. The version published on this page applies to new bookings."],
    ]} />
  ),
});
