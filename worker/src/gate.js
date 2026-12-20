import { timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
function matches(actual, expected) {
  return (
    /^[a-f0-9]{64}$/.test(expected || "") &&
    /^[a-f0-9]{64}$/.test(actual || "") &&
    timingSafeEqual(Buffer.from(actual), Buffer.from(expected))
  );
}
export async function gate(req, env) {
  const url = new URL(req.url);
  if (url.origin !== env.FRONTEND_URL)
    return new Response(null, { status: 403 });
  const cookie = req.headers
    .get("cookie")
    ?.match(/(?:^|; *)__Host-disha_stage=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (matches(cookie, env.STAGING_KEY)) return;
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex",
    "Content-Security-Policy":
      "default-src 'none'; form-action 'self'; frame-ancestors 'none'",
    "Content-Type": "text/html; charset=utf-8",
  };
  if (
    url.pathname === "/__stage" &&
    req.method === "POST" &&
    req.headers.get("origin") === url.origin &&
    Number(req.headers.get("content-length")) <= 100 &&
    req.headers.get("content-type") === "application/x-www-form-urlencoded" &&
    matches(new URLSearchParams(await req.text()).get("key"), env.STAGING_KEY)
  ) {
    return new Response(null, {
      status: 303,
      headers: {
        ...headers,
        Location: "/",
        "Set-Cookie":
          "__Host-disha_stage=" +
          env.STAGING_KEY +
          "; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800",
      },
    });
  }
  return new Response(
    '<title>DISHA staging</title><form action="/__stage" method="post"><label>Staging access key <input type="password" name="key" maxlength="64" required></label><button>Continue</button></form>',
    { status: 403, headers },
  );
}
