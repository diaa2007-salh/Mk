import { NextResponse } from "next/server";
import { apiError } from "@/lib/http/api-response";
import { listOrders } from "@/modules/orders/service";

export async function GET(request: Request) {
  try {
    const search = new URL(request.url).searchParams;
    const query = Object.fromEntries(search.entries());
    return NextResponse.json(await listOrders(query));
  } catch (error) {
    return apiError(error);
  }
}
