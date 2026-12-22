import { z } from "zod";

const WilayaSchema = z
  .object({
    code: z.string().trim().min(1).max(32),
    nameAr: z.string().trim().min(1).max(120),
    nameFr: z.string().trim().min(1).max(120),
  })
  .strict();

const CommuneSchema = z
  .object({
    code: z.string().trim().min(1).max(32),
    wilayaCode: z.string().trim().min(1).max(32),
    nameAr: z.string().trim().min(1).max(120),
    nameFr: z.string().trim().min(1).max(120),
  })
  .strict();

export const AdministrativeAreaDatasetSchema = z
  .object({
    sourceName: z.string().trim().min(1).nullable(),
    sourceUrl: z.url().nullable(),
    publicationDate: z.string().trim().min(1).nullable(),
    license: z.string().trim().min(1).nullable(),
    revision: z.string().trim().min(1).nullable(),
    checksumSha256: z
      .string()
      .regex(/^[a-fA-F0-9]{64}$/)
      .nullable(),
    wilayas: z.array(WilayaSchema),
    communes: z.array(CommuneSchema),
  })
  .strict()
  .superRefine((dataset, context) => {
    const hasRows = dataset.wilayas.length > 0 || dataset.communes.length > 0;
    const sourceMetadata = [
      dataset.sourceName,
      dataset.sourceUrl,
      dataset.publicationDate,
      dataset.license,
      dataset.revision,
      dataset.checksumSha256,
    ];
    if (hasRows && sourceMetadata.some((value) => value === null)) {
      context.addIssue({
        code: "custom",
        message: "Nonempty datasets require complete source metadata",
        path: ["sourceName"],
      });
    }

    const wilayaCodes = new Set<string>();
    const wilayaArabicNames = new Set<string>();
    const wilayaFrenchNames = new Set<string>();
    for (const [index, wilaya] of dataset.wilayas.entries()) {
      if (wilayaCodes.has(wilaya.code)) {
        context.addIssue({
          code: "custom",
          message: "Wilaya codes must be unique",
          path: ["wilayas", index, "code"],
        });
      }
      if (wilayaArabicNames.has(wilaya.nameAr)) {
        context.addIssue({
          code: "custom",
          message: "Wilaya Arabic names must be unique",
          path: ["wilayas", index, "nameAr"],
        });
      }
      if (wilayaFrenchNames.has(wilaya.nameFr)) {
        context.addIssue({
          code: "custom",
          message: "Wilaya French names must be unique",
          path: ["wilayas", index, "nameFr"],
        });
      }
      wilayaCodes.add(wilaya.code);
      wilayaArabicNames.add(wilaya.nameAr);
      wilayaFrenchNames.add(wilaya.nameFr);
    }

    const communeCodes = new Set<string>();
    const communeArabicNames = new Set<string>();
    const communeFrenchNames = new Set<string>();
    for (const [index, commune] of dataset.communes.entries()) {
      if (communeCodes.has(commune.code)) {
        context.addIssue({
          code: "custom",
          message: "Commune codes must be unique",
          path: ["communes", index, "code"],
        });
      }
      if (
        communeArabicNames.has(`${commune.wilayaCode}:${commune.nameAr}`)
      ) {
        context.addIssue({
          code: "custom",
          message: "Commune Arabic names must be unique within a wilaya",
          path: ["communes", index, "nameAr"],
        });
      }
      if (
        communeFrenchNames.has(`${commune.wilayaCode}:${commune.nameFr}`)
      ) {
        context.addIssue({
          code: "custom",
          message: "Commune French names must be unique within a wilaya",
          path: ["communes", index, "nameFr"],
        });
      }
      if (!wilayaCodes.has(commune.wilayaCode)) {
        context.addIssue({
          code: "custom",
          message: "Commune parent wilaya code does not exist in this dataset",
          path: ["communes", index, "wilayaCode"],
        });
      }
      communeCodes.add(commune.code);
      communeArabicNames.add(`${commune.wilayaCode}:${commune.nameAr}`);
      communeFrenchNames.add(`${commune.wilayaCode}:${commune.nameFr}`);
    }
  });

export type AdministrativeAreaDataset = z.infer<
  typeof AdministrativeAreaDatasetSchema
>;
