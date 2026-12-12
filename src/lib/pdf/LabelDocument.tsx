import { Document, Image, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { CompanyInfo, Receipt } from "../types";
import { formatDateTime, formatKES, formatKg } from "../format";
import { NAVY, ORANGE, MUTED, LINE, Header, Row, Box, s } from "./shared";

const l = StyleSheet.create({
  page: { padding: 14, fontSize: 9, fontFamily: "Helvetica" },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottom: `2 solid ${ORANGE}`, paddingBottom: 6 },
  brand: { fontSize: 13, fontFamily: "Helvetica-Bold", color: NAVY },
  trk: { fontSize: 20, fontFamily: "Helvetica-Bold", color: NAVY, letterSpacing: 1, marginTop: 6, textAlign: "center" },
  section: { borderBottom: `1 solid ${LINE}`, paddingVertical: 6 },
  cap: { fontSize: 7, color: ORANGE, fontFamily: "Helvetica-Bold", letterSpacing: 1 },
  big: { fontSize: 13, fontFamily: "Helvetica-Bold", marginTop: 2 },
  muted: { color: MUTED },
});

/** A6 shipping label (fits standard label printers and A4 when printed 4-up). */
export function LabelDocument({ r, company, logoSrc, qrSrc }: { r: Receipt; company: CompanyInfo; logoSrc: string; qrSrc: string }) {
  return (
    <Document title={`Label ${r.tracking_number}`}>
      <Page size="A6" style={l.page}>
        <View style={l.top}>
          <View style={{ flexDirection: "row", alignItems: "center" }}><Image src={logoSrc} style={{ width: 20, height: 20, marginRight: 4 }} /><Text style={l.brand}>MZEDU <Text style={{ color: ORANGE }}>SWIFT</Text></Text></View>
          <Text style={l.muted}>{company.phone}</Text>
        </View>
        <Text style={l.trk}>{r.tracking_number}</Text>
        <View style={{ flexDirection: "row", marginTop: 6 }}>
          <View style={{ flex: 1 }}>
            <View style={l.section}><Text style={l.cap}>TO</Text><Text style={l.big}>{r.receiver.name}</Text><Text>{r.receiver.phone}</Text>
              <Text style={{ fontFamily: "Helvetica-Bold", marginTop: 2 }}>{r.receiver.destination} · {r.receiver.branch}</Text></View>
            <View style={l.section}><Text style={l.cap}>FROM</Text><Text style={{ fontFamily: "Helvetica-Bold" }}>{r.sender.name}</Text><Text>{r.sender.phone}</Text><Text style={l.muted}>{r.sender.branch}</Text></View>
          </View>
          <View style={{ width: 92, alignItems: "center", paddingLeft: 6 }}><Image src={qrSrc} style={{ width: 86, height: 86 }} /><Text style={{ fontSize: 6.5, color: MUTED }}>Scan to track</Text></View>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
          <Text>Weight: <Text style={{ fontFamily: "Helvetica-Bold" }}>{formatKg(r.parcel.weight_kg)}</Text></Text>
          <Text>Packages: <Text style={{ fontFamily: "Helvetica-Bold" }}>{r.parcel.number_of_packages}</Text></Text>
        </View>
        <Text style={{ marginTop: 4 }} >Contents: {r.parcel.description}</Text>
        <Text style={{ marginTop: 4, color: MUTED, fontSize: 7.5 }}>Booking {r.booking_reference} · {formatDateTime(r.created_at)}</Text>
        <Text style={{ marginTop: 6, textAlign: "center", fontFamily: "Helvetica-Bold", color: r.payment_status === "paid" ? "#15803D" : "#B45309" }}>
          {r.payment_status === "paid" ? "PAID" : r.requires_custom_quote ? "CHARGE TO BE CONFIRMED" : `PAYMENT PENDING · ${formatKES(r.delivery_charge)}`}
        </Text>
      </Page>
    </Document>
  );
}

/** Proof-of-delivery note: printed at the destination branch and signed on collection. */
export function DeliveryNoteDocument({ r, company, logoSrc, deliveredAt }: { r: Receipt; company: CompanyInfo; logoSrc: string; deliveredAt: string | null }) {
  const line = { borderBottom: `1 solid #94A3B8`, height: 22, marginTop: 4 };
  return (
    <Document title={`Delivery note ${r.tracking_number}`}>
      <Page size="A4" style={s.page}>
        <Header company={company} logoSrc={logoSrc} />
        <View style={s.titleRow}><Text style={s.title}>Delivery Note / Proof of Delivery</Text><Text style={[s.badge, { backgroundColor: NAVY }]}>{r.tracking_number}</Text></View>
        <View style={s.grid}>
          <Box title="Shipment"><Row label="Booking reference" value={r.booking_reference} /><Row label="Booked on" value={formatDateTime(r.created_at)} />
            <Row label="From" value={r.sender.branch} /><Row label="To" value={`${r.receiver.destination} · ${r.receiver.branch}`} />
            <Row label="Delivered on" value={deliveredAt ? formatDateTime(deliveredAt) : "________________"} /></Box>
          <Box title="Parcel"><Row label="Contents" value={r.parcel.description} /><Row label="Weight" value={formatKg(r.parcel.weight_kg)} />
            <Row label="Packages" value={r.parcel.number_of_packages} /><Row label="Declared value" value={formatKES(r.parcel.declared_value)} /></Box>
        </View>
        <View style={s.grid}>
          <Box title="Sender"><Row label="Name" value={r.sender.name} /><Row label="Phone" value={r.sender.phone} /></Box>
          <Box title="Receiver"><Row label="Name" value={r.receiver.name} /><Row label="Phone" value={r.receiver.phone} /></Box>
        </View>
        <View style={[s.box, { marginTop: 4 }]}>
          <Text style={s.boxTitle}>Received in good order by</Text>
          <View style={{ flexDirection: "row", gap: 16 }}>
            {["Full name", "ID number", "Signature", "Date"].map((f) => <View key={f} style={{ flex: 1 }}><View style={line} /><Text style={{ fontSize: 7.5, color: MUTED, marginTop: 2 }}>{f}</Text></View>)}
          </View>
          <View style={{ flexDirection: "row", gap: 16, marginTop: 14 }}>
            {["Released by (staff)", "Staff signature"].map((f) => <View key={f} style={{ flex: 1 }}><View style={line} /><Text style={{ fontSize: 7.5, color: MUTED, marginTop: 2 }}>{f}</Text></View>)}
          </View>
        </View>
        <View style={s.footer} fixed><Text>{company.name} · {company.phone} · {company.email}</Text><Text>{r.tracking_number}</Text></View>
      </Page>
    </Document>
  );
}
