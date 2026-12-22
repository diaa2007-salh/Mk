import { beforeAll, describe, expect, it } from "vitest";
import { checkRateLimit } from "@/lib/security/rate-limit";

beforeAll(() => {
  process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/store";
  process.env.AUTH_SECRET = "a-secure-test-secret-with-at-least-32-characters";
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
});

describe("rate limiting", () => {
  it("blocks requests after the configured local development limit", async () => {
    const identifier = `test:${crypto.randomUUID()}`;
    const options = { limit: 1, windowSeconds: 30 };

    await expect(checkRateLimit(identifier, options)).resolves.toMatchObject({
      allowed: true,
      remaining: 0,
    });
    await expect(checkRateLimit(identifier, options)).resolves.toMatchObject({
      allowed: false,
      remaining: 0,
    });
  });
});
