// Local stand-in for Supabase's URL layout: PostgREST under /rest/v1 plus a minimal
// GoTrue (/auth/v1) so the real login form works. Test-only.
import http from "node:http";
import crypto from "node:crypto";
const SECRET = "super-secret-jwt-token-with-at-least-32-characters-long";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const sign = (claims) => { const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}`; return `${body}.${crypto.createHmac("sha256", SECRET).update(body).digest("base64url")}`; };
const USERS = {
  "super@test": ["Test-pass-123", "00000000-0000-0000-0000-00000000000a"],
  "msa.staff@test": ["Test-pass-123", "00000000-0000-0000-0000-00000000000b"],
  "tvt.staff@test": ["Test-pass-123", "00000000-0000-0000-0000-00000000000c"],
  "finance@test": ["Test-pass-123", "00000000-0000-0000-0000-00000000000d"],
  "admin@test": ["Test-pass-123", "00000000-0000-0000-0000-00000000000e"],
  "nobody@test": ["Test-pass-123", "00000000-0000-0000-0000-00000000000f"],
};
const byId = Object.fromEntries(Object.entries(USERS).map(([email, [, id]]) => [id, email]));
const session = (id) => {
  const now = Math.floor(Date.now() / 1000), email = byId[id];
  const user = { id, aud: "authenticated", role: "authenticated", email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  return { access_token: sign({ role: "authenticated", sub: id, email, aud: "authenticated", iss: "supabase", iat: now, exp: now + 3600 }),
    token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: `rt:${id}`, user };
};
const readBody = (req) => new Promise((r) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => r(d)); });
http.createServer(async (req, res) => {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  const send = (code, obj) => { res.writeHead(code, { ...cors, "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/auth/v1/token") {
    const b = JSON.parse((await readBody(req)) || "{}");
    if (url.searchParams.get("grant_type") === "password") {
      const u = USERS[String(b.email).toLowerCase()];
      return u && u[0] === b.password ? send(200, session(u[1])) : send(400, { error: "invalid_grant", error_description: "Invalid login credentials" });
    }
    if (url.searchParams.get("grant_type") === "refresh_token") { const id = String(b.refresh_token).slice(3); return byId[id] ? send(200, session(id)) : send(400, { error: "invalid_grant" }); }
  }
  if (url.pathname === "/auth/v1/user") {
    const t = (req.headers.authorization ?? "").slice(7); try { const c = JSON.parse(Buffer.from(t.split(".")[1], "base64url")); return send(200, session(c.sub).user); } catch { return send(401, {}); }
  }
  if (url.pathname === "/auth/v1/logout") { res.writeHead(204, cors); return res.end(); }
  if (url.pathname === "/auth/v1/recover") return send(200, {});
  if (!url.pathname.startsWith("/rest/v1")) return send(404, { message: "not available in local test" });
  const up = http.request({ host: "127.0.0.1", port: 3000, path: req.url.slice("/rest/v1".length) || "/", method: req.method, headers: { ...req.headers, host: "127.0.0.1:3000" } }, (u) => {
    res.writeHead(u.statusCode, { ...u.headers, ...cors }); u.pipe(res);
  });
  up.on("error", (e) => { res.writeHead(502); res.end(String(e)); });
  req.pipe(up);
}).listen(54321, () => console.log("proxy up"));
