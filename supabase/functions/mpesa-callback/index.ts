// Daraja STK callback. Daraja callbacks are unsigned, so we (1) require a
// secret in the callback URL and (2) re-confirm the outcome with Safaricom's
// STK Query API before recording anything. process_payment_callback() is
// idempotent, so repeated deliveries are ignored.
import { admin } from "../_shared/admin-client.ts";
import { stkQuery } from "../_shared/daraja.ts";

const ack = () => new Response(JSON.stringify({ ResultCode: 0, ResultDesc: "Accepted" }),
  { headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method !== "POST" || url.searchParams.get("s") !== Deno.env.get("DARAJA_CALLBACK_SECRET")) {
    return new Response("Forbidden", { status: 403 });
  }
  const payload = await req.json().catch(() => null);
  const cb = payload?.Body?.stkCallback;
  if (!cb?.CheckoutRequestID) return ack();

  const items: Array<{ Name: string; Value?: unknown }> = cb.CallbackMetadata?.Item ?? [];
  const meta = Object.fromEntries(items.map((i) => [i.Name, i.Value]));

  // Independent verification with Safaricom.
  const q = await stkQuery(cb.CheckoutRequestID).catch(() => null);
  const verifiedSuccess = q?.ok && String(q.body?.ResultCode) === "0";
  const claimedSuccess = Number(cb.ResultCode) === 0;
  const success = claimedSuccess && verifiedSuccess;

  await admin.rpc("process_payment_callback", {
    p_provider: "daraja",
    p_checkout_id: cb.CheckoutRequestID,
    p_success: success,
    p_transaction_id: (meta.MpesaReceiptNumber as string) ?? null,
    p_amount: meta.Amount != null ? Number(meta.Amount) : null,
    p_payload: payload,
    p_failure_reason: success ? null
      : claimedSuccess ? "Callback claimed success but STK query did not confirm it"
      : String(cb.ResultDesc ?? "Payment not completed"),
  });
  return ack();
});
