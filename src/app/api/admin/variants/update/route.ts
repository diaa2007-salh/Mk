import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/http/origin";
import { apiError, readJson } from "@/lib/http/api-response";
import { updateVariant } from "@/modules/catalog/service";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    return NextResponse.json(await updateVariant(await readJson(request)));
  } catch (error) {
    return apiError(error);
  }
}
