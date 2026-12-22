import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/http/origin";
import { apiError, readJson } from "@/lib/http/api-response";
import {
  adjustStock,
  listBranchInventory,
  listStockMovements,
} from "@/modules/inventory/service";

export async function GET(request: Request) {
  try {
    const search = new URL(request.url).searchParams;
    const branchId = search.get("branchId");
    if (!branchId) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    if (search.get("movements") === "true") {
      return NextResponse.json(await listStockMovements({
        branchId,
        cursor: search.get("cursor") ?? undefined,
        limit: search.get("limit") ?? undefined,
      }));
    }
    return NextResponse.json(await listBranchInventory(branchId));
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    return NextResponse.json(
      await adjustStock(await readJson(request)),
      { status: 201 },
    );
  } catch (error) {
    return apiError(error);
  }
}
