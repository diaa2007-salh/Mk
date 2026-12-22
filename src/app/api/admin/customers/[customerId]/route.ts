import { NextResponse } from "next/server";
import { apiError } from "@/lib/http/api-response";
import { getCustomerDetail } from "@/modules/admin/service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ customerId: string }> },
) {
  try {
    const { customerId } = await context.params;
    return NextResponse.json(await getCustomerDetail(customerId));
  } catch (error) {
    return apiError(error);
  }
}
