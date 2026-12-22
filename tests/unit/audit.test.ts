import { beforeEach, describe, expect, it, vi } from "vitest";

const { auditCreate } = vi.hoisted(() => ({ auditCreate: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { auditLog: { create: auditCreate } },
}));

import { writeAuditLog } from "@/modules/audit/service";

describe("audit log helper", () => {
  beforeEach(() => {
    auditCreate.mockReset();
  });

  it("writes compact safe metadata", async () => {
    await writeAuditLog({
      action: "inventory.adjusted",
      entityType: "StockLevel",
      entityId: "record-id",
      metadata: { quantity: 3, reasonCode: "counted" },
    });

    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "inventory.adjusted",
          metadata: { quantity: 3, reasonCode: "counted" },
        }),
      }),
    );
  });

  it("rejects PII-labelled keys and nested values before writing", async () => {
    await expect(
      writeAuditLog({
        action: "customer.read",
        entityType: "Customer",
        metadata: { phone: "0770000000" },
      }),
    ).rejects.toThrow("Sensitive data is not allowed");

    await expect(
      writeAuditLog({
        action: "customer.read",
        entityType: "Customer",
        metadata: JSON.parse('{"details":{"address":"private"}}'),
      }),
    ).rejects.toThrow("Sensitive data is not allowed");
    expect(auditCreate).not.toHaveBeenCalled();
  });
});
