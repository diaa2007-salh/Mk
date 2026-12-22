import { NextResponse } from "next/server";
import { apiError } from "@/lib/http/api-response";
import { listPreparationOrders } from "@/modules/orders/service";

export async function GET() {
  try {
    return NextResponse.json(await listPreparationOrders());
  } catch (error) {
    return apiError(error);
  }
}
