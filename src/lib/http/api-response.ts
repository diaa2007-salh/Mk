import { NextResponse } from "next/server";
import { ZodError } from "zod";
import {
  AuthenticationRequiredError,
  PermissionDeniedError,
} from "@/modules/identity/service";
import { InvalidOriginError } from "@/lib/http/origin";
import {
  DuplicateOrderReviewError,
  PublicRateLimitError,
} from "@/modules/orders/service";
import { InvalidCheckoutError, OrderConflictError } from "@/modules/orders/core";
import { CustomerNotFoundError } from "@/modules/admin/service";
import {
  ImageStorageError,
  ImageStorageNotConfiguredError,
} from "@/lib/storage/cloudinary";

export function apiError(error: unknown): NextResponse {
  if (
    error instanceof ZodError ||
    error instanceof InvalidCheckoutError
  ) {
    return NextResponse.json(
      { error: "Invalid request" },
      { status: 400 },
    );
  }
  if (error instanceof InvalidOriginError) {
    return NextResponse.json({ error: "Request could not be completed" }, { status: 403 });
  }
  if (error instanceof AuthenticationRequiredError) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (error instanceof PermissionDeniedError) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (error instanceof CustomerNotFoundError) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (error instanceof ImageStorageNotConfiguredError) {
    return NextResponse.json({ error: "Image storage unavailable" }, { status: 503 });
  }
  if (error instanceof ImageStorageError) {
    return NextResponse.json({ error: "Image storage request failed" }, { status: 502 });
  }
  if (
    error instanceof OrderConflictError ||
    error instanceof DuplicateOrderReviewError
  ) {
    return NextResponse.json(
      { error: "Request could not be completed" },
      { status: 409 },
    );
  }
  if (error instanceof PublicRateLimitError) {
    return NextResponse.json(
      { error: "Request could not be processed" },
      { status: 429 },
    );
  }

  return NextResponse.json(
    { error: "Request could not be completed" },
    { status: 500 },
  );
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ZodError([]);
  }
}

export function clientIp(request: Request): string {
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp && /^[\da-f:.]+$/i.test(realIp)) {
    return realIp;
  }

  const forwarded = request.headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((ip) => ip.trim())
    .filter((ip) => /^[\da-f:.]+$/i.test(ip));
  return forwarded?.at(-1) ?? "unknown";
}
