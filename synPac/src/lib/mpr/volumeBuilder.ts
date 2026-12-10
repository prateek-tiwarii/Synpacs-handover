/**
 * Volume Builder Module
 *
 * Handles volume construction from DICOM slices for MPR rendering.
 * Includes slice sorting, validation, and volume data assembly.
 */

import dicomParser from "dicom-parser";
import {
  decodeDicomPixelData,
  getFiniteNumber,
  type DicomPixelData,
} from "@/lib/dicom/pixelData";

// Instance interface matching the API response
export interface Instance {
  instance_uid: string;
  imageId: string;
  sort_key: number;
  rows: number;
  columns: number;
  pixel_spacing: number[];
  slice_thickness: number;
  image_position_patient: number[];
  image_orientation_patient: number[];
  window_center: number;
  window_width: number;
  rescale_slope: number;
  rescale_intercept: number;
  photometric_interpretation: string;
  samples_per_pixel: number;
  modality: string;
}

// Volume data structure
export interface VolumeData {
  data: Int16Array; // HU values, flattened [z][y][x]
  dimensions: [number, number, number]; // [cols, rows, slices]
  spacing: [number, number, number]; // [x, y, z] in mm
  origin: [number, number, number]; // First slice position in patient coords
  orientation: {
    rowDir: [number, number, number];
    colDir: [number, number, number];
    sliceDir: [number, number, number];
  };
  windowCenter: number;
  windowWidth: number;
}

// Validation result
export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

// Sorting result
export interface SortResult {
  sortedInstances: Instance[];
  sliceSpacing: number;
  normal: [number, number, number];
}

const ORIENTATION_TOLERANCE = 0.001;
const SPACING_TOLERANCE = 0.1; // 10%

/**
 * Calculate the normal vector (slice direction) from orientation cosines.
 * The normal is the cross product of the row and column direction vectors.
 */
export function calculateSliceNormal(
  orientation: number[],
): [number, number, number] {
  const rowDir: [number, number, number] = [
    orientation[0],
    orientation[1],
    orientation[2],
  ];
  const colDir: [number, number, number] = [
    orientation[3],
    orientation[4],
    orientation[5],
  ];

  // Cross product: rowDir x colDir = normal
  const normal: [number, number, number] = [
    rowDir[1] * colDir[2] - rowDir[2] * colDir[1],
    rowDir[2] * colDir[0] - rowDir[0] * colDir[2],
    rowDir[0] * colDir[1] - rowDir[1] * colDir[0],
  ];

  return normal;
}

/**
 * Project a 3D position onto the normal vector to get slice position along stack.
 */
export function projectOntoNormal(
  position: number[],
  normal: [number, number, number],
): number {
  return (
    position[0] * normal[0] + position[1] * normal[1] + position[2] * normal[2]
  );
}

/**
 * Check if two orientations match within tolerance.
 */
function orientationsMatch(orient1: number[], orient2: number[]): boolean {
  for (let i = 0; i < 6; i++) {
    if (Math.abs(orient1[i] - orient2[i]) > ORIENTATION_TOLERANCE) {
      return false;
    }
  }
  return true;
}

/**
 * Check if two pixel spacings match within tolerance.
 */
function spacingsMatch(spacing1: number[], spacing2: number[]): boolean {
  return (
    Math.abs(spacing1[0] - spacing2[0]) < 0.001 &&
    Math.abs(spacing1[1] - spacing2[1]) < 0.001
  );
}

/**
 * Sort slices by their position along the volume normal.
 */
export function sortSlicesByPosition(instances: Instance[]): SortResult {
  if (instances.length === 0) {
    throw new Error("No instances provided");
  }

  // Calculate normal from first instance
  const firstOrientation = instances[0].image_orientation_patient;
  const normal = calculateSliceNormal(firstOrientation);

  // Calculate projection for each slice
  const slicesWithProjection = instances.map((instance) => ({
    instance,
    projection: projectOntoNormal(instance.image_position_patient, normal),
  }));

  // Sort by projection (ascending order along normal)
  slicesWithProjection.sort((a, b) => a.projection - b.projection);

  // Calculate average spacing between consecutive slices
  let totalSpacing = 0;
  for (let i = 1; i < slicesWithProjection.length; i++) {
    totalSpacing +=
      slicesWithProjection[i].projection -
      slicesWithProjection[i - 1].projection;
  }
  const sliceSpacing =
    slicesWithProjection.length > 1
      ? totalSpacing / (slicesWithProjection.length - 1)
      : instances[0].slice_thickness || 1;

  return {
    sortedInstances: slicesWithProjection.map((s) => s.instance),
    sliceSpacing: Math.abs(sliceSpacing),
    normal,
  };
}

