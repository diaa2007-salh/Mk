import { describe, expect, it } from "vitest";
import { calculateCustomerRiskFlag } from "@/modules/admin/customer-risk";

describe("customer risk advisory", () => {
  it("uses only the 20 most recent orders and never treats returns as a decline", () => {
    expect(
      calculateCustomerRiskFlag([
        { status: "NO_ANSWER" },
        { status: "CANCELLED" },
        { status: "DELIVERED" },
      ]),
    ).toBe("REVIEW");
    expect(
      calculateCustomerRiskFlag([
        { status: "RETURNED" },
        { status: "DELIVERED" },
        { status: "DELIVERED" },
      ]),
    ).toBe("NORMAL");
    expect(
      calculateCustomerRiskFlag([
        { status: "NO_ANSWER" },
        { status: "CANCELLED" },
        { status: "CANCELLED" },
        ...Array.from({ length: 20 }, () => ({ status: "DELIVERED" })),
      ]),
    ).toBe("NORMAL");
  });
});
