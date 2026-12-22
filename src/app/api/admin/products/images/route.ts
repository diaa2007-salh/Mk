import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/http/origin";
import { apiError, readJson } from "@/lib/http/api-response";
import {
  deleteProductImage,
  uploadProductImage,
} from "@/modules/catalog/service";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const form = await request.formData();
    const file = form.get("file");
    const colorCode = String(form.get("colorCode") ?? "");
    const altAr = String(form.get("altAr") ?? "");
    const altFr = String(form.get("altFr") ?? "");
    const image = await uploadProductImage(
      {
        productId: form.get("productId"),
        ...(colorCode ? { colorCode } : {}),
        ...(altAr ? { altAr } : {}),
        ...(altFr ? { altFr } : {}),
      },
      file instanceof File ? file : null,
    );
    return NextResponse.json(image, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    await deleteProductImage(await readJson(request));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
