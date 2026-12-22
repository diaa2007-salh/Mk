import "server-only";

import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

const FORBIDDEN_METADATA_KEY =
  /(phone|email|address|password|token|secret|payload|body|ip|full.?name)/i;

export type AuditMetadata = Readonly<
  Record<string, string | number | boolean | null>
>;

export interface AuditEntry {
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  branchId?: string | null;
  metadata?: AuditMetadata;
  requestId?: string | null;
}

type AuditDatabase = Pick<PrismaClient, "auditLog"> | Prisma.TransactionClient;

export async function writeAuditLog(
  entry: AuditEntry,
  database: AuditDatabase = prisma,
): Promise<void> {
  const metadata = entry.metadata ?? {};
  const sensitiveKey = Object.keys(metadata).find((key) =>
    FORBIDDEN_METADATA_KEY.test(key),
  );
  const invalidValue = Object.values(metadata).some(
    (value) =>
      value !== null &&
      typeof value !== "string" &&
      typeof value !== "number" &&
      typeof value !== "boolean",
  );
  if (sensitiveKey || invalidValue) {
    throw new Error("Sensitive data is not allowed in audit metadata");
  }

  await database.auditLog.create({
    data: {
      actorUserId: entry.actorUserId ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      branchId: entry.branchId ?? null,
      metadata,
      requestId: entry.requestId ?? null,
    },
  });
}
