import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/http/origin";
import { apiError, readJson } from "@/lib/http/api-response";
import { transitionOrder } from "@/modules/orders/service";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    return NextResponse.json(await transitionOrder(await readJson(request)));
  } catch (error) {
    return apiError(error);
  }
}
