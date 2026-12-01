import { NextResponse } from "next/server";
import { ZodError } from "zod";

export function jsonError(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export function fromZod(error: ZodError) {
  return jsonError(400, "invalid_request", error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
}
