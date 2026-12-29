import { NextResponse } from "next/server";
import { getProvidersStatus } from "@/lib/providers";

export async function GET() {
  return NextResponse.json(
    { providers: getProvidersStatus() },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
