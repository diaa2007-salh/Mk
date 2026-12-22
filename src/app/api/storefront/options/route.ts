import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/http/api-response";
import {
  listPublicBranches,
  listPublicCommunes,
  listPublicWilayas,
} from "@/modules/catalog/service";

const querySchema = z
  .object({
    type: z.enum(["branches", "wilayas", "communes"]),
    wilayaId: z.uuid().optional(),
  })
  .strict()
  .superRefine((query, context) => {
    if (query.type === "communes" && !query.wilayaId) {
      context.addIssue({
        code: "custom",
        message: "wilayaId is required",
        path: ["wilayaId"],
      });
    }
    if (query.type !== "communes" && query.wilayaId) {
      context.addIssue({
        code: "custom",
        message: "wilayaId is only accepted for communes",
        path: ["wilayaId"],
      });
    }
  });

export async function GET(request: Request) {
  try {
    const parsed = querySchema.parse(
      Object.fromEntries(new URL(request.url).searchParams.entries()),
    );
    if (parsed.type === "branches") {
      return NextResponse.json(await listPublicBranches());
    }
    if (parsed.type === "wilayas") {
      return NextResponse.json(await listPublicWilayas());
    }
    return NextResponse.json(
      await listPublicCommunes(parsed.wilayaId),
    );
  } catch (error) {
    return apiError(error);
  }
}
