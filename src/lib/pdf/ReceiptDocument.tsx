import { Document, Image, Page, Text, View } from "@react-pdf/renderer";
import type { CompanyInfo, Receipt } from "../types";
import { BOOKING_STATUS_LABEL, PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL, formatDateTime, formatKES, formatKg } from "../format";
import { Box, Header, Row, s, NAVY } from "./shared";

const PAY_COLOR: Record<string, string> = { paid: "#15803D", pending: "#B45309", failed: "#B91C1C", refunded: "#475569", cancelled: "#B91C1C" };

export function ReceiptDocument({ r, company, logoSrc, qrSrc, trackUrl }: {
  r: Receipt; company: CompanyInfo; logoSrc: string; qrSrc: string; trackUrl: string;
}) {
  const cancelled = r.status === "cancelled" || r.status === "rejected";
  const payBadge = cancelled ? BOOKING_STATUS_LABEL[r.status].toUpperCase() : PAYMENT_STATUS_LABEL[r.payment_status].toUpperCase();
  return (
    <Document title={`Booking receipt ${r.booking_reference}`} author={company.name}>
      <Page size="A4" style={s.page}>
        <Header company={company} logoSrc={logoSrc} />
        <View style={s.titleRow}>
          <Text style={s.title}>Parcel Booking Receipt</Text>
          <Text style={[s.badge, { backgroundColor: cancelled ? "#B91C1C" : PAY_COLOR[r.payment_status] }]}>{payBadge}</Text>
        </View>

        <View style={[s.grid, { alignItems: "stretch" }]}>
          <Box title="Booking">
            <Row label="Receipt no." value={r.receipt_number} />
            <Row label="Booking reference" value={r.booking_reference} />
            <Row label="Tracking number" value={r.tracking_number} />
            <Row label="Booked on" value={formatDateTime(r.created_at)} />
            <Row label="Booking status" value={BOOKING_STATUS_LABEL[r.status]} />
            <Row label="Payment status" value={PAYMENT_STATUS_LABEL[r.payment_status]} />
          </Box>
          <View style={[s.box, { flexGrow: 0, flexShrink: 0, flexBasis: 128, width: 128, alignItems: "center" }]}>
            <Image src={qrSrc} style={{ width: 96, height: 96 }} />
            <Text style={{ fontSize: 7.5, textAlign: "center", marginTop: 4, color: NAVY }}>Scan to track</Text>
            <Text style={{ fontSize: 8, textAlign: "center", fontFamily: "Helvetica-Bold" }}>{r.tracking_number}</Text>
          </View>
        </View>

        <View style={s.grid}>
          <Box title="Sender">
            <Row label="Name" value={r.sender.name} />
            <Row label="Phone" value={r.sender.phone} />
            <Row label="Pickup location" value={r.sender.pickup_location} />
            <Row label="Origin branch" value={r.sender.branch} />
          </Box>
          <Box title="Receiver">
            <Row label="Name" value={r.receiver.name} />
            <Row label="Phone" value={r.receiver.phone} />
            <Row label="Destination" value={r.receiver.destination} />
            <Row label="Destination branch" value={r.receiver.branch} />
          </Box>
        </View>

        <View style={s.grid}>
          <Box title="Parcel">
            <Row label="Description" value={r.parcel.description} />
            <Row label="Weight" value={formatKg(r.parcel.weight_kg)} />
            <Row label="Declared value" value={formatKES(r.parcel.declared_value)} />
            <Row label="Packages" value={r.parcel.number_of_packages} />
          </Box>
          <Box title="Payment">
            <Row label="Delivery charge" value={r.requires_custom_quote ? "Awaiting quotation" : formatKES(r.delivery_charge)} />
            <Row label="Payment method" value={PAYMENT_METHOD_LABEL[r.payment_method]} />
            <Row label="Transaction ref." value={r.payment_reference} />
            <Row label="Payment status" value={PAYMENT_STATUS_LABEL[r.payment_status]} />
          </Box>
        </View>

        <View style={s.totalBar}>
          <Text style={s.totalLabel}>{r.payment_status === "paid" ? "TOTAL PAID" : "TOTAL AMOUNT PAYABLE"}</Text>
          <Text style={s.totalValue}>{r.requires_custom_quote ? "To be confirmed" : formatKES(r.delivery_charge)}</Text>
        </View>

        <Text style={s.note}>
          {cancelled
            ? `This booking has been ${BOOKING_STATUS_LABEL[r.status].toLowerCase()}. It is no longer valid for delivery.`
            : r.requires_custom_quote
              ? "Your parcel needs a custom delivery quotation. Mzedu Swift will contact you with the price before processing. No charge applies until you agree to it."
              : r.payment_status === "paid"
                ? "Payment received. Keep this receipt and present the booking reference when dropping off or collecting the parcel."
                : "PAYMENT PENDING. Please complete payment by M-Pesa or at the branch. Present this booking reference when dropping off the parcel."}
          {`\nTrack your parcel any time: ${trackUrl}`}
        </Text>

        <View style={s.footer} fixed>
          <Text>{company.name} · {company.phone} · {company.email}</Text>
          <Text>{r.receipt_number}{r.regenerated_at ? ` · reissued ${formatDateTime(r.regenerated_at)}` : ""}</Text>
        </View>
      </Page>
    </Document>
  );
}
