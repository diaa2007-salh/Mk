import { NextResponse } from "next/server";
import { apiError } from "@/lib/http/api-response";
import { getOrderDetail } from "@/modules/orders/service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    const { orderId } = await context.params;
    return NextResponse.json(await getOrderDetail(orderId));
  } catch (error) {
    return apiError(error);
  }
}
