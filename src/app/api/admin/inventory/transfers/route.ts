import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/http/origin";
import { apiError, readJson } from "@/lib/http/api-response";
import { createStockTransfer } from "@/modules/inventory/service";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    return NextResponse.json(
      await createStockTransfer(await readJson(request)),
      { status: 201 },
    );
  } catch (error) {
    return apiError(error);
  }
}
