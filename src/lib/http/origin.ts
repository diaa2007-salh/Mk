import "server-only";

import { getEnvironment } from "@/lib/env";

export class InvalidOriginError extends Error {
  constructor() {
    super("Request origin is not allowed");
    this.name = "InvalidOriginError";
  }
}

export function assertSameOrigin(request: Request): void {
  const env = getEnvironment();
  const expectedOrigin = env.APP_ORIGIN
    ? new URL(env.APP_ORIGIN).origin
    : new URL(request.url).origin;
  const origin = request.headers.get("origin");

  let parsedOrigin: URL;
  try {
    if (!origin) {
      throw new InvalidOriginError();
    }
    parsedOrigin = new URL(origin);
  } catch {
    throw new InvalidOriginError();
  }

  if (parsedOrigin.origin !== expectedOrigin || origin !== expectedOrigin) {
    throw new InvalidOriginError();
  }
}
