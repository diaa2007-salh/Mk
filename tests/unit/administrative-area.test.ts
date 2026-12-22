import { describe, expect, it } from "vitest";
import { AdministrativeAreaDatasetSchema } from "../../prisma/seed-data/algeria/schema";

const source = {
  sourceName: "Verified government publication",
  sourceUrl: "https://example.gov.dz/areas",
  publicationDate: "2026-01-01",
  license: "Public-sector reuse terms",
  revision: "2026-01",
  checksumSha256: "a".repeat(64),
};

describe("Algeria administrative-area seed validator", () => {
  it("accepts an empty not-yet-verified dataset", () => {
    expect(
      AdministrativeAreaDatasetSchema.parse({
        sourceName: null,
        sourceUrl: null,
        publicationDate: null,
        license: null,
        revision: null,
        checksumSha256: null,
        wilayas: [],
        communes: [],
      }).wilayas,
    ).toEqual([]);
  });

  it("accepts source codes as strings and changing dataset sizes", () => {
    expect(
      AdministrativeAreaDatasetSchema.parse({
        ...source,
        wilayas: [{ code: "001", nameAr: "ولاية", nameFr: "Wilaya" }],
        communes: [
          {
            code: "001-01",
            wilayaCode: "001",
            nameAr: "بلدية",
            nameFr: "Commune",
          },
        ],
      }).communes,
    ).toHaveLength(1);
  });

  it("rejects duplicate codes and communes without a parent wilaya", () => {
    const duplicateCode = {
      ...source,
      wilayas: [
        { code: "01", nameAr: "أ", nameFr: "A" },
        { code: "01", nameAr: "ب", nameFr: "B" },
      ],
      communes: [],
    };
    expect(() =>
      AdministrativeAreaDatasetSchema.parse(duplicateCode),
    ).toThrow(/unique/);

    expect(() =>
      AdministrativeAreaDatasetSchema.parse({
        ...source,
        wilayas: [{ code: "01", nameAr: "أ", nameFr: "A" }],
        communes: [
          {
            code: "02",
            wilayaCode: "99",
            nameAr: "بلدية",
            nameFr: "Commune",
          },
        ],
      }),
    ).toThrow(/parent wilaya/);
  });
});
