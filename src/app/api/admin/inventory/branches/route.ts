import { NextResponse } from "next/server";
import { apiError } from "@/lib/http/api-response";
import { listBranches } from "@/modules/inventory/service";

export async function GET() {
  try {
    return NextResponse.json(await listBranches());
  } catch (error) {
    return apiError(error);
  }
}
