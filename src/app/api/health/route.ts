import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    status: "ok",
    service: "coppa-ai",
    checks: {
      supabaseConfigured: isSupabaseConfigured(),
      aiConfigured: Boolean(process.env.ANTHROPIC_API_KEY),
    },
    time: new Date().toISOString(),
  });
}
