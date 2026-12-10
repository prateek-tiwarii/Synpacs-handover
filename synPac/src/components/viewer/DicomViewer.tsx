import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import dicomParser from "dicom-parser";
import {
  Maximize,
  Minimize,
  Trash2,
  Plus,
  Minus,
  Layers,
  ZoomIn,
  Contrast,
  Move,
  Crosshair,
  RotateCw,
  Ruler,
  Circle,
  Undo2,
  ScrollText,
  Loader2,
} from "lucide-react";
import {
  useViewerContext,
  type Annotation,
  type HUStats,
  type ViewTransform,
  type ViewerTool,
  type MouseButton,
} from "../ViewerLayout";
import { imageCache } from "@/lib/imageCache";
import {
  decodeDicomPixelData,
  getFiniteNumber,
  type DicomPixelData,
} from "@/lib/dicom/pixelData";
import {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/components/ui/context-menu";
import { openReportInSingleWindow } from "@/lib/reportWindow";

// Instance metadata interface matching the ACTUAL API response
interface Instance {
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

export interface ScoutLine {
  ratio: number; // 0-1 position along relevant axis
  color: string;
  label?: string;
  orientation?: "horizontal" | "vertical"; // default horizontal
}

interface DicomViewerProps {
  instances: Instance[];
  seriesId?: string | null;
  defaultScale?: number;
  className?: string;
  paneIndex?: number;
  isActive?: boolean;
  scoutLines?: ScoutLine[];
  onImageIndexChange?: (index: number) => void;
  controlledIndex?: number;
  paneViewTransform?: ViewTransform;
  onPaneViewTransformChange?: (
    transform: ViewTransform | ((prev: ViewTransform) => ViewTransform),
  ) => void;
  isPaneFullscreen?: boolean;
  onTogglePaneFullscreen?: () => void;
}

interface DecodedPixelCacheEntry {
  pixelData: DicomPixelData;
  rows: number;
  columns: number;
  slope: number;
  intercept: number;
  defaultWinCenter: number;
  defaultWinWidth: number;
  isMonochrome1: boolean;
}

const sharedDecodedPixelCache = new Map<string, DecodedPixelCacheEntry>();
const sharedRenderedFrameCache = new Map<string, HTMLCanvasElement>();
const MAX_RENDERED_FRAME_CACHE_ENTRIES = 20;

const getRenderedFrameFromCache = (instanceUid: string): HTMLCanvasElement | null => {
  const frame = sharedRenderedFrameCache.get(instanceUid) ?? null;
  if (!frame) return null;
  sharedRenderedFrameCache.delete(instanceUid);
  sharedRenderedFrameCache.set(instanceUid, frame);
  return frame;
};

const setRenderedFrameInCache = (
  instanceUid: string,
  frame: HTMLCanvasElement,
) => {
  if (sharedRenderedFrameCache.has(instanceUid)) {
    sharedRenderedFrameCache.delete(instanceUid);
  }
  sharedRenderedFrameCache.set(instanceUid, frame);

  while (sharedRenderedFrameCache.size > MAX_RENDERED_FRAME_CACHE_ENTRIES) {
    const oldestKey = sharedRenderedFrameCache.keys().next().value;
    if (!oldestKey) break;
    sharedRenderedFrameCache.delete(oldestKey);
  }
};

const buildRenderedFrameCanvas = (
  decodedFrame: DecodedPixelCacheEntry,
  windowWidth: number,
  windowCenter: number,
): HTMLCanvasElement => {
  const {
    columns,
    rows,
    slope,
    intercept,
    pixelData,
    isMonochrome1,
  } = decodedFrame;
  const rgbaData = new Uint8ClampedArray(columns * rows * 4);
  const minValue = windowCenter - windowWidth / 2;
  const pixelCount = Math.min(pixelData.length, rows * columns);

  for (let i = 0; i < pixelCount; i++) {
    const val = pixelData[i] * slope + intercept;
    let display = ((val - minValue) / windowWidth) * 255;
    display = Math.max(0, Math.min(255, display));
    if (isMonochrome1) {
      display = 255 - display;
    }
    const idx = i * 4;
    rgbaData[idx] = rgbaData[idx + 1] = rgbaData[idx + 2] = display;
    rgbaData[idx + 3] = 255;
  }

  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = columns;
  sourceCanvas.height = rows;
  const sourceCtx = sourceCanvas.getContext("2d");
  if (!sourceCtx) {
    throw new Error("Failed to create source canvas");
  }

  sourceCtx.putImageData(new ImageData(rgbaData, columns, rows), 0, 0);
  return sourceCanvas;
};

// Helper to format DICOM DA (YYYYMMDD) to readable date
const formatDicomDate = (dateStr: string) => {
  if (!dateStr || dateStr.length !== 8) return dateStr;
  const year = dateStr.substring(0, 4);
  const month = dateStr.substring(4, 6);
  const day = dateStr.substring(6, 8);
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  return `${months[parseInt(month) - 1]} ${day}, ${year}`;
};

const parseDicomDate = (dateStr?: string | null): Date | null => {
  if (!dateStr || dateStr.length !== 8) return null;
  const year = Number.parseInt(dateStr.substring(0, 4), 10);
  const month = Number.parseInt(dateStr.substring(4, 6), 10);
  const day = Number.parseInt(dateStr.substring(6, 8), 10);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return null;
  }
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? null : date;
};

const formatPatientAge = (
  dobStr?: string | null,
  referenceDateStr?: string | null,
  explicitAge?: string | number | null,
): string | null => {
  if (explicitAge !== undefined && explicitAge !== null) {
    const ageText = String(explicitAge).trim();
    if (ageText) return ageText;
  }

  const dob = parseDicomDate(dobStr);
  if (!dob) return null;
  const referenceDate = parseDicomDate(referenceDateStr) ?? new Date();
  if (referenceDate.getTime() < dob.getTime()) return null;

  let age = referenceDate.getFullYear() - dob.getFullYear();
  const monthDiff = referenceDate.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && referenceDate.getDate() < dob.getDate())) {
    age -= 1;
  }
  if (age < 0) return null;
  return `${age}Y`;
};

const STACK_GEOMETRY_TOLERANCE = 0.001;

const hasFiniteNumberArray = (
  values: number[] | undefined,
  expectedLength: number,
): values is number[] =>
  Array.isArray(values) &&
  values.length === expectedLength &&
  values.every((value) => Number.isFinite(value));

const calculateSliceNormal = (
  orientation: number[],
): [number, number, number] => [
    orientation[1] * orientation[5] - orientation[2] * orientation[4],
    orientation[2] * orientation[3] - orientation[0] * orientation[5],
    orientation[0] * orientation[4] - orientation[1] * orientation[3],
  ];

const projectOntoNormal = (
  position: number[],
  normal: [number, number, number],
): number =>
  position[0] * normal[0] + position[1] * normal[1] + position[2] * normal[2];

const orientationsMatch = (left: number[], right: number[]): boolean =>
  left.every(
    (value, index) =>
      Math.abs(value - right[index]) <= STACK_GEOMETRY_TOLERANCE,
  );

const sortInstancesForDisplay = (instances: Instance[]): Instance[] => {
  const fallbackSorted = [...instances].sort(
    (left, right) =>
      left.sort_key - right.sort_key ||
      left.instance_uid.localeCompare(right.instance_uid),
  );

  const reference = fallbackSorted.find(
    (instance) =>
      hasFiniteNumberArray(instance.image_position_patient, 3) &&
      hasFiniteNumberArray(instance.image_orientation_patient, 6),
  );

  if (!reference) {
    return fallbackSorted;
  }

  const referenceOrientation = reference.image_orientation_patient;
  const canUseGeometrySort = fallbackSorted.every(
    (instance) =>
      hasFiniteNumberArray(instance.image_position_patient, 3) &&
      hasFiniteNumberArray(instance.image_orientation_patient, 6) &&
      orientationsMatch(instance.image_orientation_patient, referenceOrientation),
  );

  if (!canUseGeometrySort) {
    return fallbackSorted;
  }

  const normal = calculateSliceNormal(referenceOrientation);

  return [...fallbackSorted].sort((left, right) => {
    const projectionDelta =
      projectOntoNormal(left.image_position_patient, normal) -
      projectOntoNormal(right.image_position_patient, normal);

    if (Math.abs(projectionDelta) > STACK_GEOMETRY_TOLERANCE) {
      return projectionDelta;
    }

    return (
      left.sort_key - right.sort_key ||
      left.instance_uid.localeCompare(right.instance_uid)
    );
  });
};

const buildNearbyPrefetchQueue = (
  instances: Instance[],
  currentIndex: number,
  maxCount: number,
): Instance[] => {
  const queue: Instance[] = [];
  const seen = new Set<string>();

  for (
    let offset = 1;
    offset < instances.length && queue.length < maxCount;
    offset++
  ) {
    const forwardIndex = currentIndex + offset;
    if (forwardIndex < instances.length) {
      const forward = instances[forwardIndex];
      if (!seen.has(forward.instance_uid)) {
        seen.add(forward.instance_uid);
        queue.push(forward);
      }
    }

    if (queue.length >= maxCount) {
      break;
    }

    const backwardIndex = currentIndex - offset;
    if (backwardIndex >= 0) {
      const backward = instances[backwardIndex];
      if (!seen.has(backward.instance_uid)) {
        seen.add(backward.instance_uid);
        queue.push(backward);
      }
    }
  }

  return queue;
};

const buildSeriesPrefetchQueue = (
  instances: Instance[],
  currentIndex: number,
  prioritizedCount: number,
): Instance[] => {
  const queue = buildNearbyPrefetchQueue(
    instances,
    currentIndex,
    prioritizedCount,
  );
  const seen = new Set(queue.map((instance) => instance.instance_uid));

  instances.forEach((instance, index) => {
    if (index === currentIndex || seen.has(instance.instance_uid)) {
      return;
    }
    seen.add(instance.instance_uid);
    queue.push(instance);
  });

  return queue;
};

// Helper to format DICOM TM (HHMMSS.FFFFFF) to readable time
const formatDicomTime = (timeStr: string) => {
  if (!timeStr || timeStr.length < 6) return timeStr;
  const hour = timeStr.substring(0, 2);
  const min = timeStr.substring(2, 4);
  const sec = timeStr.substring(4, 6);
  return `${hour}:${min}:${sec}`;
};

// Calculate angle between two vectors (3-point angle)
const calculateAngle = (
  p1: { x: number; y: number },
  vertex: { x: number; y: number },
  p2: { x: number; y: number },
): number => {
  const vec1 = { x: p1.x - vertex.x, y: p1.y - vertex.y };
  const vec2 = { x: p2.x - vertex.x, y: p2.y - vertex.y };
  const dot = vec1.x * vec2.x + vec1.y * vec2.y;
  const cross = vec1.x * vec2.y - vec1.y * vec2.x;
  const angleRad = Math.atan2(Math.abs(cross), dot);
  return (angleRad * 180) / Math.PI;
};

// Calculate Cobb's angle between two lines
const calculateCobbsAngle = (
  line1Start: { x: number; y: number },
  line1End: { x: number; y: number },
  line2Start: { x: number; y: number },
  line2End: { x: number; y: number },
): number => {
  const vec1 = { x: line1End.x - line1Start.x, y: line1End.y - line1Start.y };
  const vec2 = { x: line2End.x - line2Start.x, y: line2End.y - line2Start.y };

  const len1 = Math.sqrt(vec1.x * vec1.x + vec1.y * vec1.y);
  const len2 = Math.sqrt(vec2.x * vec2.x + vec2.y * vec2.y);

  if (len1 === 0 || len2 === 0) return 0;

  const dot = (vec1.x * vec2.x + vec1.y * vec2.y) / (len1 * len2);
  const angleRad = Math.acos(Math.max(-1, Math.min(1, dot)));
  let angleDeg = (angleRad * 180) / Math.PI;

  // Return acute angle
  if (angleDeg > 90) angleDeg = 180 - angleDeg;
  return angleDeg;
};

// Point-in-polygon test using ray casting
const pointInPolygon = (
  point: { x: number; y: number },
  polygon: { x: number; y: number }[],
): boolean => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x,
      yi = polygon[i].y;
    const xj = polygon[j].x,
      yj = polygon[j].y;
    if (
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi) + xi
    ) {
      inside = !inside;
    }
  }
  return inside;
};

// Distance from point to line segment
const distanceToLineSegment = (
  point: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
): number => {
  const A = point.x - p1.x;
  const B = point.y - p1.y;
  const C = p2.x - p1.x;
  const D = p2.y - p1.y;

  const dot = A * C + B * D;
  const lenSq = C * C + D * D;
  const param = lenSq !== 0 ? dot / lenSq : -1;

  let xx, yy;
  if (param < 0) {
    xx = p1.x;
    yy = p1.y;
  } else if (param > 1) {
    xx = p2.x;
    yy = p2.y;
  } else {
    xx = p1.x + param * C;
    yy = p1.y + param * D;
  }

  const dx = point.x - xx;
  const dy = point.y - yy;
  return Math.sqrt(dx * dx + dy * dy);
};

const TEXT_RESIZE_HANDLE = -101;
const TEXT_DELETE_HANDLE = -102;
const MIN_TEXT_SIZE = 8;
const MAX_TEXT_SIZE = 96;
const CERVICAL_LABELS = ["C1", "C2", "C3", "C4", "C5", "C6", "C7"] as const;
const THORACIC_LABELS = [
  "T1",
  "T2",
  "T3",
  "T4",
  "T5",
  "T6",
  "T7",
  "T8",
  "T9",
  "T10",
  "T11",
  "T12",
] as const;
const LUMBAR_LABELS = ["L1", "L2", "L3", "L4", "L5"] as const;

