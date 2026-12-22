import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/http/origin";
import { apiError, readJson } from "@/lib/http/api-response";
import {
  createProduct,
  listProductsForAdmin,
  listPublicCollections,
} from "@/modules/catalog/service";

export async function GET(request: Request) {
  try {
    const search = new URL(request.url).searchParams;
    if (search.get("admin") === "true") {
      return NextResponse.json(await listProductsForAdmin());
    }
    const query = Object.fromEntries(search.entries());
    return NextResponse.json(await listPublicCollections(query));
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    return NextResponse.json(
      await createProduct(await readJson(request)),
      { status: 201 },
    );
  } catch (error) {
    return apiError(error);
  }
}
