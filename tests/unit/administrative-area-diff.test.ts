import { describe, expect, it } from "vitest";
import { diffAdministrativeAreas } from "../../prisma/seed-data/algeria/diff";
import type { AdministrativeAreaDataset } from "../../prisma/seed-data/algeria/schema";

const emptyDataset: AdministrativeAreaDataset = {
  sourceName: "Verified source",
  sourceUrl: "https://example.gov.dz/areas",
  publicationDate: "2026-01-01",
  license: "Terms",
  revision: "1",
  checksumSha256: "a".repeat(64),
  wilayas: [],
  communes: [],
};

describe("administrative-area diff", () => {
  it("reports new and missing codes without remapping existing rows", () => {
    const dataset = {
      ...emptyDataset,
      wilayas: [{ code: "02", nameAr: "ولاية 2", nameFr: "Wilaya 2" }],
      communes: [
        {
          code: "0201",
          wilayaCode: "02",
          nameAr: "بلدية 1",
          nameFr: "Commune 1",
        },
      ],
    };

    expect(
      diffAdministrativeAreas(
        [{ code: "01", nameAr: "ولاية 1", nameFr: "Wilaya 1" }],
        [
          {
            code: "0101",
            nameAr: "بلدية 1",
            nameFr: "Commune 1",
            wilayaCode: "01",
          },
        ],
        dataset,
      ),
    ).toEqual({
      newWilayaCodes: ["02"],
      missingWilayaCodes: ["01"],
      changedWilayaCodes: [],
      newCommuneCodes: ["0201"],
      missingCommuneCodes: ["0101"],
      changedCommuneCodes: [],
    });
  });

  it("flags parent and localized-name changes for human review", () => {
    const dataset = {
      ...emptyDataset,
      wilayas: [{ code: "01", nameAr: "ولاية جديدة", nameFr: "Wilaya" }],
      communes: [
        {
          code: "0101",
          wilayaCode: "01",
          nameAr: "بلدية",
          nameFr: "Commune",
        },
      ],
    };

    const diff = diffAdministrativeAreas(
      [{ code: "01", nameAr: "ولاية", nameFr: "Wilaya" }],
      [
        {
          code: "0101",
          nameAr: "بلدية",
          nameFr: "Commune",
          wilayaCode: "99",
        },
      ],
      dataset,
    );
    expect(diff.changedWilayaCodes).toEqual(["01"]);
    expect(diff.changedCommuneCodes).toEqual(["0101"]);
  });
});
