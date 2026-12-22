import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/http/origin";
import { apiError, clientIp, readJson } from "@/lib/http/api-response";
import { lookupPublicTracking } from "@/modules/orders/service";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const result = await lookupPublicTracking(
      await readJson(request),
      clientIp(request),
    );
    return NextResponse.json(
      result ?? { error: "Tracking details were not found" },
      { status: result ? 200 : 404 },
    );
  } catch (error) {
    return apiError(error);
  }
}
