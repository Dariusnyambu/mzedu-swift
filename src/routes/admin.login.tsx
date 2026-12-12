import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Lock, Mail } from "lucide-react";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import { ErrorNote, Spinner } from "@/components/site/ui";
import { aInput } from "@/components/admin/primitives";
import logoMark from "@/assets/logo-mark.png";

export const Route = createFileRoute("/admin/login")({
  validateSearch: (s: Record<string, unknown>): { redirect?: string } => ({
    redirect: typeof s.redirect === "string" && s.redirect.startsWith("/admin") ? s.redirect : undefined,
  }),
  component: Login,
});

function Login() {
  const { redirect } = Route.useSearch();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(null); setNotice(null);
    if (!supabaseConfigured) { setErr("Supabase isn't configured."); return; }
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) { setErr(error.message === "Invalid login credentials" ? "Incorrect email or password." : error.message); return; }
    navigate({ to: redirect ?? "/admin", replace: true });
  }

  async function reset() {
    setErr(null); setNotice(null);
    if (!email.trim()) { setErr("Enter your email first, then choose \u201cForgot password\u201d."); return; }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}/admin/login` });
    // Same message either way, so the form can't be used to discover staff emails.
    if (error && error.status !== 400) setErr("Couldn't send the reset email. Try again later.");
    else setNotice("If that email belongs to a staff account, a password reset link is on its way.");
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      <div className="hidden lg:flex flex-col justify-between bg-gradient-hero text-white p-12">
        <div className="flex items-center gap-3"><img src={logoMark} alt="" className="h-10 w-10" /><span className="font-bold text-xl">MZEDU <span className="text-orange">SWIFT</span></span></div>
        <div>
          <h1 className="text-4xl font-extrabold leading-tight">Operations dashboard</h1>
          <p className="mt-3 text-white/75 max-w-md">Bookings, parcels, payments and your delivery network — in one place.</p>
        </div>
        <p className="text-xs text-white/50">Authorised staff only. Activity is logged.</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-5">
          <div className="lg:hidden flex items-center gap-2"><img src={logoMark} alt="" className="h-9 w-9" /><span className="font-bold">MZEDU <span className="text-orange">SWIFT</span></span></div>
          <div><h2 className="text-2xl font-bold">Staff sign in</h2><p className="text-sm text-muted-foreground mt-1">Use the account your administrator created for you.</p></div>
          <label className="block space-y-1.5"><span className="text-sm font-medium">Email</span>
            <div className="relative"><Mail className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input id="login-email" type="email" autoComplete="username" required className={aInput + " h-10 pl-9"} value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          </label>
          <label className="block space-y-1.5"><span className="text-sm font-medium">Password</span>
            <div className="relative"><Lock className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input id="login-password" type="password" autoComplete="current-password" required className={aInput + " h-10 pl-9"} value={password} onChange={(e) => setPassword(e.target.value)} /></div>
          </label>
          {err ? <ErrorNote>{err}</ErrorNote> : null}
          {notice ? <div className="rounded-xl bg-muted p-3 text-sm">{notice}</div> : null}
          <button disabled={busy} className="w-full h-10 rounded-lg bg-gradient-brand text-white font-semibold shadow-brand inline-flex items-center justify-center gap-2">{busy ? <Spinner /> : null} Sign in</button>
          <button type="button" onClick={reset} className="w-full text-sm text-muted-foreground hover:text-orange">Forgot password?</button>
        </form>
      </div>
    </div>
  );
}