/**
 * Validate if a series is stackable for MPR reconstruction.
 */
export function validateStackability(instances: Instance[]): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (instances.length < 2) {
    errors.push("Minimum 2 slices required for MPR");
    return { valid: false, errors, warnings };
  }

  const reference = instances[0];

  // 1. Validate consistent dimensions
  const inconsistentDimensions = instances.filter(
    (inst) =>
      inst.rows !== reference.rows || inst.columns !== reference.columns,
  );
  if (inconsistentDimensions.length > 0) {
    errors.push(
      `${inconsistentDimensions.length} slices have inconsistent dimensions. Expected ${reference.columns}x${reference.rows}`,
    );
  }

  // 2. Validate consistent orientation
  const refOrientation = reference.image_orientation_patient;
  const inconsistentOrientation = instances.filter(
    (inst) =>
      !orientationsMatch(inst.image_orientation_patient, refOrientation),
  );
  if (inconsistentOrientation.length > 0) {
    errors.push(
      `${inconsistentOrientation.length} slices have inconsistent orientation`,
    );
  }

  // 3. Validate consistent pixel spacing
  const refSpacing = reference.pixel_spacing;
  const inconsistentSpacing = instances.filter(
    (inst) => !spacingsMatch(inst.pixel_spacing, refSpacing),
  );
  if (inconsistentSpacing.length > 0) {
    warnings.push(
      `${inconsistentSpacing.length} slices have slightly different pixel spacing`,
    );
  }

  // 4. Sort and check uniform slice spacing
  try {
    const { sortedInstances, normal } = sortSlicesByPosition(instances);

    // Calculate all spacings
    const projections = sortedInstances.map((inst) =>
      projectOntoNormal(inst.image_position_patient, normal),
    );

    const spacings: number[] = [];
    for (let i = 1; i < projections.length; i++) {
      spacings.push(projections[i] - projections[i - 1]);
    }

    if (spacings.length > 0) {
      const avgSpacing = spacings.reduce((a, b) => a + b, 0) / spacings.length;
      const nonUniformSlices = spacings.filter(
        (s) => Math.abs(s - avgSpacing) / avgSpacing > SPACING_TOLERANCE,
      );

      if (nonUniformSlices.length > 0) {
        warnings.push(
          `${nonUniformSlices.length} slice gaps deviate >10% from average spacing (${avgSpacing.toFixed(2)}mm)`,
        );
      }

      // Check for duplicate positions
      const duplicates = spacings.filter((s) => Math.abs(s) < 0.001);
      if (duplicates.length > 0) {
        errors.push(`${duplicates.length} duplicate slice positions detected`);
      }
    }
  } catch (e) {
    errors.push(`Failed to sort slices: ${e}`);
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Extract pixel data from a DICOM ArrayBuffer.
 * Reuses the same decoding logic as DicomViewer.
 */
async function extractPixelData(
  arrayBuffer: ArrayBuffer,
  instance: Instance,
): Promise<DicomPixelData> {
  const byteArray = new Uint8Array(arrayBuffer);
  const dataSet = dicomParser.parseDicom(byteArray);

  const rows = dataSet.uint16("x00280010") || instance.rows;
  const columns = dataSet.uint16("x00280011") || instance.columns;
  const windowCenter =
    getFiniteNumber(dataSet.floatString("x00281050")) ??
    getFiniteNumber(instance.window_center) ??
    40;
  const slope =
    getFiniteNumber(instance.rescale_slope) ??
    getFiniteNumber(dataSet.floatString("x00281053")) ??
    1;
  const intercept =
    getFiniteNumber(instance.rescale_intercept) ??
    getFiniteNumber(dataSet.floatString("x00281052")) ??
    0;

  const { pixelData } = await decodeDicomPixelData(arrayBuffer, dataSet, {
    rowsFallback: rows,
    columnsFallback: columns,
    slope,
    intercept,
    windowCenter,
  });

  return pixelData;
}

/**
 * Build a 3D volume from sorted DICOM instances.
 */
export async function buildVolume(
  sortedInstances: Instance[],
  cache: Map<string, ArrayBuffer>, // Accepts external cache (can be global imageCache)
  apiBaseUrl: string,
  authToken: string,
  onProgress?: (loaded: number, total: number) => void,
): Promise<VolumeData> {
  const firstInstance = sortedInstances[0];
  const cols = firstInstance.columns;
  const rows = firstInstance.rows;
  const slices = sortedInstances.length;

  // Allocate contiguous array for entire volume
  const volumeArray = new Int16Array(cols * rows * slices);

  // Calculate slice spacing
  const { sliceSpacing, normal } = sortSlicesByPosition(sortedInstances);

  // Decode remains serial (OpenJPEG global state), but fetch is pipelined.
  const FETCH_LOOKAHEAD = 16;
  let loadedCount = 0;
  const sliceVoxelCount = cols * rows;

  const fetchSliceBuffer = async (instance: Instance): Promise<ArrayBuffer> => {
    const cached = cache.get(instance.instance_uid);
    if (cached && cached.byteLength > 0) {
      return cached;
    }

    const headers: Record<string, string> = {};
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    const response = await fetch(
      `${apiBaseUrl}/api/v1/instances/${instance.instance_uid}/dicom`,
      { headers },
    );
    if (!response.ok) {
      throw new Error(`Failed to fetch instance ${instance.instance_uid}`);
    }

    const fetchedBuffer = await response.arrayBuffer();
    cache.set(instance.instance_uid, fetchedBuffer);
    return fetchedBuffer;
  };

  const pendingFetches = new Map<number, Promise<ArrayBuffer>>();
  const scheduleFetch = (sliceIndex: number) => {
    if (sliceIndex >= slices || pendingFetches.has(sliceIndex)) return;
    pendingFetches.set(
      sliceIndex,
      fetchSliceBuffer(sortedInstances[sliceIndex]),
    );
  };

  for (let i = 0; i < Math.min(slices, FETCH_LOOKAHEAD); i++) {
    scheduleFetch(i);
  }

  for (let sliceIndex = 0; sliceIndex < slices; sliceIndex++) {
    scheduleFetch(sliceIndex + FETCH_LOOKAHEAD);

    const instance = sortedInstances[sliceIndex];
    const bufferPromise = pendingFetches.get(sliceIndex);
    if (!bufferPromise) {
      throw new Error(`Missing fetch task for slice index ${sliceIndex}`);
    }
    const arrayBuffer = await bufferPromise;
    pendingFetches.delete(sliceIndex);

    // Decode remains serial to avoid OpenJPEG WASM global-state conflicts.
    const pixelData = await extractPixelData(arrayBuffer, instance);

    // Apply rescale slope/intercept to get HU values
    const slope = instance.rescale_slope || 1;
    const intercept = instance.rescale_intercept || 0;
    const sliceOffset = sliceIndex * sliceVoxelCount;
    const pixelCount = Math.min(sliceVoxelCount, pixelData.length);

    if (slope === 1 && intercept === 0 && pixelData instanceof Int16Array && pixelCount === sliceVoxelCount) {
      volumeArray.set(pixelData, sliceOffset);
    } else if (slope === 1 && Number.isInteger(intercept)) {
      const interceptInt = intercept | 0;
      for (let i = 0; i < pixelCount; i++) {
        volumeArray[sliceOffset + i] = pixelData[i] + interceptInt;
      }
    } else {
      for (let i = 0; i < pixelCount; i++) {
        volumeArray[sliceOffset + i] = Math.round(pixelData[i] * slope + intercept);
      }
    }

    loadedCount++;
    onProgress?.(loadedCount, slices);
  }

  // Build orientation vectors
  const orient = firstInstance.image_orientation_patient;
  const rowDir: [number, number, number] = [orient[0], orient[1], orient[2]];
  const colDir: [number, number, number] = [orient[3], orient[4], orient[5]];

  return {
    data: volumeArray,
    dimensions: [cols, rows, slices],
    spacing: [
      firstInstance.pixel_spacing[1], // Column spacing (X)
      firstInstance.pixel_spacing[0], // Row spacing (Y)
      sliceSpacing, // Slice spacing (Z)
    ],
    origin: firstInstance.image_position_patient as [number, number, number],
    orientation: {
      rowDir,
      colDir,
      sliceDir: normal,
    },
    windowCenter: firstInstance.window_center || 40,
    windowWidth: firstInstance.window_width || 400,
  };
}
