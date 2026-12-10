import type { Context } from "@netlify/functions";

const COOKIE_NAME = "vb_session";

export default async (req: Request, _context: Context) => {
  const cookieHeader = req.headers.get("cookie") || "";
  const match = cookieHeader.match(new RegExp(`${COOKIE_NAME}=([a-f0-9-]{36})`));
  const isNew = !match;
  const sessionId = match?.[1] || crypto.randomUUID();
  const headers = new Headers({ "Content-Type": "application/json" });

  if (isNew) {
    const proto = req.headers.get("x-forwarded-proto") || "";
    const url = new URL(req.url);
    const secure = proto === "https" || url.protocol === "https:";
    headers.set(
      "Set-Cookie",
      `${COOKIE_NAME}=${sessionId}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000${secure ? "; Secure" : ""}`,
    );
  }
  return new Response(JSON.stringify({ sessionId }), { status: 200, headers });
};

export const config = { path: "/api/session" };
