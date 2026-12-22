import { NextResponse } from "next/server";
import { z } from "zod";
import { assertSameOrigin } from "@/lib/http/origin";
import { apiError, readJson } from "@/lib/http/api-response";
import { archiveCategory } from "@/modules/catalog/service";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const input = z.object({ id: z.uuid() }).strict().parse(await readJson(request));
    await archiveCategory(input.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
