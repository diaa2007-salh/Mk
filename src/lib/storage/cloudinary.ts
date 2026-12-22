import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { getEnvironment } from "@/lib/env";

export class ImageStorageNotConfiguredError extends Error {
  constructor() {
    super("Image storage is not configured");
  }
}

export class ImageStorageError extends Error {
  constructor() {
    super("Image storage request failed");
  }
}

function getCloudinaryConfig() {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } =
    getEnvironment();
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
    throw new ImageStorageNotConfiguredError();
  }
  return {
    cloudName: CLOUDINARY_CLOUD_NAME,
    apiKey: CLOUDINARY_API_KEY,
    apiSecret: CLOUDINARY_API_SECRET,
  };
}

function signature(
  parameters: Record<string, string>,
  apiSecret: string,
): string {
  const canonical = Object.entries(parameters)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  return createHash("sha1").update(`${canonical}${apiSecret}`).digest("hex");
}

const cloudinaryUploadResponse = z.object({
  public_id: z.string().min(1),
  secure_url: z.url(),
});

export async function uploadCloudinaryImage(
  bytes: Uint8Array,
  filename: string,
  contentType: string,
): Promise<{ publicId: string; url: string }> {
  const config = getCloudinaryConfig();
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const publicId = `mk-fashion/products/${randomUUID()}`;
  const parameters = { public_id: publicId, timestamp };
  const body = new FormData();
  const imageBuffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(imageBuffer).set(bytes);
  body.set("file", new Blob([imageBuffer], { type: contentType }), filename);
  body.set("api_key", config.apiKey);
  body.set("timestamp", timestamp);
  body.set("public_id", publicId);
  body.set("signature", signature(parameters, config.apiSecret));

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/upload`,
    { method: "POST", body, signal: AbortSignal.timeout(30_000) },
  );
  if (!response.ok) throw new ImageStorageError();
  const parsed = cloudinaryUploadResponse.safeParse(await response.json());
  if (!parsed.success || new URL(parsed.data.secure_url).protocol !== "https:") {
    throw new ImageStorageError();
  }
  return { publicId: parsed.data.public_id, url: parsed.data.secure_url };
}

export async function deleteCloudinaryImage(publicId: string): Promise<void> {
  const config = getCloudinaryConfig();
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const parameters = { public_id: publicId, timestamp };
  const body = new FormData();
  body.set("api_key", config.apiKey);
  body.set("timestamp", timestamp);
  body.set("public_id", publicId);
  body.set("signature", signature(parameters, config.apiSecret));

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/destroy`,
    { method: "POST", body, signal: AbortSignal.timeout(30_000) },
  );
  if (!response.ok) throw new ImageStorageError();
  const result = z.object({ result: z.enum(["ok", "not found"]) }).safeParse(
    await response.json(),
  );
  if (!result.success) throw new ImageStorageError();
}
