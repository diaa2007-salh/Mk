import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/http/origin";
import { apiError, readJson } from "@/lib/http/api-response";
import {
  listShippingConfiguration,
  saveShippingRate,
} from "@/modules/shipping/service";

export async function GET() {
  try {
    const { wilayas, communes, rates } = await listShippingConfiguration();
    return NextResponse.json({ wilayas, communes, rates });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    return NextResponse.json(await saveShippingRate(await readJson(request)), {
      status: 201,
    });
  } catch (error) {
    return apiError(error);
  }
}
