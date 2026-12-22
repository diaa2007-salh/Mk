import { NextResponse } from "next/server";
import { apiError } from "@/lib/http/api-response";
import { listRoles } from "@/modules/admin/service";

export async function GET() {
  try {
    return NextResponse.json(await listRoles());
  } catch (error) {
    return apiError(error);
  }
}
