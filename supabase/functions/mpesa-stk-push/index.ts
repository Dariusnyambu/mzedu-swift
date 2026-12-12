// POST { booking_reference, receipt_token, phone }
// Starts an M-Pesa STK push for a booking's PENDING payment. The amount is
// read from the database — the browser never supplies it. Nothing is marked
// paid here; only the verified callback can do that.
import { admin, cors, json } from "../_shared/admin-client.ts";
import { accessToken, darajaConfigured, DARAJA_BASE, stkPassword } from "../_shared/daraja.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ ok: false, message: "Method not allowed" }, 405);
  if (!darajaConfigured()) {
    return json({ ok: false, error: "not_configured",
      message: "M-Pesa online payment is not yet available. Please pay at the branch." }, 503);
  }
  const { booking_reference, receipt_token, phone } = await req.json().catch(() => ({}));

  // Proves the caller owns the booking (same check as the receipt page).
  const { data: rc } = await admin.rpc("get_receipt_by_token", { p_reference: booking_reference, p_token: receipt_token });
  if (!rc?.ok) return json({ ok: false, message: "Booking not found." }, 404);
  const receipt = rc.receipt;
  if (receipt.payment_status !== "pending" || receipt.payment_method !== "mpesa" || !receipt.delivery_charge) {
    return json({ ok: false, message: "This booking has no pending M-Pesa payment." }, 409);
  }
  const { data: msisdn } = await admin.rpc("normalize_ke_phone", { p: phone ?? receipt.sender.phone });
  if (!msisdn) return json({ ok: false, message: "Enter a valid Safaricom number." }, 422);

  const { data: booking } = await admin.from("bookings").select("id").eq("booking_reference", receipt.booking_reference).single();
  const { password, timestamp } = stkPassword();
  const token = await accessToken();
  const callback = `${Deno.env.get("PUBLIC_FUNCTIONS_URL")}/mpesa-callback?s=${Deno.env.get("DARAJA_CALLBACK_SECRET")}`;
  const r = await fetch(`${DARAJA_BASE}/mpesa/stkpush/v1/processrequest`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      BusinessShortCode: Deno.env.get("DARAJA_SHORTCODE"), Password: password, Timestamp: timestamp,
      TransactionType: Deno.env.get("DARAJA_TRANSACTION_TYPE") ?? "CustomerPayBillOnline",
      Amount: Math.ceil(Number(receipt.delivery_charge)),
      PartyA: msisdn.slice(1), PartyB: Deno.env.get("DARAJA_PARTY_B") ?? Deno.env.get("DARAJA_SHORTCODE"),
      PhoneNumber: msisdn.slice(1), CallBackURL: callback,
      AccountReference: receipt.booking_reference.slice(0, 12), TransactionDesc: "Mzedu Swift delivery",
    }),
  });
  const body = await r.json();
  if (!r.ok || body.ResponseCode !== "0") {
    return json({ ok: false, message: body.errorMessage ?? body.CustomerMessage ?? "Could not start M-Pesa payment." }, 502);
  }
  await admin.rpc("attach_payment_checkout", {
    p_booking: booking!.id, p_provider: "daraja", p_checkout_id: body.CheckoutRequestID, p_phone: msisdn,
  });
  return json({ ok: true, checkout_request_id: body.CheckoutRequestID,
    message: "Check your phone and enter your M-Pesa PIN to complete payment." });
});
