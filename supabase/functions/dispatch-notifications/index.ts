// Sends queued customer notifications. Run on a schedule (Supabase Cron →
// every minute) or invoke manually. Providers are optional: if one is not
// configured the notification is marked 'not_configured' — never 'sent'.
import { admin, json } from "../_shared/admin-client.ts";

type N = { id: string; channel: "sms" | "email" | "whatsapp"; recipient: string; title: string; body: string; attempts: number };

async function sendSms(n: N): Promise<string> {
  // Africa's Talking (common Kenyan SMS gateway). Swap for another provider if preferred.
  const r = await fetch("https://api.africastalking.com/version1/messaging", {
    method: "POST",
    headers: { apiKey: Deno.env.get("AT_API_KEY")!, Accept: "application/json",
               "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ username: Deno.env.get("AT_USERNAME")!, to: n.recipient, message: n.body,
      ...(Deno.env.get("AT_SENDER_ID") ? { from: Deno.env.get("AT_SENDER_ID")! } : {}) }),
  });
  const b = await r.json();
  const rec = b?.SMSMessageData?.Recipients?.[0];
  if (!r.ok || !rec || rec.status !== "Success") throw new Error(rec?.status ?? `HTTP ${r.status}`);
  return rec.messageId;
}

async function sendEmail(n: N): Promise<string> {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: Deno.env.get("EMAIL_FROM"), to: n.recipient, subject: n.title, text: n.body }),
  });
  const b = await r.json();
  if (!r.ok) throw new Error(b?.message ?? `HTTP ${r.status}`);
  return b.id;
}

const configured = {
  sms: () => !!(Deno.env.get("AT_API_KEY") && Deno.env.get("AT_USERNAME")),
  email: () => !!(Deno.env.get("RESEND_API_KEY") && Deno.env.get("EMAIL_FROM")),
  whatsapp: () => false, // add an authorised WhatsApp Business API provider here
};

Deno.serve(async (req) => {
  if (req.headers.get("Authorization") !== `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`) {
    return json({ ok: false }, 401);
  }
  const { data } = await admin.from("notifications")
    .select("id, channel, recipient, title, body, attempts")
    .eq("audience", "customer").eq("status", "queued").lt("attempts", 5)
    .order("created_at").limit(50);
  const results: Record<string, number> = { sent: 0, failed: 0, not_configured: 0 };
  for (const n of (data ?? []) as N[]) {
    if (!configured[n.channel]()) {
      await admin.from("notifications").update({ status: "not_configured" }).eq("id", n.id);
      results.not_configured++; continue;
    }
    try {
      const id = n.channel === "sms" ? await sendSms(n) : await sendEmail(n);
      await admin.from("notifications").update({ status: "sent", provider_message_id: id,
        sent_at: new Date().toISOString(), attempts: n.attempts + 1 }).eq("id", n.id);
      results.sent++;
    } catch (e) {
      await admin.from("notifications").update({ attempts: n.attempts + 1, last_error: String(e),
        status: n.attempts + 1 >= 5 ? "failed" : "queued" }).eq("id", n.id);
      results.failed++;
    }
  }
  return json({ ok: true, ...results });
});
