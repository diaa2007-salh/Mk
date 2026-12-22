import { NextResponse } from "next/server";
import { z } from "zod";
import { assertSameOrigin } from "@/lib/http/origin";
import { apiError, readJson } from "@/lib/http/api-response";
import {
  addOrderNote,
  recordOrderCallAttempt,
} from "@/modules/orders/service";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const input = z
      .discriminatedUnion("kind", [
        z
          .object({
            kind: z.literal("note"),
            orderId: z.uuid(),
            note: z.string().trim().min(1).max(1000),
          })
          .strict(),
        z
          .object({
            kind: z.literal("call"),
            orderId: z.uuid(),
            result: z.enum(["ANSWERED", "NO_ANSWER", "BUSY", "CALLBACK"]),
            note: z.string().trim().max(500).optional(),
          })
          .strict(),
      ])
      .parse(await readJson(request));
    if (input.kind === "note") {
      await addOrderNote({ orderId: input.orderId, note: input.note });
    } else {
      await recordOrderCallAttempt({
        orderId: input.orderId,
        result: input.result,
        note: input.note,
      });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
