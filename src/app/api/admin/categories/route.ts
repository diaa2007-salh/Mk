import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/http/origin";
import { apiError, readJson } from "@/lib/http/api-response";
import {
  createCategory,
  listCategoriesForAdmin,
  updateCategory,
} from "@/modules/catalog/service";

export async function GET() {
  try {
    return NextResponse.json(await listCategoriesForAdmin());
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    return NextResponse.json(
      await createCategory(await readJson(request)),
      { status: 201 },
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    return NextResponse.json(await updateCategory(await readJson(request)));
  } catch (error) {
    return apiError(error);
  }
}
