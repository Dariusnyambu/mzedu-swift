// Shared Safaricom Daraja helpers. All secrets come from Edge Function env
// vars (supabase secrets set ...) — never from the database or the browser.
const BASE = Deno.env.get("DARAJA_ENV") === "production"
  ? "https://api.safaricom.co.ke"
  : "https://sandbox.safaricom.co.ke";

export function darajaConfigured(): boolean {
  return ["DARAJA_CONSUMER_KEY", "DARAJA_CONSUMER_SECRET", "DARAJA_SHORTCODE", "DARAJA_PASSKEY",
          "DARAJA_CALLBACK_SECRET", "PUBLIC_FUNCTIONS_URL"].every((k) => !!Deno.env.get(k));
}

export async function accessToken(): Promise<string> {
  const auth = btoa(`${Deno.env.get("DARAJA_CONSUMER_KEY")}:${Deno.env.get("DARAJA_CONSUMER_SECRET")}`);
  const r = await fetch(`${BASE}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  if (!r.ok) throw new Error(`Daraja auth failed (${r.status})`);
  return (await r.json()).access_token;
}

export function stkPassword(): { password: string; timestamp: string } {
  const d = new Date(Date.now() + 3 * 3600_000); // EAT
  const timestamp = d.toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const password = btoa(`${Deno.env.get("DARAJA_SHORTCODE")}${Deno.env.get("DARAJA_PASSKEY")}${timestamp}`);
  return { password, timestamp };
}

/** Server-side confirmation: asks Safaricom for the real result instead of trusting the callback body. */
export async function stkQuery(checkoutRequestId: string) {
  const token = await accessToken();
  const { password, timestamp } = stkPassword();
  const r = await fetch(`${BASE}/mpesa/stkpushquery/v1/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      BusinessShortCode: Deno.env.get("DARAJA_SHORTCODE"),
      Password: password, Timestamp: timestamp, CheckoutRequestID: checkoutRequestId,
    }),
  });
  return { ok: r.ok, body: await r.json() };
}

export { BASE as DARAJA_BASE };
