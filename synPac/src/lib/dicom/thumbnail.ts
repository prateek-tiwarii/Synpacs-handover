import dicomParser from "dicom-parser";
import {
  decodeDicomPixelData,
  getFiniteNumber,
} from "@/lib/dicom/pixelData";

interface ThumbnailOptions {
  apiBaseUrl: string;
  authToken?: string;
  size?: number;
}

const DEFAULT_WINDOW_CENTER = 40;
const DEFAULT_WINDOW_WIDTH = 400;

export async function generateDicomInstanceThumbnail(
  instanceUid: string,
  { apiBaseUrl, authToken, size = 96 }: ThumbnailOptions,
): Promise<string> {
  const response = await fetch(
    `${apiBaseUrl}/api/v1/instances/${instanceUid}/dicom`,
    {
      headers: {
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
    },
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch DICOM for thumbnail (${response.status})`);
  }

  const arrayBuffer = await response.arrayBuffer();
  const byteArray = new Uint8Array(arrayBuffer);
  const dataSet = dicomParser.parseDicom(byteArray);

  const rows = dataSet.uint16("x00280010");
  const columns = dataSet.uint16("x00280011");

  if (!rows || !columns) {
    throw new Error("Invalid DICOM dimensions");
  }

  const winCenter =
    getFiniteNumber(dataSet.floatString("x00281050")) ??
    DEFAULT_WINDOW_CENTER;
  let winWidth =
    getFiniteNumber(dataSet.floatString("x00281051")) ??
    DEFAULT_WINDOW_WIDTH;
  const slope =
    getFiniteNumber(dataSet.floatString("x00281053")) ??
    1;
  const intercept =
    getFiniteNumber(dataSet.floatString("x00281052")) ??
    0;

  if (!Number.isFinite(winWidth) || winWidth <= 0) {
    winWidth = DEFAULT_WINDOW_WIDTH;
  }

  const {
    pixelData,
    rows: decodedRows,
    columns: decodedColumns,
    photometricInterpretation,
  } = await decodeDicomPixelData(
    arrayBuffer,
    dataSet,
    {
      rowsFallback: rows,
      columnsFallback: columns,
      slope,
      intercept,
      windowCenter: winCenter,
    },
  );

  const isMonochrome1 = photometricInterpretation === "MONOCHROME1";
  const pixelCount = Math.min(pixelData.length, decodedRows * decodedColumns);
  const aspect = decodedColumns / decodedRows;
  const targetW = aspect >= 1 ? size : Math.round(size * aspect);
  const targetH = aspect >= 1 ? Math.round(size / aspect) : size;
  const rgbaData = new Uint8ClampedArray(targetW * targetH * 4);
  const minValue = winCenter - winWidth / 2;
  const xScale = decodedColumns / targetW;
  const yScale = decodedRows / targetH;

  for (let targetY = 0; targetY < targetH; targetY++) {
    const sourceY = Math.min(
      decodedRows - 1,
      Math.max(0, Math.floor((targetY + 0.5) * yScale)),
    );

    for (let targetX = 0; targetX < targetW; targetX++) {
      const sourceX = Math.min(
        decodedColumns - 1,
        Math.max(0, Math.floor((targetX + 0.5) * xScale)),
      );
      const sourceIndex = sourceY * decodedColumns + sourceX;
      const value =
        sourceIndex < pixelCount ? pixelData[sourceIndex] * slope + intercept : minValue;
      let displayValue = ((value - minValue) / winWidth) * 255;
      displayValue = Math.max(0, Math.min(255, displayValue));
      if (isMonochrome1) {
        displayValue = 255 - displayValue;
      }

      const targetIndex = (targetY * targetW + targetX) * 4;
      rgbaData[targetIndex] = displayValue;
      rgbaData[targetIndex + 1] = displayValue;
      rgbaData[targetIndex + 2] = displayValue;
      rgbaData[targetIndex + 3] = 255;
    }
  }

  const targetCanvas = document.createElement("canvas");
  targetCanvas.width = targetW;
  targetCanvas.height = targetH;
  const targetCtx = targetCanvas.getContext("2d");
  if (!targetCtx) {
    throw new Error("Failed to create thumbnail target context");
  }

  targetCtx.putImageData(new ImageData(rgbaData, targetW, targetH), 0, 0);

  return targetCanvas.toDataURL("image/jpeg", 0.85);
}
