import { NextResponse } from "next/server";
import { apiError } from "@/lib/http/api-response";
import { listAuditEntries } from "@/modules/admin/service";

export async function GET(request: Request) {
  try {
    const query = Object.fromEntries(new URL(request.url).searchParams.entries());
    return NextResponse.json(await listAuditEntries(query));
  } catch (error) {
    return apiError(error);
  }
}
