import { NextResponse } from "next/server";
import { apiError } from "@/lib/http/api-response";
import { getDashboardMetrics } from "@/modules/admin/service";

export async function GET() {
  try {
    return NextResponse.json(await getDashboardMetrics());
  } catch (error) {
    return apiError(error);
  }
}
