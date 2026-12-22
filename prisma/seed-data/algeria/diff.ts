import type { AdministrativeAreaDataset } from "./schema";

export interface ExistingAdministrativeArea {
  code: string;
  nameAr: string;
  nameFr: string;
  wilayaCode?: string;
}

export interface AdministrativeAreaDiff {
  newWilayaCodes: string[];
  missingWilayaCodes: string[];
  changedWilayaCodes: string[];
  newCommuneCodes: string[];
  missingCommuneCodes: string[];
  changedCommuneCodes: string[];
}

export function diffAdministrativeAreas(
  existingWilayas: ExistingAdministrativeArea[],
  existingCommunes: ExistingAdministrativeArea[],
  dataset: AdministrativeAreaDataset,
): AdministrativeAreaDiff {
  const sourceWilayas = new Map(
    dataset.wilayas.map((wilaya) => [wilaya.code, wilaya]),
  );
  const sourceCommunes = new Map(
    dataset.communes.map((commune) => [commune.code, commune]),
  );

  const currentWilayas = new Map(
    existingWilayas.map((wilaya) => [wilaya.code, wilaya]),
  );
  const currentCommunes = new Map(
    existingCommunes.map((commune) => [commune.code, commune]),
  );

  const changedWilayaCodes = existingWilayas
    .filter((current) => {
      const source = sourceWilayas.get(current.code);
      return (
        source &&
        (source.nameAr !== current.nameAr || source.nameFr !== current.nameFr)
      );
    })
    .map(({ code }) => code);

  const changedCommuneCodes = existingCommunes
    .filter((current) => {
      const source = sourceCommunes.get(current.code);
      return (
        source &&
        (source.nameAr !== current.nameAr ||
          source.nameFr !== current.nameFr ||
          source.wilayaCode !== current.wilayaCode)
      );
    })
    .map(({ code }) => code);

  return {
    newWilayaCodes: dataset.wilayas
      .filter((wilaya) => !currentWilayas.has(wilaya.code))
      .map(({ code }) => code),
    missingWilayaCodes: existingWilayas
      .filter((wilaya) => !sourceWilayas.has(wilaya.code))
      .map(({ code }) => code),
    changedWilayaCodes,
    newCommuneCodes: dataset.communes
      .filter((commune) => !currentCommunes.has(commune.code))
      .map(({ code }) => code),
    missingCommuneCodes: existingCommunes
      .filter((commune) => !sourceCommunes.has(commune.code))
      .map(({ code }) => code),
    changedCommuneCodes,
  };
}
