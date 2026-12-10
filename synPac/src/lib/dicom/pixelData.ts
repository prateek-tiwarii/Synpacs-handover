import dicomParser from "dicom-parser";
import { decodeJ2KBytes } from "@/lib/dicom/openjpeg";

export type DicomPixelData =
  | Int8Array
  | Uint8Array
  | Int16Array
  | Uint16Array;

interface DecodeDicomPixelDataOptions {
  rowsFallback?: number;
  columnsFallback?: number;
  slope?: number;
  intercept?: number;
  windowCenter?: number;
}

export interface DecodedDicomPixelData {
  pixelData: DicomPixelData;
  rows: number;
  columns: number;
  bitsAllocated: number;
  pixelRepresentation: number;
  samplesPerPixel: number;
  photometricInterpretation: string;
  transferSyntax: string;
}

const J2K_TRANSFER_SYNTAXES = new Set([
  "1.2.840.10008.1.2.4.90",
  "1.2.840.10008.1.2.4.91",
]);

export function getFiniteNumber(
  value: number | undefined | null,
): number | undefined {
  return value !== undefined && value !== null && Number.isFinite(value)
    ? value
    : undefined;
}

function shouldSwapJ2KByteOrder(
  decodedBytes: Uint8Array,
  rows: number,
  columns: number,
  slope: number,
  intercept: number,
  windowCenter: number,
): boolean {
  const pixelCount = Math.min(decodedBytes.byteLength / 2, rows * columns);
  if (pixelCount <= 0) {
    return false;
  }

  const tempView = new Uint16Array(
    decodedBytes.buffer,
    decodedBytes.byteOffset,
    pixelCount,
  );
  const sampleStart = Math.floor(pixelCount / 3);
  const sampleEnd = Math.floor((pixelCount * 2) / 3);
  const sampleStep = Math.max(1, Math.floor((sampleEnd - sampleStart) / 200));

  let normalDist = 0;
  let swappedDist = 0;
  let sampleCount = 0;

  for (
    let i = sampleStart;
    i < sampleEnd && sampleCount < 200;
    i += sampleStep
  ) {
    const value = tempView[i];
    if (value === 0) continue;

    const swappedValue = ((value & 0xff) << 8) | ((value >> 8) & 0xff);
    normalDist += Math.abs(value * slope + intercept - windowCenter);
    swappedDist += Math.abs(swappedValue * slope + intercept - windowCenter);
    sampleCount++;
  }

  return sampleCount > 0 && swappedDist < normalDist;
}

function createPixelDataView(
  rawBytes: Uint8Array,
  bitsAllocated: number,
  pixelRepresentation: number,
  expectedPixels: number,
): DicomPixelData {
  if (bitsAllocated <= 8) {
    const valueCount = Math.min(rawBytes.byteLength, expectedPixels);
    return pixelRepresentation === 1
      ? new Int8Array(rawBytes.buffer, rawBytes.byteOffset, valueCount)
      : new Uint8Array(rawBytes.buffer, rawBytes.byteOffset, valueCount);
  }

  if (bitsAllocated <= 16) {
    const valueCount = Math.min(
      Math.floor(rawBytes.byteLength / 2),
      expectedPixels,
    );

    if (rawBytes.byteOffset % 2 === 0) {
      return pixelRepresentation === 1
        ? new Int16Array(rawBytes.buffer, rawBytes.byteOffset, valueCount)
        : new Uint16Array(rawBytes.buffer, rawBytes.byteOffset, valueCount);
    }

    const alignedBytes = rawBytes.slice(0, valueCount * 2);
    return pixelRepresentation === 1
      ? new Int16Array(alignedBytes.buffer, alignedBytes.byteOffset, valueCount)
      : new Uint16Array(alignedBytes.buffer, alignedBytes.byteOffset, valueCount);
  }

  throw new Error(`Unsupported Bits Allocated value: ${bitsAllocated}`);
}

export async function decodeDicomPixelData(
  arrayBuffer: ArrayBuffer,
  dataSet: dicomParser.DataSet,
  options: DecodeDicomPixelDataOptions = {},
): Promise<DecodedDicomPixelData> {
  const rows = dataSet.uint16("x00280010") || options.rowsFallback || 0;
  const columns = dataSet.uint16("x00280011") || options.columnsFallback || 0;
  const bitsAllocated = dataSet.uint16("x00280100") ?? 16;
  const pixelRepresentation = dataSet.uint16("x00280103") ?? 0;
  const samplesPerPixel = dataSet.uint16("x00280002") ?? 1;
  const photometricInterpretation =
    (dataSet.string("x00280004") || "").toUpperCase();
  const transferSyntax = dataSet.string("x00020010") ?? "";
  const pixelDataElement = dataSet.elements.x7fe00010;

  if (!pixelDataElement) {
    throw new Error("Pixel Data not found");
  }

  if (!rows || !columns) {
    throw new Error("Invalid DICOM dimensions");
  }

  const expectedPixels = rows * columns * Math.max(samplesPerPixel, 1);
  const safeLength =
    pixelDataElement.length > 0
      ? pixelDataElement.length
      : arrayBuffer.byteLength - pixelDataElement.dataOffset;

  if (J2K_TRANSFER_SYNTAXES.has(transferSyntax)) {
    const rawPixelData = new Uint8Array(
      arrayBuffer,
      pixelDataElement.dataOffset,
      safeLength,
    );

    let j2kStart = 0;
    for (let i = 0; i < 4000 && i < rawPixelData.length - 1; i++) {
      if (rawPixelData[i] === 0xff && rawPixelData[i + 1] === 0x4f) {
        j2kStart = i;
        break;
      }
    }

    let decodedBytes = await decodeJ2KBytes(rawPixelData.slice(j2kStart).buffer);

    if (
      bitsAllocated > 8 &&
      shouldSwapJ2KByteOrder(
        decodedBytes,
        rows,
        columns,
        options.slope ?? 1,
        options.intercept ?? 0,
        options.windowCenter ?? 0,
      )
    ) {
      const swapped = new Uint8Array(decodedBytes.length);
      for (let i = 0; i < decodedBytes.length; i += 2) {
        swapped[i] = decodedBytes[i + 1];
        swapped[i + 1] = decodedBytes[i];
      }
      decodedBytes = swapped;
    }

    return {
      pixelData: createPixelDataView(
        decodedBytes,
        bitsAllocated,
        pixelRepresentation,
        expectedPixels,
      ),
      rows,
      columns,
      bitsAllocated,
      pixelRepresentation,
      samplesPerPixel,
      photometricInterpretation,
      transferSyntax,
    };
  }

  const rawBytes = new Uint8Array(
    arrayBuffer,
    pixelDataElement.dataOffset,
    safeLength,
  );

  return {
    pixelData: createPixelDataView(
      rawBytes,
      bitsAllocated,
      pixelRepresentation,
      expectedPixels,
    ),
    rows,
    columns,
    bitsAllocated,
    pixelRepresentation,
    samplesPerPixel,
    photometricInterpretation,
    transferSyntax,
  };
}
