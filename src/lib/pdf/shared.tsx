import { StyleSheet, Text, View, Image } from "@react-pdf/renderer";
import type { CompanyInfo } from "../types";

export const NAVY = "#0B1F5C";
export const ORANGE = "#F26A1B";
export const MUTED = "#5B6478";
export const LINE = "#E3E7EF";

export const s = StyleSheet.create({
  page: { padding: 36, fontSize: 9.5, fontFamily: "Helvetica", color: "#141B33" },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", paddingBottom: 14, borderBottom: `2 solid ${ORANGE}` },
  brandRow: { flexDirection: "row", alignItems: "center" },
  logo: { width: 38, height: 38, marginRight: 8 },
  brand: { fontSize: 17, fontFamily: "Helvetica-Bold", color: NAVY },
  brandAccent: { color: ORANGE },
  tagline: { fontSize: 7, letterSpacing: 2, color: MUTED, marginTop: 2 },
  companyLines: { textAlign: "right", color: MUTED, fontSize: 8.5, lineHeight: 1.45 },
  titleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 18, marginBottom: 12 },
  title: { fontSize: 15, fontFamily: "Helvetica-Bold", color: NAVY },
  badge: { paddingVertical: 4, paddingHorizontal: 9, borderRadius: 3, fontSize: 8.5, fontFamily: "Helvetica-Bold", color: "#fff" },
  grid: { flexDirection: "row", gap: 12, marginBottom: 12 },
  box: { flex: 1, border: `1 solid ${LINE}`, borderRadius: 4, padding: 10 },
  boxTitle: { fontSize: 8, fontFamily: "Helvetica-Bold", color: ORANGE, letterSpacing: 1.2, marginBottom: 6, textTransform: "uppercase" },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2.5 },
  label: { color: MUTED },
  value: { fontFamily: "Helvetica-Bold", maxWidth: "62%", textAlign: "right" },
  totalBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: NAVY, color: "#fff", padding: 12, borderRadius: 4, marginTop: 4 },
  totalLabel: { fontSize: 10, fontFamily: "Helvetica-Bold" },
  totalValue: { fontSize: 16, fontFamily: "Helvetica-Bold" },
  note: { marginTop: 12, padding: 10, backgroundColor: "#FFF4EC", borderRadius: 4, color: "#7A3A0F", lineHeight: 1.35 },
  footer: { position: "absolute", bottom: 26, left: 36, right: 36, borderTop: `1 solid ${LINE}`, paddingTop: 8, flexDirection: "row", justifyContent: "space-between", color: MUTED, fontSize: 7.5 },
});

export function Header({ company, logoSrc }: { company: CompanyInfo; logoSrc: string }) {
  return (
    <View style={s.header}>
      <View style={s.brandRow}>
        <Image src={logoSrc} style={s.logo} />
        <View>
          <Text style={s.brand}>MZEDU <Text style={s.brandAccent}>SWIFT</Text></Text>
          <Text style={s.tagline}>{(company.tagline || "SPEED YOU TRUST").toUpperCase()}</Text>
        </View>
      </View>
      <View style={s.companyLines}>
        <Text>{company.name}</Text>
        <Text>{company.phone}</Text>
        <Text>{company.email}</Text>
        {company.website ? <Text>{company.website}</Text> : null}
        {company.address ? <Text>{company.address}</Text> : null}
      </View>
    </View>
  );
}

export function Row({ label, value }: { label: string; value?: string | number | null }) {
  return (
    <View style={s.row}>
      <Text style={s.label}>{label}</Text>
      <Text style={s.value}>{value == null || value === "" ? "—" : String(value)}</Text>
    </View>
  );
}

export function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={s.box}><Text style={s.boxTitle}>{title}</Text>{children}</View>;
}
