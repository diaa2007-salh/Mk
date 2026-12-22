import { describe, expect, it } from "vitest";
import { parseEnvironment } from "@/lib/env";

const validEnvironment = {
  NODE_ENV: "development",
  DATABASE_URL: "postgresql://user:pass@localhost:5432/store",
  AUTH_SECRET: "a-secure-test-secret-with-at-least-32-characters",
  APP_ORIGIN: "http://localhost:3000",
};

describe("environment validation", () => {
  it("accepts a localhost HTTP origin and blank Redis values in development", () => {
    expect(
      parseEnvironment({
        ...validEnvironment,
        UPSTASH_REDIS_REST_URL: "",
        UPSTASH_REDIS_REST_TOKEN: "",
      }),
    ).toMatchObject({
      NODE_ENV: "development",
      UPSTASH_REDIS_REST_URL: undefined,
      UPSTASH_REDIS_REST_TOKEN: undefined,
    });
  });

  it("accepts localhost HTTP in tests and HTTPS origins for Codespaces", () => {
    expect(
      parseEnvironment({
        ...validEnvironment,
        NODE_ENV: "test",
      }),
    ).toMatchObject({ APP_ORIGIN: "http://localhost:3000" });

    expect(
      parseEnvironment({
        ...validEnvironment,
        NODE_ENV: "development",
        APP_ORIGIN: "https://mk-fashion.example",
      }),
    ).toMatchObject({ APP_ORIGIN: "https://mk-fashion.example" });
  });

  it("rejects non-local HTTP origins outside production", () => {
    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        APP_ORIGIN: "http://mk-fashion.example",
      }),
    ).toThrow(/APP_ORIGIN/);
  });

  it("requires HTTPS APP_ORIGIN and Redis credentials in production", () => {
    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        NODE_ENV: "production",
        APP_ORIGIN: "http://localhost:3000",
      }),
    ).toThrow(/APP_ORIGIN/);

    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        NODE_ENV: "production",
        APP_ORIGIN: undefined,
        UPSTASH_REDIS_REST_URL: "https://redis.example",
        UPSTASH_REDIS_REST_TOKEN: "redis-token",
      }),
    ).toThrow(/APP_ORIGIN/);

    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        NODE_ENV: "production",
        APP_ORIGIN: "https://mk-fashion.example",
      }),
    ).toThrow(/UPSTASH_REDIS_REST_URL/);

    expect(
      parseEnvironment({
        ...validEnvironment,
        NODE_ENV: "production",
        APP_ORIGIN: "https://mk-fashion.example",
        UPSTASH_REDIS_REST_URL: "https://redis.example",
        UPSTASH_REDIS_REST_TOKEN: "redis-token",
      }),
    ).toMatchObject({
      APP_ORIGIN: "https://mk-fashion.example",
      UPSTASH_REDIS_REST_URL: "https://redis.example",
      UPSTASH_REDIS_REST_TOKEN: "redis-token",
    });
  });

  it("requires Redis URL and token to be configured together", () => {
    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        UPSTASH_REDIS_REST_URL: "https://redis.example",
        UPSTASH_REDIS_REST_TOKEN: "",
      }),
    ).toThrow(/UPSTASH_REDIS_REST_URL/);
    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        UPSTASH_REDIS_REST_URL: "",
        UPSTASH_REDIS_REST_TOKEN: "redis-token",
      }),
    ).toThrow(/UPSTASH_REDIS_REST_URL/);
  });

  it("keeps database URL and AUTH_SECRET validation strict", () => {
    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        DATABASE_URL: "https://db.example",
      }),
    ).toThrow(/DATABASE_URL/);
    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        AUTH_SECRET: "short",
      }),
    ).toThrow(/AUTH_SECRET/);
  });

  it("requires Cloudinary credentials to be configured together", () => {
    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        CLOUDINARY_CLOUD_NAME: "mk",
      }),
    ).toThrow(/CLOUDINARY_CLOUD_NAME/);
    expect(
      parseEnvironment({
        ...validEnvironment,
        CLOUDINARY_CLOUD_NAME: "mk",
        CLOUDINARY_API_KEY: "key",
        CLOUDINARY_API_SECRET: "secret",
      }),
    ).toMatchObject({
      CLOUDINARY_CLOUD_NAME: "mk",
      CLOUDINARY_API_KEY: "key",
      CLOUDINARY_API_SECRET: "secret",
    });
  });

  it("does not include secret values in validation errors", () => {
    let errorMessage = "";
    try {
      parseEnvironment({
        DATABASE_URL: "not-a-url",
        AUTH_SECRET: "sensitive-short-secret",
      });
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : String(error);
    }
    expect(errorMessage).toContain("Invalid server environment configuration");
    expect(errorMessage).not.toContain("sensitive-short-secret");
  });
});
