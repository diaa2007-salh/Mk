import { z } from "zod";

export const phoneInputSchema = z.string().trim().min(7).max(24);

export const checkoutSchema = z
  .object({
    customerName: z.string().trim().min(2).max(120),
    phone: phoneInputSchema,
    items: z
      .array(
        z
          .object({
            variantId: z.uuid(),
            quantity: z.number().int().min(1).max(20),
          })
          .strict(),
      )
      .min(1)
      .max(30),
    deliveryType: z.enum(["HOME", "STOP_DESK", "PICKUP"]),
    pickupBranchId: z.uuid().optional(),
    wilayaId: z.uuid().optional(),
    communeId: z.uuid().optional(),
    address: z.string().trim().max(500).optional(),
    couponCode: z.string().trim().max(64).optional(),
    idempotencyKey: z.string().min(24).max(128),
    website: z.string().max(0).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    const hasDestination = value.wilayaId && value.communeId;
    if (value.deliveryType === "PICKUP") {
      if (!value.pickupBranchId) {
        context.addIssue({
          code: "custom",
          message: "Pickup branch is required",
          path: ["pickupBranchId"],
        });
      }
      if (value.wilayaId || value.communeId || value.address) {
        context.addIssue({
          code: "custom",
          message: "Pickup orders do not accept a delivery destination",
          path: ["deliveryType"],
        });
      }
    } else if (!hasDestination) {
      context.addIssue({
        code: "custom",
        message: "A valid delivery destination is required",
        path: ["wilayaId"],
      });
    }

    if (
      value.deliveryType === "HOME" &&
      (!value.address || value.address.trim().length < 5)
    ) {
      context.addIssue({
        code: "custom",
        message: "Home delivery requires an address",
        path: ["address"],
      });
    }
  });

export const trackingSchema = z
  .object({
    publicCode: z.string().trim().min(8).max(32),
    phone: phoneInputSchema,
  })
  .strict();

export const transitionOrderSchema = z
  .object({
    orderId: z.uuid(),
    toStatus: z.enum([
      "NEW",
      "NO_ANSWER",
      "CONFIRMED",
      "PREPARING",
      "READY_TO_SHIP",
      "SHIPPED",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
      "CANCELLED",
      "RETURNED",
    ]),
    fulfillmentBranchId: z.uuid().optional(),
    note: z.string().trim().max(1000).optional(),
  })
  .strict();

export const orderListSchema = z
  .object({
    status: z
      .enum([
        "NEW",
        "NO_ANSWER",
        "CONFIRMED",
        "PREPARING",
        "READY_TO_SHIP",
        "SHIPPED",
        "OUT_FOR_DELIVERY",
        "DELIVERED",
        "CANCELLED",
        "RETURNED",
      ])
      .optional(),
    cursor: z.uuid().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();

export type CheckoutInput = z.infer<typeof checkoutSchema>;
