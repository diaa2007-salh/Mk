import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/http/origin";
import { apiError, clientIp, readJson } from "@/lib/http/api-response";
import { submitCheckout } from "@/modules/orders/service";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const result = await submitCheckout(await readJson(request), clientIp(request));
    return NextResponse.json(result, { status: result.replayed ? 200 : 201 });
  } catch (error) {
    return apiError(error);
  }
}
