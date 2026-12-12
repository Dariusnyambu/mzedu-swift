import { fetchSeo, seoHead } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/site/LegalPage";

export const Route = createFileRoute("/privacy")({
  loader: () => fetchSeo(),
  head: ({ loaderData }) => seoHead("/privacy", { title: "Privacy Policy — Mzedu Swift", description: undefined }, loaderData),
  component: () => (
    <LegalPage title="Privacy Policy" sections={[
      ["Who we are", "Mzedu Swift provides parcel booking, delivery and tracking services in Kenya. This policy explains how we handle personal data in line with the Kenya Data Protection Act, 2019."],
      ["What we collect", "When you book: sender and receiver names, phone numbers, optional email addresses, pickup location, destination and parcel details (description, weight, declared value). When you contact us: your name, contact details and message. When you pay by M-Pesa: the payer phone number and transaction reference. We also record anonymous website usage (pages viewed, device type, general country) using random identifiers that do not identify you."],
      ["Why we use it", "To process and deliver your parcel, calculate charges, record payments, send booking and delivery updates, respond to enquiries, prevent fraud, and improve our services."],
      ["Who can see it", "Only authorised Mzedu Swift staff whose role requires it — for example, staff at the pickup and delivery branches for your parcel. Public tracking shows parcel progress only, never names or phone numbers. We share data with service providers only as needed to operate (such as payment, SMS and email providers) and where required by law."],
      ["How long we keep it", "We keep booking and payment records for as long as needed for delivery, customer support, accounting and legal obligations, then delete or anonymise them."],
      ["Your rights", "You may request access to, correction of, or deletion of your personal data, or object to its processing, subject to legal requirements. Contact us using the details below."],
      ["Security", "Access to records is restricted by role and branch, all activity on bookings and payments is logged, and payment secrets are never stored in the website."],
      ["Changes", "We may update this policy. The current version is always published on this page."],
    ]} />
  ),
});
