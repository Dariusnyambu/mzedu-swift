import { Document, Page, Text, View } from "@react-pdf/renderer";
import type { CompanyInfo, Quote } from "../types";
import { formatDate, formatDateTime, formatKES, formatKg } from "../format";
import { Box, Header, Row, s, ORANGE, MUTED } from "./shared";

export function QuotationDocument({ quote, company, logoSrc, description }: {
  quote: Quote; company: CompanyInfo; logoSrc: string; description?: string;
}) {
  const quotable = !!quote.quotable;
  return (
    <Document title={`Quotation ${quote.reference ?? ""}`} author={company.name}>
      <Page size="A4" style={s.page}>
        <Header company={company} logoSrc={logoSrc} />
        <View style={s.titleRow}>
          <Text style={s.title}>Delivery Quotation</Text>
          <Text style={[s.badge, { backgroundColor: quotable ? ORANGE : MUTED }]}>
            {quotable ? "ESTIMATE" : "CUSTOM QUOTE REQUIRED"}
          </Text>
        </View>
        <View style={s.grid}>
          <Box title="Quotation">
            <Row label="Reference" value={quote.reference} />
            <Row label="Date generated" value={formatDateTime(quote.created_at)} />
            <Row label="Valid until" value={formatDate(quote.valid_until)} />
          </Box>
          <Box title="Route">
            <Row label="Pickup" value={quote.origin?.name} />
            <Row label="Destination" value={quote.destination?.name} />
            <Row label="Route" value={quote.route?.name} />
          </Box>
        </View>
        <View style={s.grid}>
          <Box title="Parcel">
            <Row label="Weight" value={formatKg(quote.weight_kg)} />
            <Row label="Declared value" value={formatKES(quote.declared_value)} />
            <Row label="Description" value={description} />
          </Box>
          <Box title="Pricing">
            <Row label="Pricing tier" value={quote.tier?.name ?? "Not applicable"} />
            {quote.tier ? (
              <Row label="Tier conditions" value={`Under ${formatKg(quote.tier.max_weight_kg)} and under ${formatKES(quote.tier.max_declared_value)}`} />
            ) : null}
            {(quote.charges ?? []).map((c) => <Row key={c.code} label={c.name} value={formatKES(c.amount)} />)}
          </Box>
        </View>
        <View style={s.totalBar}>
          <Text style={s.totalLabel}>ESTIMATED DELIVERY COST</Text>
          <Text style={s.totalValue}>{quotable ? formatKES(quote.total) : "Contact us"}</Text>
        </View>
        <Text style={s.note}>
          {quotable
            ? "This quotation is an estimate and is not a booking. Your parcel is booked only once you submit a booking and receive a booking reference and tracking number. Prices follow the pricing in effect at the time of booking."
            : "Your parcel requires a custom delivery quotation. Please contact Mzedu Swift with this reference so we can give you a price."}
        </Text>
        <View style={s.footer} fixed>
          <Text>{company.name} · {company.phone} · {company.email}</Text>
          <Text>{quote.reference}</Text>
        </View>
      </Page>
    </Document>
  );
}
