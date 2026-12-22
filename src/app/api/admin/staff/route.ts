import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/http/origin";
import { apiError, readJson } from "@/lib/http/api-response";
import { createStaff, listStaff, updateStaff } from "@/modules/admin/service";

export async function GET() {
  try {
    return NextResponse.json(await listStaff());
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    return NextResponse.json(await createStaff(await readJson(request)), {
      status: 201,
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    return NextResponse.json(await updateStaff(await readJson(request)));
  } catch (error) {
    return apiError(error);
  }
}
