import { NextResponse } from "next/server";

// Public builds demonstrate on-device analysis without any paid API calls.
// The optional server integration is available only during explicitly enabled
// local development. A deployed key alone cannot activate it.
export function proxy() {
  if (process.env.NODE_ENV === "production" || process.env.FAIRWAY_ENABLE_REMOTE_COACHING !== "true") {
    return NextResponse.json({ code: "REMOTE_COACHING_DISABLED", error: "AI explanations are unavailable in this demo. Local analysis and practice notes remain available." }, { status: 503 });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/api/:path*"] };
