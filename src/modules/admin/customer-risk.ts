export function calculateCustomerRiskFlag(
  orders: ReadonlyArray<{ status: string }>,
): "REVIEW" | "NORMAL" {
  const recentOrders = orders.slice(0, 20);
  const declinedOrCancelled = recentOrders.filter((order) =>
    ["NO_ANSWER", "CANCELLED"].includes(order.status),
  ).length;
  return recentOrders.length >= 3 &&
    declinedOrCancelled / recentOrders.length >= 0.6
    ? "REVIEW"
    : "NORMAL";
}
