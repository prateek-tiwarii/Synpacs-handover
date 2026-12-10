// Shared helpers for identifying DICOM series kinds that lack pixel data and
// therefore can't be rendered as images or fed into MPR/MIP pipelines.

export const NON_IMAGE_MODALITIES = new Set([
  "RAW",
  "RTDOSE",
  "RTSTRUCT",
  "RTPLAN",
  "RTRECORD",
  "KO",
  "PR",
  "SEG",
  "REG",
  "FID",
  "DOC",
  "SR",
]);

export const NON_IMAGE_DESCRIPTION_REGEX =
  /raw\s*data|ct\s*raw|patient\s*protocol|protocol\s*summary|dose\s*report|examination\s*report/i;

export interface SeriesKindInput {
  modality?: string;
  description?: string;
}

// True when the series has no displayable pixel data — applies to modalities
// like SR/RAW/RTSTRUCT as well as description-tagged CT auxiliaries like
// "CT Raw Data" or "Patient Protocol" that still carry a CT modality code.
export const isNonImageSeries = (series?: SeriesKindInput): boolean => {
  if (!series) return false;
  const modality = (series.modality || "").toUpperCase();
  if (NON_IMAGE_MODALITIES.has(modality)) return true;
  const desc = series.description || "";
  return NON_IMAGE_DESCRIPTION_REGEX.test(desc);
};
