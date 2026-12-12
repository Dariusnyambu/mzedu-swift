import crypto from "node:crypto";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const secret = "super-secret-jwt-token-with-at-least-32-characters-long";
const role = process.argv[2] ?? "anon", sub = process.argv[3];
const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ role, iss: "supabase", exp: 2000000000, ...(sub ? { sub } : {}) })}`;
console.log(`${body}.${crypto.createHmac("sha256", secret).update(body).digest("base64url")}`);
