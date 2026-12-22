import { z } from "zod";

const optionalOrigin = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z
    .url()
    .refine((value) => {
      if (!URL.canParse(value)) {
        return false;
      }
      const url = new URL(value);
      return (
        url.origin === value.replace(/\/$/, "") &&
        (url.protocol === "http:" || url.protocol === "https:") &&
        url.username === "" &&
        url.password === ""
      );
    })
    .optional(),
);
const databaseUrl = z.url().refine((value) => {
  if (!URL.canParse(value)) {
    return false;
  }
  const protocol = new URL(value).protocol;
  return protocol === "postgresql:" || protocol === "postgres:";
});
const redisUrl = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z
    .url()
    .refine(
      (value) => URL.canParse(value) && new URL(value).protocol === "https:",
    )
    .optional(),
);
const optionalSecret = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().min(1).optional(),
);

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]),
    DATABASE_URL: databaseUrl,
    AUTH_SECRET: z.string().min(32),
    APP_ORIGIN: optionalOrigin,
    UPSTASH_REDIS_REST_URL: redisUrl,
    UPSTASH_REDIS_REST_TOKEN: optionalSecret,
    CLOUDINARY_CLOUD_NAME: optionalSecret,
    CLOUDINARY_API_KEY: optionalSecret,
    CLOUDINARY_API_SECRET: optionalSecret,
  })
  .superRefine((value, context) => {
    const appOrigin = value.APP_ORIGIN ? new URL(value.APP_ORIGIN) : undefined;
    if (value.NODE_ENV === "production") {
      if (!value.APP_ORIGIN) {
        context.addIssue({
          code: "custom",
          message: "APP_ORIGIN is required in production",
          path: ["APP_ORIGIN"],
        });
      }
      if (appOrigin && appOrigin.protocol !== "https:") {
        context.addIssue({
          code: "custom",
          message: "APP_ORIGIN must use HTTPS in production",
          path: ["APP_ORIGIN"],
        });
      }
      if (!value.UPSTASH_REDIS_REST_URL || !value.UPSTASH_REDIS_REST_TOKEN) {
        context.addIssue({
          code: "custom",
          message: "Upstash Redis credentials are required in production",
          path: ["UPSTASH_REDIS_REST_URL"],
        });
      }
    }

    if (
      value.NODE_ENV !== "production" &&
      appOrigin?.protocol === "http:" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(appOrigin.hostname)
    ) {
      context.addIssue({
        code: "custom",
        message: "HTTP APP_ORIGIN is only allowed for localhost",
        path: ["APP_ORIGIN"],
      });
    }

    if (
      Boolean(value.UPSTASH_REDIS_REST_URL) !==
      Boolean(value.UPSTASH_REDIS_REST_TOKEN)
    ) {
      context.addIssue({
        code: "custom",
        message: "Upstash Redis URL and token must be configured together",
        path: ["UPSTASH_REDIS_REST_URL"],
      });
    }

    const cloudinaryFields = [
      value.CLOUDINARY_CLOUD_NAME,
      value.CLOUDINARY_API_KEY,
      value.CLOUDINARY_API_SECRET,
    ];
    if (cloudinaryFields.some(Boolean) && cloudinaryFields.some((field) => !field)) {
      context.addIssue({
        code: "custom",
        message: "Cloudinary cloud name, API key and API secret must be configured together",
        path: ["CLOUDINARY_CLOUD_NAME"],
      });
    }
  });

export type Environment = z.infer<typeof environmentSchema>;

export function parseEnvironment(
  input: Record<string, string | undefined>,
): Environment {
  const parsed = environmentSchema.safeParse(input);
  if (!parsed.success) {
    const invalidKeys = [
      ...new Set(parsed.error.issues.map((issue) => issue.path.join("."))),
    ];
    throw new Error(
      `Invalid server environment configuration: ${invalidKeys.join(", ")}`,
    );
  }
  return parsed.data;
}

let cachedEnvironment: Environment | undefined;

export function getEnvironment(): Environment {
  cachedEnvironment ??= parseEnvironment(process.env);
  return cachedEnvironment;
}
