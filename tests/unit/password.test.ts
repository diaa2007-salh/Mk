import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth/password";

describe("staff password hashing", () => {
  it("uses Argon2id and rejects mismatched or absent hashes", async () => {
    const hash = await hashPassword("test-password-with-sufficient-length");

    expect(hash).toMatch(/^\$argon2id\$/);
    await expect(
      verifyPassword("test-password-with-sufficient-length", hash),
    ).resolves.toBe(true);
    await expect(verifyPassword("different-password", hash)).resolves.toBe(
      false,
    );
    await expect(verifyPassword("some-password", null)).resolves.toBe(false);
  });
});