export function DicomViewer({
  instances,
  seriesId = null,
  defaultScale = 1.8,
  className = "",
  paneIndex,
  isActive = false,
  scoutLines,
  onImageIndexChange,
  controlledIndex,
  paneViewTransform,
  onPaneViewTransformChange,
  isPaneFullscreen,
  onTogglePaneFullscreen,
}: DicomViewerProps) {
  const {
    caseData,
    currentImageIndex: globalCurrentImageIndex,
    setCurrentImageIndex: setGlobalImageIndex,
    activeTool,
    viewTransform: globalViewTransform,
    setViewTransform: setGlobalViewTransform,
    annotations,
    setAnnotations,
    selectedAnnotationId,
    setSelectedAnnotationId,
    deleteSelectedAnnotation,
    deleteAnnotationById,
    saveToHistory,
    isFullscreen: globalIsFullscreen,
    toggleFullscreen: toggleGlobalFullscreen,
    showOverlays,
    setSeriesLoadProgress,
    markSeriesAsDownloaded,
    stackSpeed,
    setActiveTool,
    undo,
    canUndo,
    mouseBindings,
    assignToolToButton,
  } = useViewerContext();
  const viewTransform = paneViewTransform ?? globalViewTransform;
  const setViewTransform =
    onPaneViewTransformChange ?? setGlobalViewTransform;
  const isFullscreen = Boolean(isPaneFullscreen || globalIsFullscreen);
  const patientAge = formatPatientAge(
    caseData?.patient?.dob || caseData?.patient?.date_of_birth,
    caseData?.case_date,
    caseData?.patient?.age,
  );

  const API_BASE_URL =
    import.meta.env.VITE_API_BASE_URL || "http://localhost:8080";
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [isImageLoading, setIsImageLoading] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [hasUserScrolled, setHasUserScrolled] = useState(false);
  const isControlled = controlledIndex !== undefined;
  const [prefetchProgress, setPrefetchProgress] = useState<{
    fetched: number;
    total: number;
  } | null>(null);

  // Text annotation input state
  const [textInputVisible, setTextInputVisible] = useState(false);
  const [textInputValue, setTextInputValue] = useState("");
  const [textInputPosition, setTextInputPosition] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [textInputScreenPos, setTextInputScreenPos] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const textInputRef = useRef<HTMLInputElement>(null);
  const [spineLabelingModalOpen, setSpineLabelingModalOpen] = useState(false);
  const [spineStartLabel, setSpineStartLabel] = useState<string>("C1");
  const [spineDirection, setSpineDirection] = useState<"Descend" | "Ascend">(
    "Descend",
  );
  const [spineIncludeL6, setSpineIncludeL6] = useState(false);
  const [spineSessionActive, setSpineSessionActive] = useState(false);
  const [spineNextLabelIndex, setSpineNextLabelIndex] = useState<number | null>(
    null,
  );
  const [spineInitialLabelIndex, setSpineInitialLabelIndex] = useState<
    number | null
  >(null);

  const spineLabelSequence = useMemo(() => {
    const lumbarAndSacral = spineIncludeL6
      ? [...LUMBAR_LABELS, "L6", "S1"]
      : [...LUMBAR_LABELS, "S1"];
    return [...CERVICAL_LABELS, ...THORACIC_LABELS, ...lumbarAndSacral];
  }, [spineIncludeL6]);

  const spineLabelRows = useMemo(() => {
    const sacralRow = spineIncludeL6 ? ["L6", "S1"] : ["S1"];
    return [
      [...CERVICAL_LABELS],
      THORACIC_LABELS.slice(0, 7),
      THORACIC_LABELS.slice(7),
      [...LUMBAR_LABELS],
      sacralRow,
    ];
  }, [spineIncludeL6]);

  const nextSpineLabel = useMemo(() => {
    if (spineNextLabelIndex === null) return null;
    return spineLabelSequence[spineNextLabelIndex] ?? null;
  }, [spineLabelSequence, spineNextLabelIndex]);

  const canStartSpineLabeling = useMemo(
    () => spineLabelSequence.includes(spineStartLabel),
    [spineLabelSequence, spineStartLabel],
  );

  const spinePanelVisible = activeTool === "SpineLabeling" && !spineLabelingModalOpen;

  const toggleFullscreen = useCallback(() => {
    const isDocumentFullscreen = !!document.fullscreenElement;

    // In multi-pane mode, first focus this pane before entering browser fullscreen.
    if (!isDocumentFullscreen) {
      if (onTogglePaneFullscreen && !isPaneFullscreen) {
        onTogglePaneFullscreen();
      }
      toggleGlobalFullscreen();
      return;
    }

    toggleGlobalFullscreen();

    // If this pane was expanded for fullscreen, restore grid on exit.
    if (onTogglePaneFullscreen && isPaneFullscreen) {
      onTogglePaneFullscreen();
    }
  }, [
    isPaneFullscreen,
    onTogglePaneFullscreen,
    toggleGlobalFullscreen,
  ]);

  useEffect(() => {
    if (spineLabelSequence.includes(spineStartLabel)) return;
    setSpineStartLabel("C1");
  }, [spineLabelSequence, spineStartLabel]);

  useEffect(() => {
    if (activeTool === "SpineLabeling") {
      setSpineLabelingModalOpen(true);
      setSpineSessionActive(false);
      setSpineNextLabelIndex(null);
      setSpineInitialLabelIndex(null);
      setSelectedAnnotationId(null);
      return;
    }

    setSpineLabelingModalOpen(false);
    setSpineSessionActive(false);
    setSpineNextLabelIndex(null);
    setSpineInitialLabelIndex(null);
  }, [activeTool, setSelectedAnnotationId]);

  const startSpineLabeling = useCallback(() => {
    const startIndex = spineLabelSequence.indexOf(spineStartLabel);
    if (startIndex < 0) return;
    setSpineInitialLabelIndex(startIndex);
    setSpineNextLabelIndex(startIndex);
    setSpineSessionActive(true);
    setSpineLabelingModalOpen(false);
  }, [spineLabelSequence, spineStartLabel]);

  const resetSpineToolState = useCallback(() => {
    setSpineSessionActive(false);
    setSpineLabelingModalOpen(false);
    setSpineInitialLabelIndex(null);
    setSpineNextLabelIndex(null);
    setActiveTool("Stack");
  }, [setActiveTool]);

  // Only standalone uncontrolled viewers should drive the legacy global index.
  // Controlled viewers already report their index upstream, and writing back here
  // creates feedback loops when multiple viewers are mounted without a paneIndex.
  useEffect(() => {
    if (
      !isControlled &&
      paneIndex === undefined &&
      globalCurrentImageIndex !== currentImageIndex
    ) {
      setGlobalImageIndex(currentImageIndex);
    }
  }, [
    currentImageIndex
  ]);

  // Notify parent of image index changes (for scout line tracking)
  useEffect(() => {
    onImageIndexChange?.(currentImageIndex);
  }, [currentImageIndex, onImageIndexChange]);

  // Focus text input when it becomes visible
  useEffect(() => {
    if (textInputVisible && textInputRef.current) {
      const timer = setTimeout(() => {
        textInputRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [textInputVisible]);

  // Ref to store the current decoded bitmap for rendering
  const currentBitmap = useRef<HTMLCanvasElement | null>(null);
  const lastAutoFitScaleRef = useRef<number | null>(null);
  const lastSeriesIdRef = useRef<string | null>(null);

  // Store raw pixel data and DICOM metadata for W/L adjustment and HU calculations
  const rawPixelDataRef = useRef<DicomPixelData | null>(null);
  const dicomMetaRef = useRef<{
    rows: number;
    columns: number;
    slope: number;
    intercept: number;
    defaultWinCenter: number;
    defaultWinWidth: number;
    isMonochrome1: boolean;
  } | null>(null);

  // Mouse interaction state
  const isDragging = useRef(false);
  const lastMousePos = useRef({ x: 0, y: 0 });
  const lastImagePos = useRef({ x: 0, y: 0 });
  const activeMouseButtonRef = useRef<MouseButton | null>(null);
  const interactionToolRef = useRef<ViewerTool | null>(null);
  const suppressContextMenuRef = useRef(false);
  const currentAnnotation = useRef<Annotation | null>(null);
  const accumulatedStackDelta = useRef(0);
  const draggedHandleIndex = useRef<number | null>(null);
  const isModifyingAnnotation = useRef(false);
  const isDraggingWholeAnnotation = useRef(false);

  // For multi-click tools (Angle, CobbsAngle)
  const angleClickCount = useRef(0);

  // For smooth rotation
  const pendingRotation = useRef(0);
  const rotationAnimationFrame = useRef<number | null>(null);
  const freeRotateLastAngle = useRef<number | null>(null);

  // Prefetch state (cache is now global singleton)
  const prefetchResetTimeoutRef = useRef<number | null>(null);
  const prefetchSessionIdRef = useRef(0);
  const prefetchSeriesKeyRef = useRef<string | null>(null);

  // Cache for decoded pixel data to avoid re-parsing DICOM on every scroll
  const decodedPixelCache = useRef(sharedDecodedPixelCache);

  // Wheel scroll throttling refs
  const wheelAccumulator = useRef(0);
  const wheelRAF = useRef<number | null>(null);
  const renderFrameRef = useRef<number | null>(null);
  const transformUpdateFrameRef = useRef<number | null>(null);
  const pendingTransformUpdaterRef = useRef<
    ((prev: ViewTransform) => ViewTransform) | null
  >(null);

  // Memoize sorted instances
  const sortedInstances = useMemo(() => sortInstancesForDisplay(instances), [instances]);
  const totalImages = sortedInstances.length;
  const seriesModality = (sortedInstances[0]?.modality || "").toUpperCase();
  const stackScrollbarTrackRef = useRef<HTMLDivElement | null>(null);
  const stackScrollbarDragCleanupRef = useRef<(() => void) | null>(null);
  const stackScrollbarRatio =
    totalImages > 1 ? currentImageIndex / (totalImages - 1) : 0;
  const stackScrollbarFillPercent = stackScrollbarRatio * 100;

  const setImageIndexFromScrollbarClientY = useCallback(
    (clientY: number) => {
      const track = stackScrollbarTrackRef.current;
      if (!track || totalImages <= 1) return;

      const rect = track.getBoundingClientRect();
      const clampedY = Math.min(Math.max(clientY, rect.top), rect.bottom);
      const relativeY = clampedY - rect.top;
      const ratio = rect.height > 0 ? relativeY / rect.height : 0;
      const nextIndex = Math.round(ratio * (totalImages - 1));

      wheelAccumulator.current = 0;
      accumulatedStackDelta.current = 0;
      setHasUserScrolled(true);
      setCurrentImageIndex(nextIndex);
    },
    [totalImages],
  );

  useEffect(() => {
    setCurrentImageIndex(0);
    setHasUserScrolled(false);
    wheelAccumulator.current = 0;
    accumulatedStackDelta.current = 0;
  }, [seriesId]);

  useEffect(() => {
    if (!isControlled) return;
    const nextIndex = Math.max(
      0,
      Math.min(controlledIndex, Math.max(0, totalImages - 1)),
    );
    if (nextIndex > 0) {
      setHasUserScrolled(true);
    }
    setCurrentImageIndex((prev) => (prev === nextIndex ? prev : nextIndex));
  }, [controlledIndex, isControlled, totalImages]);

  useEffect(() => {
    if (totalImages === 0) {
      setCurrentImageIndex(0);
      return;
    }

    setCurrentImageIndex((prev) => Math.min(prev, totalImages - 1));
  }, [totalImages]);

  useEffect(() => {
    prefetchSessionIdRef.current += 1;
    prefetchSeriesKeyRef.current = null;
    setPrefetchProgress(null);
    setSeriesLoadProgress(null);
    if (prefetchResetTimeoutRef.current !== null) {
      window.clearTimeout(prefetchResetTimeoutRef.current);
      prefetchResetTimeoutRef.current = null;
    }
  }, [seriesId, totalImages, setSeriesLoadProgress]);

  useEffect(
    () => () => {
      stackScrollbarDragCleanupRef.current?.();
      if (prefetchResetTimeoutRef.current !== null) {
        window.clearTimeout(prefetchResetTimeoutRef.current);
      }
    },
    [],
  );

  const screenToImage = useCallback(
    (screenX: number, screenY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };

      const rect = canvas.getBoundingClientRect();
      let x = screenX - rect.left - canvas.width / 2;
      let y = screenY - rect.top - canvas.height / 2;

      x -= viewTransform.x;
      y -= viewTransform.y;
      x /= viewTransform.scale;
      y /= viewTransform.scale;

      const angle = (-viewTransform.rotation * Math.PI) / 180;
      const rx = x * Math.cos(angle) - y * Math.sin(angle);
      const ry = x * Math.sin(angle) + y * Math.cos(angle);
      x = rx;
      y = ry;

      if (viewTransform.flipH) x = -x;
      if (viewTransform.flipV) y = -y;

      return { x, y };
    },
    [viewTransform],
  );

  const getPointerAngleFromCenter = useCallback(
    (screenX: number, screenY: number): number => {
      const canvas = canvasRef.current;
      if (!canvas) return 0;

      const rect = canvas.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2 + viewTransform.x;
      const centerY = rect.top + rect.height / 2 + viewTransform.y;
      const angleRad = Math.atan2(screenY - centerY, screenX - centerX);
      return (angleRad * 180) / Math.PI;
    },
    [viewTransform.x, viewTransform.y],
  );

  const viewerCursorClass = useMemo(() => {
    if (activeTool === "FreeRotate") return "cursor-grab";
    if (activeTool === "Pan") return "cursor-move";
    if (activeTool === "Stack") return "cursor-ns-resize";
    if (activeTool === "Zoom") return "cursor-zoom-in";
    return "cursor-crosshair";
  }, [activeTool]);

  const getTextInteractionGeometry = useCallback(
    (ann: Annotation) => {
      if (ann.type !== "Text" || ann.points.length !== 1) return null;
      const anchor = ann.points[0];
      const text = ann.text || "Text";
      const textSize = ann.textSize || 18;
      const fontSize = textSize / viewTransform.scale;
      const textWidth = Math.max(
        (24 / viewTransform.scale),
        text.length * fontSize * 0.58,
      );
      const ascent = fontSize * 0.82;
      const descent = fontSize * 0.28;
      const textPadding = 4 / viewTransform.scale;

      const left = anchor.x - textPadding;
      const top = anchor.y - ascent - textPadding;
      const right = anchor.x + textWidth + textPadding;
      const bottom = anchor.y + descent + textPadding;

      const deleteRadius = 7 / viewTransform.scale;
      const deleteCenter = {
        x: right + deleteRadius * 0.9,
        y: top - deleteRadius * 0.5,
      };

      const resizeHalf = 5 / viewTransform.scale;
      const resizeCenter = {
        x: right + resizeHalf * 0.8,
        y: bottom + resizeHalf * 0.8,
      };

      return {
        left,
        top,
        right,
        bottom,
        deleteCenter,
        deleteRadius,
        resizeCenter,
        resizeHalf,
      };
    },
    [viewTransform.scale],
  );

  // Check if a point is within image bounds
  const isPointInImageBounds = useCallback(
    (point: { x: number; y: number }): boolean => {
      if (!dicomMetaRef.current) return true;
      const { rows, columns } = dicomMetaRef.current;
      const halfWidth = columns / 2;
      const halfHeight = rows / 2;
      return (
        point.x >= -halfWidth &&
        point.x <= halfWidth &&
        point.y >= -halfHeight &&
        point.y <= halfHeight
      );
    },
    [],
  );

  // Check if any annotation point is outside image bounds
  const isAnnotationOutsideBounds = useCallback(
    (ann: Annotation): boolean => {
      return ann.points.some((p) => !isPointInImageBounds(p));
    },
    [isPointInImageBounds],
  );

  // Calculate HU statistics for a region
  const calculateHUStats = useCallback(
    (
      pixelIndices: number[],
      pixelSpacing: number[] | undefined,
    ): HUStats | undefined => {
      if (
        !rawPixelDataRef.current ||
        !dicomMetaRef.current ||
        pixelIndices.length === 0
      ) {
        return undefined;
      }

      const { slope, intercept } = dicomMetaRef.current;
      const pixelData = rawPixelDataRef.current;

      let sum = 0;
      let min = Infinity;
      let max = -Infinity;

      for (const idx of pixelIndices) {
        if (idx >= 0 && idx < pixelData.length) {
          const hu = pixelData[idx] * slope + intercept;
          sum += hu;
          if (hu < min) min = hu;
          if (hu > max) max = hu;
        }
      }

      const mean = sum / pixelIndices.length;
      const psX = pixelSpacing?.[0] ?? 1;
      const psY = pixelSpacing?.[1] ?? 1;
      const area = pixelIndices.length * psX * psY;

      return {
        mean: Math.round(mean * 100) / 100,
        min: Math.round(min * 100) / 100,
        max: Math.round(max * 100) / 100,
        area: Math.round(area * 100) / 100,
      };
    },
    [],
  );

  // Get pixel indices inside an ellipse
  const getPixelsInEllipse = useCallback(
    (p1: { x: number; y: number }, p2: { x: number; y: number }): number[] => {
      if (!dicomMetaRef.current) return [];
      const { rows, columns } = dicomMetaRef.current;

      const centerX = (p1.x + p2.x) / 2;
      const centerY = (p1.y + p2.y) / 2;
      const radiusX = Math.abs(p2.x - p1.x) / 2;
      const radiusY = Math.abs(p2.y - p1.y) / 2;

      if (radiusX === 0 || radiusY === 0) return [];

      const indices: number[] = [];
      const halfWidth = columns / 2;
      const halfHeight = rows / 2;

      const minX = Math.max(0, Math.floor(centerX - radiusX + halfWidth));
      const maxX = Math.min(
        columns - 1,
        Math.ceil(centerX + radiusX + halfWidth),
      );
      const minY = Math.max(0, Math.floor(centerY - radiusY + halfHeight));
      const maxY = Math.min(
        rows - 1,
        Math.ceil(centerY + radiusY + halfHeight),
      );

      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const imgX = x - halfWidth;
          const imgY = y - halfHeight;
          const dx = (imgX - centerX) / radiusX;
          const dy = (imgY - centerY) / radiusY;
          if (dx * dx + dy * dy <= 1) {
            indices.push(y * columns + x);
          }
        }
      }
      return indices;
    },
    [],
  );

  // Get HU value at a single point
  const getHUAtPoint = useCallback(
    (point: { x: number; y: number }): number | null => {
      if (!rawPixelDataRef.current || !dicomMetaRef.current) return null;

      const { rows, columns, slope, intercept } = dicomMetaRef.current;
      const halfWidth = columns / 2;
      const halfHeight = rows / 2;

      const pixelX = Math.round(point.x + halfWidth);
      const pixelY = Math.round(point.y + halfHeight);

      if (pixelX < 0 || pixelX >= columns || pixelY < 0 || pixelY >= rows) {
        return null;
      }

      const pixelIndex = pixelY * columns + pixelX;
      const rawValue = rawPixelDataRef.current[pixelIndex];
      const huValue = rawValue * slope + intercept;

      return Math.round(huValue);
    },
    [],
  );

  // Get pixel indices inside a rectangle
  const getPixelsInRectangle = useCallback(
    (p1: { x: number; y: number }, p2: { x: number; y: number }): number[] => {
      if (!dicomMetaRef.current) return [];
      const { rows, columns } = dicomMetaRef.current;

      const halfWidth = columns / 2;
      const halfHeight = rows / 2;

      const minX = Math.max(0, Math.floor(Math.min(p1.x, p2.x) + halfWidth));
      const maxX = Math.min(
        columns - 1,
        Math.ceil(Math.max(p1.x, p2.x) + halfWidth),
      );
      const minY = Math.max(0, Math.floor(Math.min(p1.y, p2.y) + halfHeight));
      const maxY = Math.min(
        rows - 1,
        Math.ceil(Math.max(p1.y, p2.y) + halfHeight),
      );

      const indices: number[] = [];
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          indices.push(y * columns + x);
        }
      }
      return indices;
    },
    [],
  );

  // Get pixel indices inside a freehand polygon
  const getPixelsInFreehand = useCallback(
    (points: { x: number; y: number }[]): number[] => {
      if (!dicomMetaRef.current || points.length < 3) return [];
      const { rows, columns } = dicomMetaRef.current;

      const halfWidth = columns / 2;
      const halfHeight = rows / 2;

      // Find bounding box
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      for (const p of points) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }

      const pixMinX = Math.max(0, Math.floor(minX + halfWidth));
      const pixMaxX = Math.min(columns - 1, Math.ceil(maxX + halfWidth));
      const pixMinY = Math.max(0, Math.floor(minY + halfHeight));
      const pixMaxY = Math.min(rows - 1, Math.ceil(maxY + halfHeight));

      const indices: number[] = [];
      for (let y = pixMinY; y <= pixMaxY; y++) {
        for (let x = pixMinX; x <= pixMaxX; x++) {
          const imgX = x - halfWidth;
          const imgY = y - halfHeight;
          if (pointInPolygon({ x: imgX, y: imgY }, points)) {
            indices.push(y * columns + x);
          }
        }
      }
      return indices;
    },
    [],
  );

  // Calculate perimeter for freehand shape
  const calculatePerimeter = useCallback(
    (
      points: { x: number; y: number }[],
      pixelSpacing: number[] | undefined,
    ): number => {
      if (points.length < 2) return 0;
      const psX = pixelSpacing?.[0] ?? 1;
      const psY = pixelSpacing?.[1] ?? 1;

      let perimeter = 0;
      for (let i = 0; i < points.length; i++) {
        const p1 = points[i];
        const p2 = points[(i + 1) % points.length];
        const dx = (p2.x - p1.x) * psX;
        const dy = (p2.y - p1.y) * psY;
        perimeter += Math.sqrt(dx * dx + dy * dy);
      }
      return Math.round(perimeter * 100) / 100;
    },
    [],
  );

  // Hit test for annotation selection
  const hitTestAnnotation = useCallback(
    (
      point: { x: number; y: number },
      ann: Annotation,
      threshold: number = 10,
    ): { hit: boolean; handleIndex: number | null } => {
      if (ann.type === "Text") {
        const textGeometry = getTextInteractionGeometry(ann);
        if (!textGeometry) return { hit: false, handleIndex: null };

        if (ann.id === selectedAnnotationId) {
          const deleteDist = Math.hypot(
            point.x - textGeometry.deleteCenter.x,
            point.y - textGeometry.deleteCenter.y,
          );
          if (deleteDist <= textGeometry.deleteRadius * 1.2) {
            return { hit: true, handleIndex: TEXT_DELETE_HANDLE };
          }

          if (
            Math.abs(point.x - textGeometry.resizeCenter.x) <=
            textGeometry.resizeHalf * 1.4 &&
            Math.abs(point.y - textGeometry.resizeCenter.y) <=
            textGeometry.resizeHalf * 1.4
          ) {
            return { hit: true, handleIndex: TEXT_RESIZE_HANDLE };
          }
        }

        if (
          point.x >= textGeometry.left &&
          point.x <= textGeometry.right &&
          point.y >= textGeometry.top &&
          point.y <= textGeometry.bottom
        ) {
          return { hit: true, handleIndex: null };
        }

        const distToAnchor = Math.hypot(
          point.x - ann.points[0].x,
          point.y - ann.points[0].y,
        );
        return { hit: distToAnchor <= threshold * 2, handleIndex: null };
      }

      // First check handles
      for (let i = 0; i < ann.points.length; i++) {
        const p = ann.points[i];
        const dist = Math.sqrt(
          Math.pow(point.x - p.x, 2) + Math.pow(point.y - p.y, 2),
        );
        if (dist <= threshold) {
          return { hit: true, handleIndex: i };
        }
      }

      // Then check the shape itself
      switch (ann.type) {
        case "Length":
          if (ann.points.length === 2) {
            const dist = distanceToLineSegment(
              point,
              ann.points[0],
              ann.points[1],
            );
            return { hit: dist <= threshold, handleIndex: null };
          }
          break;

        case "Angle":
          if (ann.points.length === 3) {
            const dist1 = distanceToLineSegment(
              point,
              ann.points[0],
              ann.points[1],
            );
            const dist2 = distanceToLineSegment(
              point,
              ann.points[1],
              ann.points[2],
            );
            return {
              hit: Math.min(dist1, dist2) <= threshold,
              handleIndex: null,
            };
          }
          break;

        case "CobbsAngle":
          if (ann.points.length === 4) {
            const dist1 = distanceToLineSegment(
              point,
              ann.points[0],
              ann.points[1],
            );
            const dist2 = distanceToLineSegment(
              point,
              ann.points[2],
              ann.points[3],
            );
            return {
              hit: Math.min(dist1, dist2) <= threshold,
              handleIndex: null,
            };
          }
          break;

        case "Rectangle":
          if (ann.points.length === 2) {
            const p1 = ann.points[0];
            const p2 = ann.points[1];
            const dist1 = distanceToLineSegment(point, p1, {
              x: p2.x,
              y: p1.y,
            });
            const dist2 = distanceToLineSegment(
              point,
              { x: p2.x, y: p1.y },
              p2,
            );
            const dist3 = distanceToLineSegment(point, p2, {
              x: p1.x,
              y: p2.y,
            });
            const dist4 = distanceToLineSegment(
              point,
              { x: p1.x, y: p2.y },
              p1,
            );
            return {
              hit: Math.min(dist1, dist2, dist3, dist4) <= threshold,
              handleIndex: null,
            };
          }
          break;

        case "Ellipse":
          if (ann.points.length === 2) {
            const p1 = ann.points[0];
            const p2 = ann.points[1];
            const centerX = (p1.x + p2.x) / 2;
            const centerY = (p1.y + p2.y) / 2;
            const radiusX = Math.abs(p2.x - p1.x) / 2;
            const radiusY = Math.abs(p2.y - p1.y) / 2;
            if (radiusX > 0 && radiusY > 0) {
              const dx = (point.x - centerX) / radiusX;
              const dy = (point.y - centerY) / radiusY;
              const dist =
                Math.abs(Math.sqrt(dx * dx + dy * dy) - 1) *
                Math.min(radiusX, radiusY);
              return { hit: dist <= threshold, handleIndex: null };
            }
          }
          break;

        case "Freehand":
          for (let i = 0; i < ann.points.length - 1; i++) {
            const dist = distanceToLineSegment(
              point,
              ann.points[i],
              ann.points[i + 1],
            );
            if (dist <= threshold) {
              return { hit: true, handleIndex: null };
            }
          }
          break;

        case "HU":
          if (ann.points.length === 1) {
            const dist = Math.sqrt(
              Math.pow(point.x - ann.points[0].x, 2) +
              Math.pow(point.y - ann.points[0].y, 2),
            );
            return { hit: dist <= threshold * 2, handleIndex: null };
          }
          break;
      }

      return { hit: false, handleIndex: null };
    },
    [getTextInteractionGeometry, selectedAnnotationId],
  );

  // Render annotations with selection support
  const renderAnnotations = useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const currentInstance = sortedInstances[currentImageIndex];
      const pixelSpacing = currentInstance?.pixel_spacing;

      // Filter annotations to only show those for the current slice
      const sliceAnnotations = annotations.filter(
        (ann) => ann.imageIndex === undefined || ann.imageIndex === currentImageIndex
      );

      const allAnnotations = [
        ...sliceAnnotations,
        ...(currentAnnotation.current ? [currentAnnotation.current] : []),
      ];

      allAnnotations.forEach((ann, annIndex) => {
        if (!ann || !ann.points || ann.points.length < 1) return;

        const isSelected = ann.id === selectedAnnotationId;
        const isSpineLabel = ann.sourceTool === "SpineLabeling";
        const baseColor =
          ann.type === "Text"
            ? isSpineLabel
              ? isSelected
                ? "#fde68a"
                : "#f59e0b"
              : isSelected
                ? "#93c5fd"
                : "#e2e8f0"
            : isSelected
              ? "#00bfff"
              : "#00ff00";

        ctx.strokeStyle = baseColor;
        ctx.fillStyle = baseColor;
        ctx.lineWidth = (isSelected ? 3 : 2) / viewTransform.scale;
        ctx.font = `${14 / viewTransform.scale}px sans-serif`;

        ctx.beginPath();

        if (ann.type === "Length") {
          if (ann.points.length >= 2) {
            ctx.moveTo(ann.points[0].x, ann.points[0].y);
            ctx.lineTo(ann.points[1].x, ann.points[1].y);
            ctx.stroke();

            // Calculate and display distance
            const dx = ann.points[1].x - ann.points[0].x;
            const dy = ann.points[1].y - ann.points[0].y;
            let distText = "";
            if (pixelSpacing && pixelSpacing.length === 2) {
              const distMm = Math.sqrt(
                Math.pow(dx * pixelSpacing[0], 2) +
                Math.pow(dy * pixelSpacing[1], 2),
              ).toFixed(2);
              distText = `${ann.index ?? annIndex + 1}: ${distMm} mm`;
            } else {
              const distPx = Math.sqrt(dx * dx + dy * dy).toFixed(2);
              distText = `${ann.index ?? annIndex + 1}: ${distPx} px`;
            }
            ctx.fillText(distText, ann.points[1].x + 5, ann.points[1].y + 5);
          }
        } else if (ann.type === "Freehand") {
          ctx.moveTo(ann.points[0].x, ann.points[0].y);
          ann.points.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
          // Close the path if we have enough points
          if (ann.points.length > 2) {
            ctx.closePath();
          }
          ctx.stroke();

          // Display HU stats if available
          if (ann.huStats && ann.points.length > 2) {
            const centerX =
              ann.points.reduce((sum, p) => sum + p.x, 0) / ann.points.length;
            const centerY =
              ann.points.reduce((sum, p) => sum + p.y, 0) / ann.points.length;
            const lineHeight = 16 / viewTransform.scale;
            ctx.fillText(
              `${ann.index ?? annIndex + 1}: Mean: ${ann.huStats.mean.toFixed(0)} HU`,
              centerX,
              centerY - lineHeight,
            );
            ctx.fillText(
              `Min: ${ann.huStats.min.toFixed(0)}, Max: ${ann.huStats.max.toFixed(0)} HU`,
              centerX,
              centerY,
            );
            ctx.fillText(
              `Area: ${ann.huStats.area.toFixed(1)} mm²`,
              centerX,
              centerY + lineHeight,
            );
            if (ann.huStats.perimeter !== undefined) {
              ctx.fillText(
                `Perim: ${ann.huStats.perimeter.toFixed(1)} mm`,
                centerX,
                centerY + lineHeight * 2,
              );
            }
          }
        } else if (ann.type === "Rectangle") {
          const p1 = ann.points[0];
          const p2 = ann.points[1] || p1;
          ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);

          // Display HU stats outside the shape (below bottom edge)
          if (ann.huStats) {
            const minX = Math.min(p1.x, p2.x);
            const maxY = Math.max(p1.y, p2.y);
            const lineHeight = 14 / viewTransform.scale;
            const padding = 8 / viewTransform.scale;
            ctx.fillText(
              `${ann.index ?? annIndex + 1}: Mean: ${ann.huStats.mean.toFixed(0)} HU`,
              minX,
              maxY + padding + lineHeight,
            );
            ctx.fillText(
              `Min: ${ann.huStats.min.toFixed(0)}, Max: ${ann.huStats.max.toFixed(0)} HU`,
              minX,
              maxY + padding + lineHeight * 2,
            );
            ctx.fillText(
              `Area: ${ann.huStats.area.toFixed(1)} mm²`,
              minX,
              maxY + padding + lineHeight * 3,
            );
          }
        } else if (ann.type === "Ellipse") {
          const p1 = ann.points[0];
          const p2 = ann.points[1] || p1;
          const centerX = (p1.x + p2.x) / 2;
          const centerY = (p1.y + p2.y) / 2;
          const radiusX = Math.abs(p2.x - p1.x) / 2;
          const radiusY = Math.abs(p2.y - p1.y) / 2;
          if (radiusX > 0 && radiusY > 0) {
            ctx.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, 2 * Math.PI);
            ctx.stroke();

            // Display HU stats outside the shape (below bottom edge)
            if (ann.huStats) {
              const minX = Math.min(p1.x, p2.x);
              const maxY = Math.max(p1.y, p2.y);
              const lineHeight = 14 / viewTransform.scale;
              const padding = 8 / viewTransform.scale;
              ctx.fillText(
                `${ann.index ?? annIndex + 1}: Mean: ${ann.huStats.mean.toFixed(0)} HU`,
                minX,
                maxY + padding + lineHeight,
              );
              ctx.fillText(
                `Min: ${ann.huStats.min.toFixed(0)}, Max: ${ann.huStats.max.toFixed(0)} HU`,
                minX,
                maxY + padding + lineHeight * 2,
              );
              ctx.fillText(
                `Area: ${ann.huStats.area.toFixed(1)} mm²`,
                minX,
                maxY + padding + lineHeight * 3,
              );
            }
          }
        } else if (ann.type === "Text") {
          // Draw text annotation with customizable size
          const baseFontSize = ann.textSize || 18;
          const fontSize = baseFontSize / viewTransform.scale;
          ctx.font = `600 ${fontSize}px "Helvetica Neue", Arial, sans-serif`;
          ctx.fillStyle = baseColor;
          // Draw text shadow/outline for better visibility
          ctx.strokeStyle = "rgba(0, 0, 0, 0.8)";
          ctx.lineWidth = 2 / viewTransform.scale;
          ctx.strokeText(ann.text || "Text", ann.points[0].x, ann.points[0].y);
          ctx.fillText(ann.text || "Text", ann.points[0].x, ann.points[0].y);
        } else if (ann.type === "HU") {
          // Draw HU point measurement
          const fontSize = 14 / viewTransform.scale;
          ctx.font = `bold ${fontSize}px Arial, sans-serif`;

          // Draw crosshair at point
          const crossSize = 8 / viewTransform.scale;
          ctx.strokeStyle = "#ffff00";
          ctx.lineWidth = 2 / viewTransform.scale;
          ctx.beginPath();
          ctx.moveTo(ann.points[0].x - crossSize, ann.points[0].y);
          ctx.lineTo(ann.points[0].x + crossSize, ann.points[0].y);
          ctx.moveTo(ann.points[0].x, ann.points[0].y - crossSize);
          ctx.lineTo(ann.points[0].x, ann.points[0].y + crossSize);
          ctx.stroke();

          // Draw HU value with background
          const huText = `${ann.index ?? annIndex + 1}: ${ann.huValue} HU`;
          ctx.fillStyle = "#ffff00";
          ctx.strokeStyle = "#000000";
          ctx.lineWidth = 3 / viewTransform.scale;
          ctx.strokeText(
            huText,
            ann.points[0].x + 12 / viewTransform.scale,
            ann.points[0].y + 5 / viewTransform.scale,
          );
          ctx.fillText(
            huText,
            ann.points[0].x + 12 / viewTransform.scale,
            ann.points[0].y + 5 / viewTransform.scale,
          );
        } else if (ann.type === "Angle") {
          if (ann.points.length >= 2) {
            // Draw first arm
            ctx.moveTo(ann.points[0].x, ann.points[0].y);
            ctx.lineTo(ann.points[1].x, ann.points[1].y);
            ctx.stroke();

            if (ann.points.length === 3) {
              // Draw second arm
              ctx.beginPath();
              ctx.moveTo(ann.points[1].x, ann.points[1].y);
              ctx.lineTo(ann.points[2].x, ann.points[2].y);
              ctx.stroke();

              // Draw arc
              const angle = calculateAngle(
                ann.points[0],
                ann.points[1],
                ann.points[2],
              );
              const vec1 = {
                x: ann.points[0].x - ann.points[1].x,
                y: ann.points[0].y - ann.points[1].y,
              };
              const vec2 = {
                x: ann.points[2].x - ann.points[1].x,
                y: ann.points[2].y - ann.points[1].y,
              };
              const startAngle = Math.atan2(vec1.y, vec1.x);
              const rawEndAngle = Math.atan2(vec2.y, vec2.x);
              let delta = rawEndAngle - startAngle;
              while (delta <= -Math.PI) delta += 2 * Math.PI;
              while (delta > Math.PI) delta -= 2 * Math.PI;
              const endAngle = startAngle + delta;
              const arcRadius = 25 / viewTransform.scale;

              // Vertex marker for better angle readability
              ctx.beginPath();
              ctx.fillStyle = baseColor;
              ctx.arc(
                ann.points[1].x,
                ann.points[1].y,
                3 / viewTransform.scale,
                0,
                2 * Math.PI,
              );
              ctx.fill();

              ctx.beginPath();
              ctx.arc(
                ann.points[1].x,
                ann.points[1].y,
                arcRadius,
                startAngle,
                endAngle,
                delta < 0,
              );
              ctx.stroke();

              // Display angle
              const midAngle = startAngle + delta / 2;
              const labelX =
                ann.points[1].x +
                (arcRadius + 15 / viewTransform.scale) * Math.cos(midAngle);
              const labelY =
                ann.points[1].y +
                (arcRadius + 15 / viewTransform.scale) * Math.sin(midAngle);
              ctx.fillText(
                `${ann.index ?? annIndex + 1}: ${angle.toFixed(1)}°`,
                labelX,
                labelY,
              );
            }
          }
        } else if (ann.type === "CobbsAngle") {
          if (ann.points.length >= 2) {
            // Draw first line
            ctx.moveTo(ann.points[0].x, ann.points[0].y);
            ctx.lineTo(ann.points[1].x, ann.points[1].y);
            ctx.stroke();

            if (ann.points.length >= 4) {
              // Draw second line
              ctx.beginPath();
              ctx.moveTo(ann.points[2].x, ann.points[2].y);
              ctx.lineTo(ann.points[3].x, ann.points[3].y);
              ctx.stroke();

              // Calculate and display Cobb's angle
              const cobbAngle = calculateCobbsAngle(
                ann.points[0],
                ann.points[1],
                ann.points[2],
                ann.points[3],
              );

              // Display near the midpoint of the second line
              const midX = (ann.points[2].x + ann.points[3].x) / 2;
              const midY = (ann.points[2].y + ann.points[3].y) / 2;
              ctx.fillStyle = "#ffff00";
              ctx.fillText(
                `${ann.index ?? annIndex + 1}: Cobb: ${cobbAngle.toFixed(1)}°`,
                midX + 10 / viewTransform.scale,
                midY,
              );
            }
          }
        }

        // Draw control handles for selected annotation
        if (isSelected) {
          if (ann.type === "Text") {
            const textGeometry = getTextInteractionGeometry(ann);
            if (textGeometry) {
              ctx.save();
              ctx.setLineDash([4 / viewTransform.scale, 3 / viewTransform.scale]);
              ctx.strokeStyle = "#93c5fd";
              ctx.lineWidth = 1.5 / viewTransform.scale;
              ctx.strokeRect(
                textGeometry.left,
                textGeometry.top,
                textGeometry.right - textGeometry.left,
                textGeometry.bottom - textGeometry.top,
              );
              ctx.restore();

              ctx.fillStyle = "#2563eb";
              ctx.strokeStyle = "#bfdbfe";
              ctx.lineWidth = 1.5 / viewTransform.scale;
              ctx.fillRect(
                textGeometry.resizeCenter.x - textGeometry.resizeHalf,
                textGeometry.resizeCenter.y - textGeometry.resizeHalf,
                textGeometry.resizeHalf * 2,
                textGeometry.resizeHalf * 2,
              );
              ctx.strokeRect(
                textGeometry.resizeCenter.x - textGeometry.resizeHalf,
                textGeometry.resizeCenter.y - textGeometry.resizeHalf,
                textGeometry.resizeHalf * 2,
                textGeometry.resizeHalf * 2,
              );

              ctx.beginPath();
              ctx.fillStyle = "#ef4444";
              ctx.arc(
                textGeometry.deleteCenter.x,
                textGeometry.deleteCenter.y,
                textGeometry.deleteRadius,
                0,
                2 * Math.PI,
              );
              ctx.fill();

              ctx.strokeStyle = "#ffffff";
              ctx.lineWidth = 1.8 / viewTransform.scale;
              const xSize = textGeometry.deleteRadius * 0.55;
              ctx.beginPath();
              ctx.moveTo(
                textGeometry.deleteCenter.x - xSize,
                textGeometry.deleteCenter.y - xSize,
              );
              ctx.lineTo(
                textGeometry.deleteCenter.x + xSize,
                textGeometry.deleteCenter.y + xSize,
              );
              ctx.moveTo(
                textGeometry.deleteCenter.x + xSize,
                textGeometry.deleteCenter.y - xSize,
              );
              ctx.lineTo(
                textGeometry.deleteCenter.x - xSize,
                textGeometry.deleteCenter.y + xSize,
              );
              ctx.stroke();
            }
          } else {
            const handleRadius = 5 / viewTransform.scale;
            ctx.fillStyle = "#ffffff";
            ctx.strokeStyle = baseColor;
            ctx.lineWidth = 2 / viewTransform.scale;

            ann.points.forEach((p) => {
              ctx.beginPath();
              ctx.arc(p.x, p.y, handleRadius, 0, 2 * Math.PI);
              ctx.fill();
              ctx.stroke();
            });
          }
        }
      });
    },
    [
      annotations,
      selectedAnnotationId,
      viewTransform.scale,
      sortedInstances,
      currentImageIndex,
      getTextInteractionGeometry,
    ],
  );

  // Rendering logic
  // const renderCanvas = useCallback(() => {
  //   const canvas = canvasRef.current;
  //   if (!canvas || !currentBitmap.current) return;

  const renderCanvas = useCallback(() => {
  const canvas = canvasRef.current;
  if (!canvas || !currentBitmap.current) {
    console.log('renderCanvas bailed', { canvas: !!canvas, bitmap: !!currentBitmap.current });
    return;
  }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // const rect = canvas.parentElement?.getBoundingClientRect();
    // if (rect) {
    //   const targetWidth = Math.max(1, Math.round(rect.width));
    //   const targetHeight = Math.max(1, Math.round(rect.height));
    //   if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    //     canvas.width = targetWidth;
    //     canvas.height = targetHeight;
    //   }
    // }


    const rect = canvas.parentElement?.getBoundingClientRect();
if (rect) {
  const targetWidth = Math.max(1, Math.round(rect.width));
  const targetHeight = Math.max(1, Math.round(rect.height));
  if (
    Math.abs(canvas.width - targetWidth) > 1 ||
    Math.abs(canvas.height - targetHeight) > 1
  ) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    if (!currentBitmap.current) return;
  }
}

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();

    ctx.imageSmoothingEnabled = viewTransform.scale < 2;
    ctx.imageSmoothingQuality = "low";

    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.translate(viewTransform.x, viewTransform.y);
    ctx.scale(viewTransform.scale, viewTransform.scale);
    ctx.rotate((viewTransform.rotation * Math.PI) / 180);

    const scaleX = viewTransform.flipH ? -1 : 1;
    const scaleY = viewTransform.flipV ? -1 : 1;
    ctx.scale(scaleX, scaleY);

    if (viewTransform.invert) {
      ctx.filter = "invert(1)";
    }

    const img = currentBitmap.current;
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    ctx.filter = "none";

    renderAnnotations(ctx);

    // Draw scout lines and crosshair center (circle + square) so crosshair is visible in all planes
    if (scoutLines && scoutLines.length > 0 && currentBitmap.current) {
      const img = currentBitmap.current;
      let vLineX: number | null = null;
      let hLineY: number | null = null;
      scoutLines.forEach((sl) => {
        const isVertical = sl.orientation === "vertical";
        ctx.save();
        ctx.strokeStyle = sl.color;
        ctx.lineWidth = 1.5 / viewTransform.scale;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();

        if (isVertical) {
          const x = -img.width / 2 + sl.ratio * img.width;
          vLineX = x;
          ctx.moveTo(x, -img.height / 2);
          ctx.lineTo(x, img.height / 2);
          ctx.stroke();
          if (sl.label) {
            ctx.fillStyle = sl.color;
            ctx.font = `${12 / viewTransform.scale}px sans-serif`;
            ctx.globalAlpha = 0.9;
            ctx.fillText(sl.label, x + 4 / viewTransform.scale, -img.height / 2 + 14 / viewTransform.scale);
          }
        } else {
          const y = -img.height / 2 + sl.ratio * img.height;
          hLineY = y;
          ctx.moveTo(-img.width / 2, y);
          ctx.lineTo(img.width / 2, y);
          ctx.stroke();
          if (sl.label) {
            ctx.fillStyle = sl.color;
            ctx.font = `${12 / viewTransform.scale}px sans-serif`;
            ctx.globalAlpha = 0.9;
            ctx.fillText(sl.label, -img.width / 2 + 4 / viewTransform.scale, y - 4 / viewTransform.scale);
          }
        }
        ctx.restore();
      });
      // Center crosshair: circle + square (matches 2D MPR / 3D MPR behavior)
      if (vLineX !== null && hLineY !== null) {
        const scale = viewTransform.scale;
        ctx.save();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2 / scale;
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.arc(vLineX, hLineY, 12 / scale, 0, 2 * Math.PI);
        ctx.stroke();
        const sq = 4 / scale;
        ctx.fillStyle = "#ffffff";
        ctx.globalAlpha = 0.9;
        ctx.fillRect(vLineX - sq, hLineY - sq, sq * 2, sq * 2);
        ctx.strokeRect(vLineX - sq, hLineY - sq, sq * 2, sq * 2);
        ctx.restore();
      }
    }

    ctx.restore();
  }, [viewTransform, renderAnnotations, scoutLines]);

  const scheduleRender = useCallback(() => {
    if (renderFrameRef.current !== null) {
      return;
    }

    renderFrameRef.current = window.requestAnimationFrame(() => {
      renderFrameRef.current = null;
      renderCanvas();
    });
  }, [renderCanvas]);

  const scheduleViewTransformUpdate = useCallback(
    (updater: (prev: ViewTransform) => ViewTransform) => {
      const existingUpdater = pendingTransformUpdaterRef.current;
      pendingTransformUpdaterRef.current = existingUpdater
        ? (prev) => updater(existingUpdater(prev))
        : updater;

      if (transformUpdateFrameRef.current !== null) {
        return;
      }

      transformUpdateFrameRef.current = window.requestAnimationFrame(() => {
        transformUpdateFrameRef.current = null;
        const pendingUpdater = pendingTransformUpdaterRef.current;
        pendingTransformUpdaterRef.current = null;
        if (pendingUpdater) {
          setViewTransform((prev) => pendingUpdater(prev));
        }
      });
    },
    [setViewTransform],
  );

  const flushRender = useCallback(() => {
    if (renderFrameRef.current !== null) {
      cancelAnimationFrame(renderFrameRef.current);
      renderFrameRef.current = null;
    }

    window.requestAnimationFrame(() => {
      renderCanvas();
    });
  }, [renderCanvas]);

  useEffect(() => {
    if (!seriesId || lastSeriesIdRef.current === seriesId) {
      return;
    }

    lastSeriesIdRef.current = seriesId;
    lastAutoFitScaleRef.current = null;
    pendingTransformUpdaterRef.current = null;

    if (transformUpdateFrameRef.current !== null) {
      cancelAnimationFrame(transformUpdateFrameRef.current);
      transformUpdateFrameRef.current = null;
    }

    setViewTransform((prev) => ({
      ...prev,
      x: 0,
      y: 0,
      scale: defaultScale,
      rotation: 0,
      flipH: false,
      flipV: false,
      invert: false,
      windowWidth: null,
      windowCenter: null,
    }));
  }, [defaultScale, seriesId, setViewTransform]);

  const applyAutoFitTransform = useCallback(() => {
    const container = containerRef.current;
    const currentInstance = sortedInstances[currentImageIndex];
    if (!container || !currentInstance) return;

    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const columns = currentInstance.columns;
    const rows = currentInstance.rows;
    if (
      !Number.isFinite(columns) ||
      !Number.isFinite(rows) ||
      columns <= 0 ||
      rows <= 0
    ) {
      return;
    }

    const fittedScale = Math.max(
      0.05,
      Math.min((rect.width * 0.92) / columns, (rect.height * 0.92) / rows),
    );
    const previousAutoFitScale = lastAutoFitScaleRef.current;

    setViewTransform((prev) => {
      const isNeutralTransform =
        Math.abs(prev.x) < 0.5 &&
        Math.abs(prev.y) < 0.5 &&
        Math.abs(prev.rotation) < 0.01 &&
        !prev.flipH &&
        !prev.flipV &&
        !prev.invert &&
        prev.windowWidth === null &&
        prev.windowCenter === null;

      const isDefaultScale = Math.abs(prev.scale - defaultScale) < 0.01;
      const isPreviousAutoFitScale =
        previousAutoFitScale !== null &&
        Math.abs(prev.scale - previousAutoFitScale) < 0.01;

      if (!isNeutralTransform || (!isDefaultScale && !isPreviousAutoFitScale)) {
        return prev;
      }

      lastAutoFitScaleRef.current = fittedScale;

      if (Math.abs(prev.scale - fittedScale) < 0.01) {
        return prev;
      }

      return {
        ...prev,
        x: 0,
        y: 0,
        scale: fittedScale,
      };
    });
  }, [
    currentImageIndex,
    defaultScale,
    setViewTransform,
    sortedInstances,
  ]);

  // useEffect(() => {
  //   const frame = window.requestAnimationFrame(() => {
  //     applyAutoFitTransform();
  //   });
  //   return () => window.cancelAnimationFrame(frame);
  // }, [applyAutoFitTransform, currentImageIndex, seriesId]);

  useEffect(() => {
  const frame = window.requestAnimationFrame(() => {
    applyAutoFitTransform();
  });
  return () => window.cancelAnimationFrame(frame);
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [currentImageIndex, seriesId]);

  // Redraw when transform changes or on resize
  useEffect(() => {
    scheduleRender();
  }, [scheduleRender]);

  useEffect(() => {
    scheduleRender();
  }, [spinePanelVisible, scheduleRender]);

  useEffect(() => {
    window.addEventListener("resize", scheduleRender);
    return () => window.removeEventListener("resize", scheduleRender);
  }, [scheduleRender]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      applyAutoFitTransform();
      scheduleRender();
    });
    observer.observe(container);

    return () => observer.disconnect();
  }, [applyAutoFitTransform, scheduleRender]);

  // Cleanup animation frames on unmount
  useEffect(() => {
    return () => {
      if (rotationAnimationFrame.current !== null) {
        cancelAnimationFrame(rotationAnimationFrame.current);
      }
      if (wheelRAF.current !== null) {
        cancelAnimationFrame(wheelRAF.current);
      }
      if (renderFrameRef.current !== null) {
        cancelAnimationFrame(renderFrameRef.current);
      }
      if (transformUpdateFrameRef.current !== null) {
        cancelAnimationFrame(transformUpdateFrameRef.current);
      }
    };
  }, []);

  // Keyboard handler for deletion
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      if (
        (e.key === "Delete" || e.key === "Backspace") &&
        selectedAnnotationId
      ) {
        e.preventDefault();
        deleteSelectedAnnotation();
        renderCanvas();
      }

      // Escape to deselect
      if (e.key === "Escape") {
        if (textInputVisible) {
          setTextInputVisible(false);
          setTextInputValue("");
          setTextInputPosition(null);
          setTextInputScreenPos(null);
        }
        if (activeTool === "Text" || activeTool === "SpineLabeling") {
          setSpineLabelingModalOpen(false);
          setSpineSessionActive(false);
          setSpineNextLabelIndex(null);
          setSpineInitialLabelIndex(null);
          setActiveTool("Stack");
        }
        setSelectedAnnotationId(null);
        angleClickCount.current = 0;
        currentAnnotation.current = null;
        renderCanvas();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    selectedAnnotationId,
    deleteSelectedAnnotation,
    textInputVisible,
    activeTool,
    setActiveTool,
    setSelectedAnnotationId,
    renderCanvas,
    setSpineLabelingModalOpen,
    setSpineSessionActive,
    setSpineNextLabelIndex,
    setSpineInitialLabelIndex,
  ]);

  // Pre-fetch logic using global cache.
  // Deferred until the user actually scrolls the series — saves compute by
  // avoiding full-series downloads for series the user only glances at.
  useEffect(() => {
    if (sortedInstances.length <= 1) return;
    if (!hasUserScrolled) return;

    const seriesKey = `${seriesId ?? "viewer"
      }:${sortedInstances.length}:${sortedInstances[0]?.instance_uid ?? ""}:${sortedInstances[sortedInstances.length - 1]?.instance_uid ?? ""
      }`;

    if (prefetchSeriesKeyRef.current === seriesKey) {
      return;
    }

    const allSlicesCached = sortedInstances.every((instance) =>
      imageCache.has(instance.instance_uid),
    );
    if (allSlicesCached) {
      if (seriesId) {
        markSeriesAsDownloaded(seriesId);
      }
      return;
    }

    const prioritizedPrefetchCount =
      seriesModality === "MR"
        ? Math.min(24, Math.max(0, sortedInstances.length - 1))
        : Math.min(
          sortedInstances.length - 1,
          sortedInstances.length > 240 ? 48 : 96,
        );

    const queue = buildSeriesPrefetchQueue(
      sortedInstances,
      currentImageIndex,
      prioritizedPrefetchCount,
    ).filter((instance) => !imageCache.has(instance.instance_uid));

    if (queue.length === 0) {
      return;
    }

    prefetchSeriesKeyRef.current = seriesKey;
    const sessionId = prefetchSessionIdRef.current;
    const maxConcurrentRequests = seriesModality === "MR" ? 2 : 4;
    let fetchedCount = 0;
    let queueIndex = 0;
    let activeRequestCount = 0;
    let cancelled = false;

    setPrefetchProgress({ fetched: 0, total: queue.length });
    if (seriesId) {
      setSeriesLoadProgress({
        seriesId,
        fetched: 0,
        total: queue.length,
      });
    }

    const completePrefetchCycle = () => {
      if (cancelled || sessionId !== prefetchSessionIdRef.current) {
        return;
      }

      if (activeRequestCount > 0 || queueIndex < queue.length) {
        return;
      }

      if (
        seriesId &&
        sortedInstances.every((instance) => imageCache.has(instance.instance_uid))
      ) {
        markSeriesAsDownloaded(seriesId);
      }

      if (prefetchResetTimeoutRef.current !== null) {
        window.clearTimeout(prefetchResetTimeoutRef.current);
      }
      prefetchResetTimeoutRef.current = window.setTimeout(() => {
        setPrefetchProgress(null);
        setSeriesLoadProgress(null);
        prefetchResetTimeoutRef.current = null;
      }, 1500);
    };

    const runNextFetch = () => {
      if (cancelled || sessionId !== prefetchSessionIdRef.current) {
        return;
      }

      const nextInstance = queue[queueIndex++];
      if (!nextInstance) {
        completePrefetchCycle();
        return;
      }

      activeRequestCount += 1;

      imageCache
        .fetchAndCache(nextInstance.instance_uid, API_BASE_URL)
        .catch((err) =>
          console.error(
            `Failed to prefetch ${nextInstance.instance_uid}:`,
            err,
          ),
        )
        .finally(() => {
          activeRequestCount -= 1;

          if (cancelled || sessionId !== prefetchSessionIdRef.current) {
            return;
          }

          fetchedCount += 1;

          setPrefetchProgress({
            fetched: fetchedCount,
            total: queue.length,
          });
          if (seriesId) {
            setSeriesLoadProgress({
              seriesId,
              fetched: fetchedCount,
              total: queue.length,
            });
          }

          if (queueIndex < queue.length) {
            runNextFetch();
            return;
          }

          completePrefetchCycle();
        });
    };

    for (let i = 0; i < Math.min(maxConcurrentRequests, queue.length); i++) {
      runNextFetch();
    }

    return () => {
      cancelled = true;
    };
  }, [
    sortedInstances,
    seriesModality,
    API_BASE_URL,
    seriesId,
    setSeriesLoadProgress,
    markSeriesAsDownloaded,
    hasUserScrolled,
  ]);

  // Load and Render Image
  useEffect(() => {
    if (sortedInstances.length === 0) return;

    let mounted = true;
    const currentInstance = sortedInstances[currentImageIndex];

    // const loadImage = async () => {
    //   try {
    //     setError(null);
    //     const instanceUid = currentInstance.instance_uid;
    //     const cachedDecode = decodedPixelCache.current.get(instanceUid);


    const loadImage = async () => {
  try {
    setError(null);
    const instanceUid = currentInstance.instance_uid;
    const previousBitmap = currentBitmap.current;
    const cachedDecode = decodedPixelCache.current.get(instanceUid);

        if (cachedDecode) {
          rawPixelDataRef.current = cachedDecode.pixelData;
          dicomMetaRef.current = {
            rows: cachedDecode.rows,
            columns: cachedDecode.columns,
            slope: cachedDecode.slope,
            intercept: cachedDecode.intercept,
            defaultWinCenter: cachedDecode.defaultWinCenter,
            defaultWinWidth: cachedDecode.defaultWinWidth,
            isMonochrome1: cachedDecode.isMonochrome1,
          };
          const effWW = viewTransform.windowWidth ?? cachedDecode.defaultWinWidth;
          const effWC = viewTransform.windowCenter ?? cachedDecode.defaultWinCenter;
          const usesDefaultWindow =
            viewTransform.windowWidth === null &&
            viewTransform.windowCenter === null;
          const cachedFrame = usesDefaultWindow
            ? getRenderedFrameFromCache(instanceUid)
            : null;

          currentBitmap.current =
            cachedFrame ??
            buildRenderedFrameCanvas(cachedDecode, effWW, effWC);

          if (usesDefaultWindow && !cachedFrame) {
            setRenderedFrameInCache(instanceUid, currentBitmap.current);
          }

          if (mounted) {
            flushRender();
            setIsImageLoading(false);
          }
          return;
        }

        // Only show loading spinner if image needs to be downloaded from network.
        // If already in the global cache, parsing is fast enough to skip the spinner.
        // const needsDownload = !imageCache.has(instanceUid);
        // if (needsDownload) {
        //   setIsImageLoading(true);
        // }

        const needsDownload = !imageCache.has(instanceUid);
if (needsDownload) {
  setIsImageLoading(true);
  // Keep showing previous frame while new one loads
  if (previousBitmap) {
    currentBitmap.current = previousBitmap;
    flushRender();
  }
}
        const arrayBuffer = await imageCache.fetchAndCache(
          instanceUid,
          API_BASE_URL,
        );

        if (!mounted) return;

        const byteArray = new Uint8Array(arrayBuffer);
        const dataSet = dicomParser.parseDicom(byteArray);

        const rows = dataSet.uint16("x00280010") || currentInstance.rows;
        const columns = dataSet.uint16("x00280011") || currentInstance.columns;

        // For window center/width: prefer DICOM file, then backend metadata
        const winCenter =
          getFiniteNumber(dataSet.floatString("x00281050")) ??
          getFiniteNumber(currentInstance.window_center) ??
          40;
        const rawWinWidth =
          getFiniteNumber(dataSet.floatString("x00281051")) ??
          getFiniteNumber(currentInstance.window_width) ??
          400;
        const winWidth =
          Number.isFinite(rawWinWidth) && rawWinWidth > 0 ? rawWinWidth : 400;

        // For rescale slope/intercept: prefer backend metadata (pydicom parses
        // sequences & shared functional groups correctly), then DICOM parser fallback
        const slope =
          getFiniteNumber(currentInstance.rescale_slope) ??
          getFiniteNumber(dataSet.floatString("x00281053")) ??
          1;
        const intercept =
          getFiniteNumber(currentInstance.rescale_intercept) ??
          getFiniteNumber(dataSet.floatString("x00281052")) ??
          0;
        const {
          pixelData,
          rows: decodedRows,
          columns: decodedColumns,
          photometricInterpretation,
        } = await decodeDicomPixelData(arrayBuffer, dataSet, {
          rowsFallback: rows,
          columnsFallback: columns,
          slope,
          intercept,
          windowCenter: winCenter,
        });
        const isMonochrome1 = photometricInterpretation === "MONOCHROME1";

        if (!mounted) return;

        // Cache decoded pixel data for fast scrolling (skip DICOM parse on revisit)
        decodedPixelCache.current.set(instanceUid, {
          pixelData,
          rows: decodedRows,
          columns: decodedColumns,
          slope,
          intercept,
          defaultWinCenter: winCenter,
          defaultWinWidth: winWidth,
          isMonochrome1,
        });
        if (decodedPixelCache.current.size > 200) {
          const iter = decodedPixelCache.current.keys();
          for (let i = 0; i < 50; i++) {
            const key = iter.next().value;
            if (key) decodedPixelCache.current.delete(key);
          }
        }

        rawPixelDataRef.current = pixelData;
        const decodedFrame: DecodedPixelCacheEntry = {
          rows: decodedRows,
          columns: decodedColumns,
          slope,
          intercept,
          defaultWinCenter: winCenter,
          defaultWinWidth: winWidth,
          isMonochrome1,
          pixelData,
        };
        dicomMetaRef.current = {
          rows: decodedRows,
          columns: decodedColumns,
          slope,
          intercept,
          defaultWinCenter: winCenter,
          defaultWinWidth: winWidth,
          isMonochrome1,
        };

        const effectiveWinWidth = viewTransform.windowWidth ?? winWidth;
        const effectiveWinCenter = viewTransform.windowCenter ?? winCenter;
        const usesDefaultWindow =
          viewTransform.windowWidth === null &&
          viewTransform.windowCenter === null;
        const cachedFrame = usesDefaultWindow
          ? getRenderedFrameFromCache(instanceUid)
          : null;

        currentBitmap.current =
          cachedFrame ??
          buildRenderedFrameCanvas(
            decodedFrame,
            effectiveWinWidth,
            effectiveWinCenter,
          );

        if (usesDefaultWindow && !cachedFrame) {
          setRenderedFrameInCache(instanceUid, currentBitmap.current);
        }

        if (mounted) {
          flushRender();
          setIsImageLoading(false);
        }
      } catch (err) {
        console.error(err);
        if (mounted) {
          const message = err instanceof Error ? err.message : "Render Error";
          // Non-image series (e.g. "CT Raw Data", Patient Protocol, Dose Report)
          // lack a PixelData element. Surface a friendlier message instead of
          // the raw parser error.
          const friendly =
            message === "Pixel Data not found" ||
              message === "Invalid DICOM dimensions"
              ? "This series contains non-image data and cannot be displayed."
              : message;
          setError(friendly);
          setIsImageLoading(false);
        }
      }
    };

    loadImage();
    return () => {
      mounted = false;
    };
  }, [
    currentImageIndex,
    sortedInstances,
    renderCanvas,
    flushRender,
    viewTransform.windowWidth,
    viewTransform.windowCenter,
    API_BASE_URL,
  ]);

  // Finalize annotation with HU stats
  const finalizeAnnotation = useCallback(
    (ann: Annotation): Annotation => {
      const currentInstance = sortedInstances[currentImageIndex];
      const pixelSpacing = currentInstance?.pixel_spacing;

      // Calculate HU stats for region-based annotations
      if (ann.type === "Ellipse" && ann.points.length === 2) {
        const pixels = getPixelsInEllipse(ann.points[0], ann.points[1]);
        ann.huStats = calculateHUStats(pixels, pixelSpacing);
      } else if (ann.type === "Rectangle" && ann.points.length === 2) {
        const pixels = getPixelsInRectangle(ann.points[0], ann.points[1]);
        ann.huStats = calculateHUStats(pixels, pixelSpacing);
      } else if (ann.type === "Freehand" && ann.points.length >= 3) {
        const pixels = getPixelsInFreehand(ann.points);
        const huStats = calculateHUStats(pixels, pixelSpacing);
        if (huStats) {
          huStats.perimeter = calculatePerimeter(ann.points, pixelSpacing);
          ann.huStats = huStats;
        }
      } else if (ann.type === "Angle" && ann.points.length === 3) {
        ann.angleDegrees = calculateAngle(
          ann.points[0],
          ann.points[1],
          ann.points[2],
        );
      } else if (ann.type === "CobbsAngle" && ann.points.length === 4) {
        ann.angleDegrees = calculateCobbsAngle(
          ann.points[0],
          ann.points[1],
          ann.points[2],
          ann.points[3],
        );
      } else if (ann.type === "Length" && ann.points.length === 2) {
        const dx = ann.points[1].x - ann.points[0].x;
        const dy = ann.points[1].y - ann.points[0].y;
        if (pixelSpacing && pixelSpacing.length === 2) {
          ann.distanceMm = Math.sqrt(
            Math.pow(dx * pixelSpacing[0], 2) +
            Math.pow(dy * pixelSpacing[1], 2),
          );
        }
      }

      return ann;
    },
    [
      sortedInstances,
      currentImageIndex,
      getPixelsInEllipse,
      getPixelsInRectangle,
      getPixelsInFreehand,
      calculateHUStats,
      calculatePerimeter,
    ],
  );

  // Interaction Handlers
  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      const button = e.button as MouseButton;
      const boundTool = mouseBindings[button];
      const tool = boundTool ?? activeTool;

      // No tool bound to middle/right → let the browser handle it (context menu, etc.)
      if ((button === 1 || button === 2) && !boundTool) {
        return;
      }

      if (button === 2) {
        suppressContextMenuRef.current = true;
      }

      activeMouseButtonRef.current = button;
      interactionToolRef.current = tool;

      if (boundTool) {
        e.preventDefault();
      }

      const pos = screenToImage(e.clientX, e.clientY);
      lastMousePos.current = { x: e.clientX, y: e.clientY };
      accumulatedStackDelta.current = 0;
      const annotationTools = [
        "Length",
        "Ellipse",
        "Rectangle",
        "Freehand",
        "Angle",
        "CobbsAngle",
      ];

      if (tool === "SpineLabeling") {
        e.preventDefault();
        e.stopPropagation();

        if (!spineSessionActive || spineNextLabelIndex === null) {
          isDragging.current = false;
          return;
        }

        const label = spineLabelSequence[spineNextLabelIndex];
        if (!label || !isPointInImageBounds(pos)) {
          isDragging.current = false;
          return;
        }

        const newAnnotation: Annotation = {
          id: Math.random().toString(36).substr(2, 9),
          type: "Text",
          points: [pos],
          text: label,
          color: "#f59e0b",
          imageIndex: currentImageIndex,
          textSize: 18,
          sourceTool: "SpineLabeling",
        };

        setAnnotations((prev) => [...prev, newAnnotation]);
        saveToHistory();

        const step = spineDirection === "Descend" ? 1 : -1;
        const targetIndex = spineNextLabelIndex + step;
        if (targetIndex >= 0 && targetIndex < spineLabelSequence.length) {
          setSpineNextLabelIndex(targetIndex);
        } else {
          setSpineSessionActive(false);
          setSpineNextLabelIndex(null);
        }

        isDragging.current = false;
        scheduleRender();
        return;
      }

      // Handle HU tool - get HU value at clicked point
      if (tool === "HU") {
        e.preventDefault();
        const huValue = getHUAtPoint(pos);
        if (huValue !== null) {
          const newAnnotation: Annotation = {
            id: Math.random().toString(36).substr(2, 9),
            type: "HU",
            points: [pos],
            color: "#ffff00",
            huValue: huValue,
            index: annotations.length + 1,
            imageIndex: currentImageIndex,
          };
          setAnnotations((prev) => [...prev, newAnnotation]);
          saveToHistory();
        }
        isDragging.current = false;
        return;
      }

      if (tool === "FreeRotate") {
        e.preventDefault();
        e.stopPropagation();
        freeRotateLastAngle.current = getPointerAngleFromCenter(
          e.clientX,
          e.clientY,
        );
        isDragging.current = true;
        return;
      }

      // Check if clicking on an existing annotation (for non-Text tools)
      const threshold = 10 / viewTransform.scale;
      for (let i = annotations.length - 1; i >= 0; i--) {
        const { hit, handleIndex } = hitTestAnnotation(
          pos,
          annotations[i],
          threshold,
        );
        if (hit) {
          setSelectedAnnotationId(annotations[i].id);

          if (handleIndex === TEXT_DELETE_HANDLE) {
            deleteAnnotationById(annotations[i].id);
            isDragging.current = false;
            isModifyingAnnotation.current = false;
            isDraggingWholeAnnotation.current = false;
            draggedHandleIndex.current = null;
            scheduleRender();
            return;
          }

          lastImagePos.current = pos;
          if (handleIndex === TEXT_RESIZE_HANDLE) {
            draggedHandleIndex.current = handleIndex;
            isModifyingAnnotation.current = true;
          } else if (handleIndex !== null) {
            draggedHandleIndex.current = handleIndex;
            isModifyingAnnotation.current = true;
          } else {
            // No specific handle - drag the whole annotation (useful for Text and moving shapes)
            isDraggingWholeAnnotation.current = true;
            isModifyingAnnotation.current = true;
          }
          isDragging.current = true;
          return;
        }
      }

      // Text tool: if no existing annotation is hit, create a new text input
      if (tool === "Text") {
        e.preventDefault();
        e.stopPropagation();
        setSelectedAnnotationId(null);
        setTextInputPosition(pos);
        setTextInputScreenPos({ x: e.clientX, y: e.clientY });
        setTextInputValue("");
        setTextInputVisible(true);
        isDragging.current = false;
        return;
      }

      // Deselect if clicking elsewhere (when not using an annotation tool)
      if (!annotationTools.includes(tool)) {
        setSelectedAnnotationId(null);
      }

      isDragging.current = true;

      // Handle annotation tools
      if (annotationTools.includes(tool)) {
        setSelectedAnnotationId(null);
        const id = Math.random().toString(36).substr(2, 9);

        if (tool === "Angle") {
          if (angleClickCount.current === 0) {
            // First click - start the angle
            currentAnnotation.current = {
              id,
              type: "Angle",
              points: [pos],
              color: "#00ff00",
              imageIndex: currentImageIndex,
            };
            angleClickCount.current = 1;
          } else if (angleClickCount.current === 1) {
            // Second click - set vertex and begin second arm preview
            if (currentAnnotation.current) {
              currentAnnotation.current.points[1] = pos;
              angleClickCount.current = 2;
            }
          } else if (angleClickCount.current === 2) {
            // Third click - finalize angle at click position
            if (currentAnnotation.current) {
              currentAnnotation.current.points[2] = pos;

              if (currentAnnotation.current.points.length >= 3) {
                const finalAnn = finalizeAnnotation({
                  ...currentAnnotation.current,
                  index: annotations.length + 1,
                });

                if (!isAnnotationOutsideBounds(finalAnn)) {
                  setAnnotations((prev) => [...prev, finalAnn]);
                  saveToHistory();
                }
              }
            }
            currentAnnotation.current = null;
            angleClickCount.current = 0;
            isDragging.current = false;
            scheduleRender();
            return;
          }
        } else if (tool === "CobbsAngle") {
          if (angleClickCount.current === 0) {
            // First click - start first line
            currentAnnotation.current = {
              id,
              type: "CobbsAngle",
              points: [pos],
              color: "#ffff00",
              imageIndex: currentImageIndex,
            };
            angleClickCount.current = 1;
          } else if (angleClickCount.current === 2) {
            // Third click - start second line
            if (currentAnnotation.current) {
              currentAnnotation.current.points.push(pos);
              angleClickCount.current = 3;
            }
          }
          // Other points are added during drag/mouseUp
        } else {
          currentAnnotation.current = {
            id,
            type: tool as Annotation["type"],
            points: [pos],
            color: "#00ff00",
            imageIndex: currentImageIndex,
          };
        }
        scheduleRender();
      }
    },
    [
      activeTool,
      screenToImage,
      setAnnotations,
      saveToHistory,
      annotations,
      viewTransform.scale,
      hitTestAnnotation,
      getPointerAngleFromCenter,
      setSelectedAnnotationId,
      deleteAnnotationById,
      scheduleRender,
      currentImageIndex,
      finalizeAnnotation,
      isAnnotationOutsideBounds,
      isPointInImageBounds,
      spineDirection,
      spineLabelSequence,
      spineNextLabelIndex,
      spineSessionActive,
      mouseBindings,
    ],
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      const tool = interactionToolRef.current ?? activeTool;
      if (
        tool === "Angle" &&
        currentAnnotation.current &&
        (angleClickCount.current === 1 || angleClickCount.current === 2)
      ) {
        const pos = screenToImage(e.clientX, e.clientY);
        if (angleClickCount.current === 1) {
          currentAnnotation.current.points[1] = pos;
        } else {
          // Keep first arm fixed after second click; preview only second arm
          currentAnnotation.current.points[2] = pos;
        }
        scheduleRender();
      }

      if (!isDragging.current) return;

      const deltaX = e.clientX - lastMousePos.current.x;
      const deltaY = e.clientY - lastMousePos.current.y;
      lastMousePos.current = { x: e.clientX, y: e.clientY };

      // Handle modifying selected annotation
      if (isModifyingAnnotation.current && selectedAnnotationId) {
        const pos = screenToImage(e.clientX, e.clientY);

        if (draggedHandleIndex.current !== null) {
          if (draggedHandleIndex.current === TEXT_RESIZE_HANDLE) {
            // Dragging text resize handle
            setAnnotations((prev) =>
              prev.map((ann) => {
                if (ann.id !== selectedAnnotationId || ann.type !== "Text") {
                  return ann;
                }

                const text = ann.text || "Text";
                const anchor = ann.points[0];
                const distance = Math.hypot(
                  pos.x - anchor.x,
                  pos.y - anchor.y,
                ) * viewTransform.scale;
                const normalization = Math.max(1.2, Math.sqrt(text.length));
                const newSize = Math.max(
                  MIN_TEXT_SIZE,
                  Math.min(
                    MAX_TEXT_SIZE,
                    Math.round(distance / normalization),
                  ),
                );
                return { ...ann, textSize: newSize };
              }),
            );
          } else {
            // Dragging a specific handle point
            setAnnotations((prev) =>
              prev.map((ann) => {
                if (ann.id === selectedAnnotationId) {
                  const newPoints = [...ann.points];
                  newPoints[draggedHandleIndex.current!] = pos;
                  return { ...ann, points: newPoints };
                }
                return ann;
              }),
            );
          }
        } else if (isDraggingWholeAnnotation.current) {
          // Dragging the whole annotation - move all points
          const dx = pos.x - lastImagePos.current.x;
          const dy = pos.y - lastImagePos.current.y;
          lastImagePos.current = pos;

          setAnnotations((prev) =>
            prev.map((ann) => {
              if (ann.id === selectedAnnotationId) {
                const newPoints = ann.points.map((p) => ({
                  x: p.x + dx,
                  y: p.y + dy,
                }));
                return { ...ann, points: newPoints };
              }
              return ann;
            }),
          );
        }
        scheduleRender();
        return;
      }

      if (activeMouseButtonRef.current === 2) {
        const dragDistance = Math.abs(deltaX) + Math.abs(deltaY);
        if (dragDistance > 2) {
          suppressContextMenuRef.current = true;
        }
      }

      if (tool === "Pan") {
        scheduleViewTransformUpdate((prev) => ({
          ...prev,
          x: prev.x + deltaX,
          y: prev.y + deltaY,
        }));
      } else if (tool === "Zoom") {
        scheduleViewTransformUpdate((prev) => ({
          ...prev,
          scale: Math.max(0.1, prev.scale - deltaY * 0.01),
        }));
      } else if (tool === "Stack") {
        // Smooth 1-image-at-a-time stepping; stackSpeed controls drag sensitivity
        accumulatedStackDelta.current += deltaY;
        const threshold = Math.max(2, 12 - stackSpeed);
        const steps = Math.trunc(accumulatedStackDelta.current / threshold);
        if (steps !== 0) {
          accumulatedStackDelta.current -= steps * threshold;
          setHasUserScrolled(true);
          setCurrentImageIndex((prev) =>
            Math.max(0, Math.min(prev + steps, sortedInstances.length - 1)),
          );
        }
      } else if (tool === "Contrast") {
        if (dicomMetaRef.current) {
          const { defaultWinWidth, defaultWinCenter } = dicomMetaRef.current;
          scheduleViewTransformUpdate((prev) => {
            const currentWidth = prev.windowWidth ?? defaultWinWidth;
            const currentCenter = prev.windowCenter ?? defaultWinCenter;
            const widthDelta = deltaX * 1.25;
            const centerDelta = deltaY * 1.25;
            return {
              ...prev,
              windowWidth: Math.max(1, currentWidth + widthDelta),
              windowCenter: currentCenter - centerDelta,
            };
          });
        }
      } else if (tool === "FreeRotate") {
        const currentAngle = getPointerAngleFromCenter(e.clientX, e.clientY);
        const previousAngle = freeRotateLastAngle.current;

        if (previousAngle === null) {
          freeRotateLastAngle.current = currentAngle;
          return;
        }

        let delta = currentAngle - previousAngle;
        if (delta > 180) delta -= 360;
        if (delta < -180) delta += 360;

        const fineTuneMultiplier = e.shiftKey ? 0.35 : 1;
        pendingRotation.current += delta * fineTuneMultiplier;
        freeRotateLastAngle.current = currentAngle;

        // Use requestAnimationFrame for smooth updates
        if (rotationAnimationFrame.current === null) {
          rotationAnimationFrame.current = requestAnimationFrame(() => {
            const delta = pendingRotation.current;
            pendingRotation.current = 0;
            rotationAnimationFrame.current = null;

            scheduleViewTransformUpdate((prev) => ({
              ...prev,
              rotation: (prev.rotation + delta + 360) % 360,
            }));
          });
        }
      } else if (["Length", "Ellipse", "Rectangle"].includes(tool)) {
        if (currentAnnotation.current) {
          const pos = screenToImage(e.clientX, e.clientY);
          currentAnnotation.current.points[1] = pos;
          scheduleRender();
        }
      } else if (tool === "Freehand") {
        if (currentAnnotation.current) {
          const pos = screenToImage(e.clientX, e.clientY);
          currentAnnotation.current.points.push(pos);
          scheduleRender();
        }
      } else if (tool === "CobbsAngle") {
        if (currentAnnotation.current) {
          const pos = screenToImage(e.clientX, e.clientY);
          if (angleClickCount.current === 1) {
            // Drawing first line
            currentAnnotation.current.points[1] = pos;
          } else if (angleClickCount.current === 3) {
            // Drawing second line
            currentAnnotation.current.points[3] = pos;
          }
          scheduleRender();
        }
      }
    },
    [
      activeTool,
      scheduleViewTransformUpdate,
      sortedInstances.length,
      getPointerAngleFromCenter,
      screenToImage,
      scheduleRender,
      selectedAnnotationId,
      setAnnotations,
      stackSpeed,
    ],
  );

  const handleMouseUp = useCallback(() => {
    freeRotateLastAngle.current = null;
    const tool = interactionToolRef.current ?? activeTool;

    const finalizeMouseUp = () => {
      activeMouseButtonRef.current = null;
      isDragging.current = false;

      if (rotationAnimationFrame.current !== null) {
        cancelAnimationFrame(rotationAnimationFrame.current);
        rotationAnimationFrame.current = null;
        pendingRotation.current = 0;
      }

      if (angleClickCount.current === 0 && currentAnnotation.current === null) {
        interactionToolRef.current = null;
      }
    };

    // Handle modification completion
    if (isModifyingAnnotation.current && selectedAnnotationId) {
      // Recalculate HU stats and check bounds
      setAnnotations(
        (prev) =>
          prev
            .map((ann) => {
              if (ann.id === selectedAnnotationId) {
                // Check if dragged outside bounds
                if (isAnnotationOutsideBounds(ann)) {
                  return null as unknown as Annotation; // Will be filtered out
                }
                return finalizeAnnotation({ ...ann });
              }
              return ann;
            })
            .filter(Boolean) as Annotation[],
      );
      saveToHistory();
      isModifyingAnnotation.current = false;
      draggedHandleIndex.current = null;
      isDraggingWholeAnnotation.current = false;
      renderCanvas();
      finalizeMouseUp();
      return;
    }

    // Angle tool finalizes on the third click (mouse down), not on mouse up
    if (tool === "Angle" && currentAnnotation.current) {
      renderCanvas();
      finalizeMouseUp();
      return;
    }

    // Handle Cobb's angle tool completion
    if (tool === "CobbsAngle" && currentAnnotation.current) {
      if (
        angleClickCount.current === 1 &&
        currentAnnotation.current.points.length >= 2
      ) {
        // First line complete, wait for second
        angleClickCount.current = 2;
        renderCanvas();
        finalizeMouseUp();
        return;
      }
      if (
        angleClickCount.current === 3 &&
        currentAnnotation.current.points.length >= 4
      ) {
        // Cobb's angle complete
        const finalAnn = finalizeAnnotation({
          ...currentAnnotation.current,
          index: annotations.length + 1,
        });

        if (!isAnnotationOutsideBounds(finalAnn)) {
          setAnnotations((prev) => [...prev, finalAnn]);
          saveToHistory();
        }
        currentAnnotation.current = null;
        angleClickCount.current = 0;
      }
      renderCanvas();
      finalizeMouseUp();
      return;
    }

    // Handle regular annotation completion
    if (isDragging.current && currentAnnotation.current) {
      // Ensure we have at least 2 points for line-based tools
      if (
        ["Length", "Ellipse", "Rectangle"].includes(
          currentAnnotation.current.type,
        )
      ) {
        if (currentAnnotation.current.points.length < 2) {
          // User just clicked without dragging, cancel
          currentAnnotation.current = null;
          renderCanvas();
          finalizeMouseUp();
          return;
        }
      }

      // Check if annotation is outside bounds
      if (isAnnotationOutsideBounds(currentAnnotation.current)) {
        currentAnnotation.current = null;
        renderCanvas();
        finalizeMouseUp();
        return;
      }

      const finalAnn = finalizeAnnotation({
        ...currentAnnotation.current,
        index: annotations.length + 1,
      });

      setAnnotations((prev) => [...prev, finalAnn]);
      currentAnnotation.current = null;
      saveToHistory();
      renderCanvas();
    }

    finalizeMouseUp();
  }, [
    setAnnotations,
    saveToHistory,
    scheduleRender,
    activeTool,
    annotations.length,
    finalizeAnnotation,
    isAnnotationOutsideBounds,
    selectedAnnotationId,
  ]);

  const handleWheel = useCallback(
    (event: WheelEvent) => {
      event.preventDefault();
      if (totalImages <= 1) return;

      // Accumulate scroll delta for smooth progression
      wheelAccumulator.current += event.deltaY;

      // Batch updates with requestAnimationFrame for smooth rendering
      if (wheelRAF.current === null) {
        wheelRAF.current = requestAnimationFrame(() => {
          wheelRAF.current = null;
          const delta = wheelAccumulator.current;
          // pixels of scroll per 1 image step (stackSpeed 4 => 25px per image)
          const threshold = 100 / stackSpeed;
          const steps = Math.trunc(delta / threshold);

          if (steps !== 0) {
            // Keep sub-threshold remainder for next frame (trackpad smoothness)
            wheelAccumulator.current = delta - steps * threshold;
            setHasUserScrolled(true);
            setCurrentImageIndex((prev) => Math.max(0, Math.min(prev + steps, totalImages - 1)));
          }
          // If steps === 0, keep accumulating
        });
      }
    },
    [stackSpeed, totalImages],
  );

  useEffect(() => {
    const element = canvasRef.current;
    if (!element) return;
    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, [handleWheel]);

  // Handle text input submission
  const handleTextInputSubmit = useCallback(() => {
    if (textInputValue.trim() && textInputPosition) {
      const newAnnotation: Annotation = {
        id: Math.random().toString(36).substr(2, 9),
        type: "Text",
        points: [textInputPosition],
        text: textInputValue.trim(),
        color: "#e2e8f0",
        index: annotations.length + 1,
        imageIndex: currentImageIndex,
        textSize: 18, // Default text size
      };
      setAnnotations((prev) => [...prev, newAnnotation]);
      saveToHistory();
    }
    setTextInputVisible(false);
    setTextInputValue("");
    setTextInputPosition(null);
    setTextInputScreenPos(null);
  }, [
    textInputValue,
    textInputPosition,
    annotations.length,
    setAnnotations,
    saveToHistory,
    currentImageIndex,
  ]);

  const handleTextInputCancel = useCallback(() => {
    setTextInputVisible(false);
    setTextInputValue("");
    setTextInputPosition(null);
    setTextInputScreenPos(null);
  }, []);

  // Update text size for a Text annotation
  const updateTextSize = useCallback(
    (annotationId: string, delta: number) => {
      setAnnotations((prev) =>
        prev.map((ann) => {
          if (ann.id === annotationId && ann.type === "Text") {
            const currentSize = ann.textSize || 18;
            const newSize = Math.max(
              MIN_TEXT_SIZE,
              Math.min(MAX_TEXT_SIZE, currentSize + delta),
            );
            return { ...ann, textSize: newSize };
          }
          return ann;
        })
      );
      renderCanvas();
    },
    [setAnnotations, renderCanvas]
  );

  const currentSliceSpineLabels = useMemo(
    () =>
      annotations.filter(
        (ann) =>
          ann.sourceTool === "SpineLabeling" &&
          (ann.imageIndex === undefined || ann.imageIndex === currentImageIndex),
      ),
    [annotations, currentImageIndex],
  );

  const handleSpineUndo = useCallback(() => {
    const lastSpineLabel = currentSliceSpineLabels[currentSliceSpineLabels.length - 1];
    if (!lastSpineLabel) return;

    setAnnotations((prev) => prev.filter((ann) => ann.id !== lastSpineLabel.id));

    if (lastSpineLabel.type === "Text" && lastSpineLabel.text) {
      const idx = spineLabelSequence.indexOf(lastSpineLabel.text);
      if (idx >= 0) {
        setSpineNextLabelIndex(idx);
        setSpineSessionActive(true);
      }
    } else if (spineInitialLabelIndex !== null) {
      setSpineNextLabelIndex(spineInitialLabelIndex);
      setSpineSessionActive(true);
    }
    setSelectedAnnotationId(null);
    saveToHistory();
  }, [
    currentSliceSpineLabels,
    setAnnotations,
    spineInitialLabelIndex,
    spineLabelSequence,
    setSelectedAnnotationId,
    saveToHistory,
  ]);

  const handleSpineClearAll = useCallback(() => {
    if (currentSliceSpineLabels.length === 0) return;
    const idsToRemove = new Set(currentSliceSpineLabels.map((ann) => ann.id));
    setAnnotations((prev) =>
      prev.filter(
        (ann) => !idsToRemove.has(ann.id),
      ),
    );
    setSelectedAnnotationId(null);
    setSpineNextLabelIndex(spineInitialLabelIndex);
    setSpineSessionActive(true);
    saveToHistory();
  }, [
    currentSliceSpineLabels,
    setAnnotations,
    setSelectedAnnotationId,
    spineInitialLabelIndex,
    saveToHistory,
  ]);

  // Get annotations for current slice only
  const currentSliceAnnotations = useMemo(
    () =>
      annotations.filter(
        (ann) =>
          ann.sourceTool !== "SpineLabeling" &&
          (ann.imageIndex === undefined || ann.imageIndex === currentImageIndex),
      ),
    [annotations, currentImageIndex]
  );

  // Get summary text for measurement list
  const getMeasurementSummary = useCallback((ann: Annotation): string => {
    switch (ann.type) {
      case "Length":
        if (ann.distanceMm !== undefined) {
          return `${ann.distanceMm.toFixed(1)} mm`;
        }
        return "Length";
      case "Angle":
      case "CobbsAngle":
        if (ann.angleDegrees !== undefined) {
          return `${ann.angleDegrees.toFixed(1)}°`;
        }
        return ann.type === "Angle" ? "Angle" : "Cobb";
      case "Ellipse":
      case "Rectangle":
      case "Freehand":
        if (ann.huStats) {
          return `Mean: ${ann.huStats.mean.toFixed(0)} HU`;
        }
        return ann.type;
      case "Text":
        return ann.text || "Text";
      case "HU":
        return ann.huValue !== undefined ? `${ann.huValue} HU` : "HU";
      default:
        return ann.type;
    }
  }, []);

  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    if (suppressContextMenuRef.current) {
      e.preventDefault();
      suppressContextMenuRef.current = false;
    }
  }, []);

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          ref={containerRef}
          className={`relative w-full h-full min-w-0 min-h-0 max-w-full bg-black overflow-hidden ${viewerCursorClass} ${className}`}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onContextMenu={handleContextMenu}
          onDoubleClick={(e) => {
            e.stopPropagation();
            toggleFullscreen();
          }}
        >
          <div className="absolute inset-0 min-w-0 overflow-hidden">
            <canvas
              ref={canvasRef}
              data-viewer-canvas="true"
              data-viewer-active={isActive ? "true" : undefined}
              className="block w-full h-full"
            />
          </div>

          {error && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/80 px-4 text-center">
              <p className="text-red-400 text-sm">Error: {error}</p>
            </div>
          )}

          {isImageLoading && !error && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/55 px-4 text-center pointer-events-none">
              <div className="flex items-center gap-2 rounded-md border border-white/10 bg-black/70 px-3 py-2 text-xs text-gray-200">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading image…</span>
              </div>
            </div>
          )}

          {activeTool === "FreeRotate" && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-md border border-blue-500/40 bg-black/70 text-[11px] text-blue-200 pointer-events-none z-20">
              Drag around center to rotate • Hold Shift for fine control • {Math.round(viewTransform.rotation)}°
            </div>
          )}

          {/* Download Progress Bar - Horizontal at top of viewer */}
          {prefetchProgress && prefetchProgress.total > 0 && (
            <div className="absolute top-0 left-0 right-0 h-1 bg-gray-800 pointer-events-none z-20">
              <div
                className="h-full bg-white transition-all duration-300"
                style={{
                  width: `${(prefetchProgress.fetched / prefetchProgress.total) * 100}%`,
                }}
              />
            </div>
          )}

          {totalImages > 1 && (
            <div className="absolute right-3 top-[10%] bottom-[calc(10%+6rem)] z-20 flex flex-col items-center gap-2 rounded-full border border-white/10 bg-black/55 px-2 py-3 shadow-lg backdrop-blur-sm">
              <span className="text-[10px] font-medium text-gray-300">
                {currentImageIndex + 1}
              </span>
              <div
                ref={stackScrollbarTrackRef}
                role="slider"
                tabIndex={0}
                aria-label="Scroll through image slices"
                aria-valuemin={1}
                aria-valuemax={totalImages}
                aria-valuenow={currentImageIndex + 1}
                aria-valuetext={`Slice ${currentImageIndex + 1} of ${totalImages}`}
                title={`Slice ${currentImageIndex + 1} of ${totalImages}`}
                className="relative h-full w-6 touch-none outline-none"
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setImageIndexFromScrollbarClientY(event.clientY);

                  const handlePointerMove = (moveEvent: PointerEvent) => {
                    setImageIndexFromScrollbarClientY(moveEvent.clientY);
                  };

                  const handlePointerUp = () => {
                    window.removeEventListener("pointermove", handlePointerMove);
                    window.removeEventListener("pointerup", handlePointerUp);
                    stackScrollbarDragCleanupRef.current = null;
                  };

                  stackScrollbarDragCleanupRef.current?.();
                  stackScrollbarDragCleanupRef.current = () => {
                    window.removeEventListener("pointermove", handlePointerMove);
                    window.removeEventListener("pointerup", handlePointerUp);
                    stackScrollbarDragCleanupRef.current = null;
                  };

                  window.addEventListener("pointermove", handlePointerMove);
                  window.addEventListener("pointerup", handlePointerUp, { once: true });
                }}
                onKeyDown={(event) => {
                  if (totalImages <= 1) return;

                  let nextIndex = currentImageIndex;
                  if (event.key === "ArrowDown" || event.key === "ArrowRight") {
                    nextIndex += 1;
                  } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
                    nextIndex -= 1;
                  } else if (event.key === "PageDown") {
                    nextIndex += 10;
                  } else if (event.key === "PageUp") {
                    nextIndex -= 10;
                  } else if (event.key === "Home") {
                    nextIndex = 0;
                  } else if (event.key === "End") {
                    nextIndex = totalImages - 1;
                  } else {
                    return;
                  }

                  event.preventDefault();
                  wheelAccumulator.current = 0;
                  accumulatedStackDelta.current = 0;
                  setHasUserScrolled(true);
                  setCurrentImageIndex(Math.max(0, Math.min(nextIndex, totalImages - 1)));
                }}
              >
                <div className="absolute inset-y-0 left-1/2 w-1.5 -translate-x-1/2 rounded-full bg-gray-700/80" />
                <div
                  className="absolute left-1/2 top-0 w-1.5 -translate-x-1/2 rounded-full bg-blue-500/75"
                  style={{ height: `${stackScrollbarFillPercent}%` }}
                />
                <div
                  className="absolute left-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-blue-100/70 bg-blue-400 shadow-[0_0_0_1px_rgba(15,23,42,0.65)]"
                  style={{ top: `${stackScrollbarFillPercent}%` }}
                />
              </div>
              <span className="text-[10px] font-medium text-gray-500">
                {totalImages}
              </span>
            </div>
          )}

          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleFullscreen();
            }}
            className="absolute bottom-20 right-4 p-2 bg-gray-800/80 hover:bg-gray-700 text-white rounded-lg transition-colors border border-gray-600 shadow-lg"
            title={isFullscreen ? "Exit Full Screen" : "Full Screen"}
          >
            {isFullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
          </button>


          {/* Measurement List - Bottom Left (above image info) - Shows only current slice annotations */}
          {currentSliceAnnotations.length > 0 && (
            <div
              className="absolute bottom-28 left-4 bg-black/70 p-2 rounded-lg border border-white/10 max-h-48 overflow-y-auto pointer-events-auto z-10"
              onMouseDown={(e) => e.stopPropagation()}
              onMouseUp={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="text-[10px] text-gray-400 mb-1 font-semibold">
                Measurements (Slice {currentImageIndex + 1})
              </div>
              {currentSliceAnnotations.map((ann, idx) => (
                <div
                  key={ann.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedAnnotationId(ann.id);
                  }}
                  className={`text-[10px] py-0.5 px-1 rounded cursor-pointer whitespace-nowrap flex items-center justify-between gap-2 ${ann.id === selectedAnnotationId
                    ? "bg-blue-500/30 text-blue-300"
                    : "text-gray-300 hover:bg-white/10"
                    }`}
                  onMouseDown={(e) => e.stopPropagation()}
                  onMouseUp={(e) => e.stopPropagation()}
                >
                  <span>
                    {ann.index ?? idx + 1} : {getMeasurementSummary(ann)}
                  </span>
                  <div className="flex items-center gap-1">
                    {/* Text size controls for Text annotations */}
                    {ann.type === "Text" && ann.id === selectedAnnotationId && (
                      <>
                        <button
                          onMouseDown={(e) => e.stopPropagation()}
                          onMouseUp={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            updateTextSize(ann.id, -2);
                          }}
                          className="p-0.5 hover:bg-gray-600 rounded text-gray-400 hover:text-white transition-colors"
                          title="Decrease text size"
                        >
                          <Minus size={10} />
                        </button>
                        <span className="text-[8px] text-gray-500 w-4 text-center">
                          {ann.textSize || 18}
                        </span>
                        <button
                          onMouseDown={(e) => e.stopPropagation()}
                          onMouseUp={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            updateTextSize(ann.id, 2);
                          }}
                          className="p-0.5 hover:bg-gray-600 rounded text-gray-400 hover:text-white transition-colors"
                          title="Increase text size"
                        >
                          <Plus size={10} />
                        </button>
                      </>
                    )}
                    <button
                      onMouseDown={(e) => e.stopPropagation()}
                      onMouseUp={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteAnnotationById(ann.id);
                      }}
                      className="p-0.5 hover:bg-red-500/30 rounded text-gray-400 hover:text-red-400 transition-colors"
                      title="Delete"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Inline Text Input - appears at click position */}
          {textInputVisible && textInputScreenPos && (
            <div
              style={{
                position: "absolute",
                left:
                  textInputScreenPos.x -
                  (containerRef.current?.getBoundingClientRect().left || 0),
                top:
                  textInputScreenPos.y -
                  (containerRef.current?.getBoundingClientRect().top || 0) -
                  12,
                zIndex: 50,
              }}
              onMouseDown={(e) => e.stopPropagation()}
              onMouseUp={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <input
                ref={textInputRef}
                type="text"
                value={textInputValue}
                onChange={(e) => setTextInputValue(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") {
                    handleTextInputSubmit();
                  } else if (e.key === "Escape") {
                    handleTextInputCancel();
                    setActiveTool("Stack");
                    setSelectedAnnotationId(null);
                  }
                }}
                className="bg-slate-950/95 border border-slate-500/70 rounded px-2.5 py-1.5 outline-none text-slate-100 font-medium text-xs min-w-[140px] shadow-lg shadow-black/50 focus:border-slate-300/70"
                placeholder="Type, Enter to save"
              />
            </div>
          )}

          {spinePanelVisible && (
            <div
              className="absolute right-4 top-1/2 -translate-y-1/2 z-30 pointer-events-auto"
              onMouseDown={(e) => e.stopPropagation()}
              onMouseUp={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex flex-col gap-2">
                <div className="rounded-md border border-blue-500/40 bg-gray-900/90 px-2 py-1.5 text-[10px] text-blue-200 shadow-lg shadow-black/40 whitespace-nowrap">
                  Next: {nextSpineLabel ?? "Completed"}
                </div>
                <button
                  onClick={handleSpineUndo}
                  disabled={currentSliceSpineLabels.length === 0}
                  title="Undo last spine label"
                  className="rounded-md border border-gray-600 bg-gray-900/90 px-2 py-1.5 text-xs text-gray-100 hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-black/40"
                >
                  Undo
                </button>
                <button
                  onClick={handleSpineClearAll}
                  disabled={currentSliceSpineLabels.length === 0}
                  title="Clear all spine labels on this slice"
                  className="rounded-md border border-red-500/50 bg-red-950/70 px-2 py-1.5 text-xs text-red-100 hover:bg-red-900/80 disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-black/40"
                >
                  Clear All
                </button>
                <button
                  onClick={() => setSpineLabelingModalOpen(true)}
                  title="Restart spine labeling setup"
                  className="rounded-md border border-blue-500/50 bg-blue-950/60 px-2 py-1.5 text-xs text-blue-100 hover:bg-blue-900/70 shadow-lg shadow-black/40"
                >
                  Restart
                </button>
                <button
                  onClick={resetSpineToolState}
                  title="Exit spine labeling"
                  className="rounded-md border border-gray-500/70 bg-gray-800/95 px-2 py-1.5 text-xs text-gray-100 hover:bg-gray-700 shadow-lg shadow-black/40"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {spineLabelingModalOpen && activeTool === "SpineLabeling" && (
            <div
              className="absolute inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
              onMouseDown={(e) => e.stopPropagation()}
              onMouseUp={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-[500px] max-w-full rounded-lg border border-gray-700 bg-gray-900 text-gray-100 shadow-2xl">
                <div className="border-b border-gray-700 px-4 py-3 bg-gray-900">
                  <div className="text-[13px] font-semibold tracking-wide text-gray-100">
                    Auto Spine Labelling
                  </div>
                </div>

                <div className="p-4 space-y-3">
                  <div className="rounded-md border border-gray-700 overflow-hidden bg-gray-950/40">
                    <div className="bg-gray-800 px-3 py-2 text-[11px] font-semibold text-gray-200 uppercase tracking-wider">
                      Select Label
                    </div>
                    <div className="p-3 space-y-2">
                      {spineLabelRows.map((row, rowIndex) => (
                        <div key={`spine-row-${rowIndex}`} className="flex flex-wrap gap-2">
                          {row.map((label) => (
                            <label
                              key={label}
                              className="inline-flex items-center gap-1.5 text-[13px] cursor-pointer text-gray-200"
                            >
                              <input
                                type="radio"
                                name="spine-start-label"
                                checked={spineStartLabel === label}
                                onChange={() => setSpineStartLabel(label)}
                                className="accent-blue-500"
                              />
                              <span>{label}</span>
                            </label>
                          ))}
                        </div>
                      ))}

                      <label className="mt-1 inline-flex items-center gap-2 text-[13px] cursor-pointer text-gray-300">
                        <input
                          type="checkbox"
                          checked={spineIncludeL6}
                          onChange={(e) => setSpineIncludeL6(e.target.checked)}
                          className="accent-blue-500"
                        />
                        <span>Add L6 between L5 and S1</span>
                      </label>
                    </div>
                  </div>

                  <div className="rounded-md border border-gray-700 overflow-hidden bg-gray-950/40">
                    <div className="bg-gray-800 px-3 py-2 text-[11px] font-semibold text-gray-200 uppercase tracking-wider">
                      Direction
                    </div>
                    <div className="p-3 flex items-center gap-5">
                      {(["Descend", "Ascend"] as const).map((dir) => (
                        <label key={dir} className="inline-flex items-center gap-1.5 text-[13px] cursor-pointer text-gray-200">
                          <input
                            type="radio"
                            name="spine-direction"
                            checked={spineDirection === dir}
                            onChange={() => setSpineDirection(dir)}
                            className="accent-blue-500"
                          />
                          <span>{dir}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      onClick={resetSpineToolState}
                      className="rounded-md border border-gray-600 bg-gray-800 px-4 py-2 text-[13px] text-gray-200 hover:bg-gray-700"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={startSpineLabeling}
                      disabled={!canStartSpineLabeling}
                      className="rounded-md border border-blue-500 bg-blue-600 px-4 py-2 text-[13px] font-semibold text-white hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Start
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Corner Overlays - White text only, no background boxes */}
          {showOverlays && (
            <div className="absolute inset-4 pointer-events-none text-[11px] md:text-xs font-mono text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
              {/* Top Left: Patient Info */}
              {caseData?.patient && (
                <div className="absolute top-0 left-0 flex flex-col gap-0.5">
                  <span className="font-bold uppercase tracking-wide text-sm">
                    {caseData.patient.name}
                  </span>
                  <span>ID: {caseData.patient.patient_id}</span>
                  <span>
                    DOB:{" "}
                    {caseData.patient.dob || caseData.patient.date_of_birth
                      ? formatDicomDate(
                        caseData.patient.dob || caseData.patient.date_of_birth,
                      )
                      : "N/A"}
                  </span>
                  <span>Age: {patientAge ?? "N/A"}</span>
                  <span>Sex: {caseData.patient.sex}</span>
                </div>
              )}

              {/* Top Right: Study Info */}
              {caseData && (
                <div className="absolute top-0 right-0 text-right flex flex-col gap-0.5">
                  <span className="font-bold uppercase tracking-wide text-sm">
                    {caseData.center_name ||
                      caseData.hospital_name ||
                      caseData.hospital_id}
                  </span>
                  <span>
                    {formatDicomDate(caseData.case_date)}{" "}
                    {formatDicomTime(caseData.case_time)}
                  </span>
                  <span>Acc: {caseData.accession_number || "N/A"}</span>
                </div>
              )}

              {/* Bottom Left: Image Info */}
              <div className="absolute bottom-0 left-0 flex flex-col gap-0.5">
                <span className="font-bold">
                  {sortedInstances[currentImageIndex]?.modality || "DICOM"}
                </span>
                <span>
                  Img: {currentImageIndex + 1} / {totalImages}
                </span>
                {sortedInstances[currentImageIndex]?.slice_thickness && (
                  <span>
                    Thick: {sortedInstances[currentImageIndex].slice_thickness} mm
                  </span>
                )}
              </div>

              {/* Bottom Right: Window/Level Info */}
              <div className="absolute bottom-0 right-0 text-right flex flex-col gap-0.5">
                <span>
                  W:{" "}
                  {viewTransform.windowWidth?.toFixed(0) ??
                    sortedInstances[currentImageIndex]?.window_width ??
                    "N/A"}{" "}
                  L:{" "}
                  {viewTransform.windowCenter?.toFixed(0) ??
                    sortedInstances[currentImageIndex]?.window_center ??
                    "N/A"}
                </span>
                <span>Zoom: {(viewTransform.scale * 100).toFixed(0)}%</span>
              </div>
            </div>
          )}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48 bg-gray-900 border-gray-700 text-gray-200">
        <ContextMenuItem
          onClick={() => assignToolToButton(0, "Stack", { toggle: true })}
          className="gap-2 focus:bg-gray-800 focus:text-white cursor-pointer"
        >
          <Layers size={16} />
          <span className="flex-1">Stack</span>
          {activeTool === "Stack" && <span className="ml-auto text-blue-400 text-xs">●</span>}
        </ContextMenuItem>
        <ContextMenuItem
          onClick={() => assignToolToButton(0, "Zoom", { toggle: true })}
          className="gap-2 focus:bg-gray-800 focus:text-white cursor-pointer"
        >
          <ZoomIn size={16} />
          <span className="flex-1">Zoom</span>
          {activeTool === "Zoom" && <span className="ml-auto text-blue-400 text-xs">●</span>}
        </ContextMenuItem>
        <ContextMenuItem
          onClick={() => assignToolToButton(0, "Contrast", { toggle: true })}
          className="gap-2 focus:bg-gray-800 focus:text-white cursor-pointer"
        >
          <Contrast size={16} />
          <span className="flex-1">Level</span>
          {activeTool === "Contrast" && <span className="ml-auto text-blue-400 text-xs">●</span>}
        </ContextMenuItem>
        <ContextMenuItem
          onClick={() => assignToolToButton(0, "Pan", { toggle: true })}
          className="gap-2 focus:bg-gray-800 focus:text-white cursor-pointer"
        >
          <Move size={16} />
          <span className="flex-1">Pan</span>
          {activeTool === "Pan" && <span className="ml-auto text-blue-400 text-xs">●</span>}
        </ContextMenuItem>
        <ContextMenuItem
          onClick={() => assignToolToButton(0, "HU", { toggle: true })}
          className="gap-2 focus:bg-gray-800 focus:text-white cursor-pointer"
        >
          <Crosshair size={16} />
          <span className="flex-1">Probe</span>
          {activeTool === "HU" && <span className="ml-auto text-blue-400 text-xs">●</span>}
        </ContextMenuItem>
        <ContextMenuItem
          onClick={() => assignToolToButton(0, "FreeRotate", { toggle: true })}
          className="gap-2 focus:bg-gray-800 focus:text-white cursor-pointer"
        >
          <RotateCw size={16} />
          <span className="flex-1">Free Rotate</span>
          {activeTool === "FreeRotate" && <span className="ml-auto text-blue-400 text-xs">●</span>}
        </ContextMenuItem>
        <ContextMenuSeparator className="bg-gray-700" />
        <ContextMenuItem
          onClick={() => assignToolToButton(0, "Length", { toggle: true })}
          className="gap-2 focus:bg-gray-800 focus:text-white cursor-pointer"
        >
          <Ruler size={16} />
          <span className="flex-1">Length</span>
          {activeTool === "Length" && <span className="ml-auto text-blue-400 text-xs">●</span>}
        </ContextMenuItem>
        <ContextMenuItem
          onClick={() => assignToolToButton(0, "Ellipse", { toggle: true })}
          className="gap-2 focus:bg-gray-800 focus:text-white cursor-pointer"
        >
          <Circle size={16} />
          <span className="flex-1">Elliptical (HU)</span>
          {activeTool === "Ellipse" && <span className="ml-auto text-blue-400 text-xs">●</span>}
        </ContextMenuItem>
        <ContextMenuItem
          onClick={() => assignToolToButton(0, "SpineLabeling", { toggle: true })}
          className="gap-2 focus:bg-gray-800 focus:text-white cursor-pointer"
        >
          <Ruler size={16} />
          <span className="flex-1">Spine Labeling</span>
          {activeTool === "SpineLabeling" && <span className="ml-auto text-blue-400 text-xs">●</span>}
        </ContextMenuItem>
        <ContextMenuSeparator className="bg-gray-700" />
        <ContextMenuItem
          onClick={undo}
          disabled={!canUndo}
          className="gap-2 focus:bg-gray-800 focus:text-white cursor-pointer"
        >
          <Undo2 size={16} />
          <span>History</span>
        </ContextMenuItem>
        <ContextMenuItem
          onClick={() => {
            if (caseData?._id) {
              openReportInSingleWindow(caseData._id);
            }
          }}
          className="gap-2 focus:bg-gray-800 focus:text-white cursor-pointer"
        >
          <ScrollText size={16} />
          <span>Report</span>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

export default DicomViewer;
