import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import {
  applyWindowLevel,
  type ObliquePlane,
  type VolumeData,
  cross,
  dot,
  normalize,
  sampleObliquePlane,
  trilinearInterpolation,
} from "@/lib/mpr";
import {
  useViewerContext,
  type Annotation,
  type MouseButton,
  type ViewerTool,
} from "../ViewerLayout";

interface ObliqueMPRViewerProps {
  volume: VolumeData;
  className?: string;
  /** When provided, sync mode is controlled from parent (e.g. header). */
  syncMode?: SyncMode;
  onSyncModeChange?: (mode: SyncMode) => void;
  /** Ref to register the "Sync Now" callback when in manual mode (called from header). */
  syncNowCallbackRef?: MutableRefObject<(() => void) | null>;
  /** Ref to register the reset callback so the global Reset button can reset 3D MPR. */
  resetCallbackRef?: MutableRefObject<(() => void) | null>;
}

type PlaneOrientation = "Axial" | "Coronal" | "Sagittal";
type Vec3 = [number, number, number];
type Matrix3 = [
  number, number, number,
  number, number, number,
  number, number, number,
];
type SyncMode = "auto" | "manual" | "none";

interface RotationState {
  matrix: Matrix3;
}

interface PaneSyncState {
  crosshair: Vec3;
  rotation: RotationState;
}

interface PlaneDefinition {
  plane: ObliquePlane;
  baseWidth: number;
  baseHeight: number;
  uMmPerVoxel: number;
  vMmPerVoxel: number;
}

interface PaneMetrics {
  drawX: number;
  drawY: number;
  drawWidth: number;
  drawHeight: number;
  sampleWidth: number;
  sampleHeight: number;
  handleX: number;
  handleY: number;
  lines: PaneLineMetric[];
}

interface DragState {
  mode: "translate" | "line" | "rotate-line";
  pane: PlaneOrientation;
  targetPlane?: PlaneOrientation;
  lastX: number;
  lastY: number;
  lastAngle?: number;
  centerX?: number;
  centerY?: number;
  axis?: Vec3;
}

interface PaneBallMetric {
  centerX: number;
  centerY: number;
  radius: number;
}

interface PaneLineMetric {
  plane: PlaneOrientation;
  dirX: number;
  dirY: number;
  anchorX: number;
  anchorY: number;
  balls: PaneBallMetric[];
}

interface PaneWheelAccumulator {
  stepBudget: number;
  direction: -1 | 0 | 1;
}

interface ActiveAnnotationDraft {
  paneId: PlaneOrientation;
  annotation: Annotation;
  paneState: PaneSyncState;
}

interface PaneAnnotationRecord {
  annotation: Annotation;
  paneState: PaneSyncState;
}

const PLANE_ORDER: PlaneOrientation[] = ["Axial", "Coronal", "Sagittal"];
const SCOUT_COLORS: Record<PlaneOrientation, string> = {
  Axial: "#00ff00",
  Coronal: "#ffff00",
  Sagittal: "#00ffff",
};

// Per-pane 2D viewport transform applied on top of the resampled slice.
interface PaneViewTransform {
  panX: number; // px offset
  panY: number; // px offset
  zoom: number; // 1 = fit-to-pane
  rotation: number; // in-plane view rotation, degrees
  windowCenter: number | null; // null => volume default
  windowWidth: number | null; // null => volume default
}

const DEFAULT_PANE_TRANSFORM: PaneViewTransform = {
  panX: 0,
  panY: 0,
  zoom: 1,
  rotation: 0,
  windowCenter: null,
  windowWidth: null,
};

const createPaneTransformMap = (): Record<PlaneOrientation, PaneViewTransform> => ({
  Axial: { ...DEFAULT_PANE_TRANSFORM },
  Coronal: { ...DEFAULT_PANE_TRANSFORM },
  Sagittal: { ...DEFAULT_PANE_TRANSFORM },
});

// Spine labeling vertebra sequence (mirrors the normal 2D viewer).
const CERVICAL_LABELS = ["C1", "C2", "C3", "C4", "C5", "C6", "C7"];
const THORACIC_LABELS = [
  "T1", "T2", "T3", "T4", "T5", "T6",
  "T7", "T8", "T9", "T10", "T11", "T12",
];
const LUMBAR_LABELS = ["L1", "L2", "L3", "L4", "L5"];
const SPINE_LABEL_COLOR = "#f59e0b";

const ROTATION_CURSOR_SVG = `<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'><g fill='none' stroke='black' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'><path d='M6 14a8 8 0 0 1 13.66-5.66'/><path d='M6 14a8 8 0 0 0 13.66 5.66'/><path d='M19.66 8.34L19.66 4.34L23.66 4.34'/><path d='M8.34 19.66L8.34 23.66L4.34 23.66'/></g><g fill='none' stroke='white' stroke-width='1.2' stroke-linecap='round' stroke-linejoin='round'><path d='M6 14a8 8 0 0 1 13.66-5.66'/><path d='M6 14a8 8 0 0 0 13.66 5.66'/><path d='M19.66 8.34L19.66 4.34L23.66 4.34'/><path d='M8.34 19.66L8.34 23.66L4.34 23.66'/></g></svg>`;
const ROTATION_CURSOR = `url("data:image/svg+xml;utf8,${encodeURIComponent(ROTATION_CURSOR_SVG)}") 14 14, grab`;
const DRAWING_TOOLS: ViewerTool[] = [
  "Length",
  "Ellipse",
  "Rectangle",
  "Freehand",
  "Angle",
  "CobbsAngle",
];

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

const calculateAngle = (
  p1: { x: number; y: number },
  vertex: { x: number; y: number },
  p2: { x: number; y: number },
): number => {
  const vec1 = { x: p1.x - vertex.x, y: p1.y - vertex.y };
  const vec2 = { x: p2.x - vertex.x, y: p2.y - vertex.y };
  const dotProduct = vec1.x * vec2.x + vec1.y * vec2.y;
  const crossProduct = vec1.x * vec2.y - vec1.y * vec2.x;
  return (Math.atan2(Math.abs(crossProduct), dotProduct) * 180) / Math.PI;
};

const calculateCobbsAngle = (
  line1Start: { x: number; y: number },
  line1End: { x: number; y: number },
  line2Start: { x: number; y: number },
  line2End: { x: number; y: number },
): number => {
  const vec1 = { x: line1End.x - line1Start.x, y: line1End.y - line1Start.y };
  const vec2 = { x: line2End.x - line2Start.x, y: line2End.y - line2Start.y };
  const len1 = Math.hypot(vec1.x, vec1.y);
  const len2 = Math.hypot(vec2.x, vec2.y);
  if (len1 === 0 || len2 === 0) return 0;
  const dotProduct = (vec1.x * vec2.x + vec1.y * vec2.y) / (len1 * len2);
  let angleDeg = (Math.acos(Math.max(-1, Math.min(1, dotProduct))) * 180) / Math.PI;
  if (angleDeg > 90) angleDeg = 180 - angleDeg;
  return angleDeg;
};

const DELETE_HANDLE_RADIUS = 8;

const distToSegment = (
  px: number,
  py: number,
  a: { x: number; y: number },
  b: { x: number; y: number },
): number => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - a.x, py - a.y);
  let t = ((px - a.x) * dx + (py - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
};

const displayBounds = (pts: { x: number; y: number }[]) => {
  if (pts.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  pts.forEach((pt) => {
    minX = Math.min(minX, pt.x);
    minY = Math.min(minY, pt.y);
    maxX = Math.max(maxX, pt.x);
    maxY = Math.max(maxY, pt.y);
  });
  return { minX, minY, maxX, maxY };
};

// Position of the little "X" delete handle for a selected annotation. Shared by
// the renderer and the hit-tester so both agree on where it sits.
const deleteHandlePosition = (
  pts: { x: number; y: number }[],
  drawX: number,
  drawY: number,
  drawWidth: number,
  drawHeight: number,
): { x: number; y: number } | null => {
  const bounds = displayBounds(pts);
  if (!bounds) return null;
  return {
    x: clamp(bounds.maxX + 12, drawX + 8, drawX + drawWidth - 8),
    y: clamp(bounds.minY - 12, drawY + 8, drawY + drawHeight - 8),
  };
};

// Returns true when (mx, my) lands close enough to the drawn geometry of an
// annotation (in pane display/canvas coordinates) to count as a selection.
const isAnnotationHit = (
  annotation: Annotation,
  dispPts: { x: number; y: number }[],
  mx: number,
  my: number,
  threshold: number,
): boolean => {
  switch (annotation.type) {
    case "Text": {
      const p = dispPts[0];
      if (!p) return false;
      const fontSize = annotation.textSize ?? 18;
      const width = Math.max(24, (annotation.text || "Text").length * fontSize * 0.55);
      return (
        mx >= p.x - 6 &&
        mx <= p.x + width + 6 &&
        my >= p.y - fontSize - 4 &&
        my <= p.y + 8
      );
    }
    case "HU": {
      const p = dispPts[0];
      return !!p && Math.hypot(mx - p.x, my - p.y) <= threshold + 6;
    }
    case "Length": {
      if (dispPts.length < 2) return false;
      return distToSegment(mx, my, dispPts[0], dispPts[1]) <= threshold;
    }
    case "Freehand": {
      for (let i = 0; i < dispPts.length - 1; i += 1) {
        if (distToSegment(mx, my, dispPts[i], dispPts[i + 1]) <= threshold) return true;
      }
      return false;
    }
    case "Angle": {
      if (dispPts.length < 2) return false;
      if (distToSegment(mx, my, dispPts[0], dispPts[1]) <= threshold) return true;
      return (
        dispPts.length >= 3 && distToSegment(mx, my, dispPts[1], dispPts[2]) <= threshold
      );
    }
    case "CobbsAngle": {
      if (dispPts.length < 2) return false;
      if (distToSegment(mx, my, dispPts[0], dispPts[1]) <= threshold) return true;
      return (
        dispPts.length >= 4 && distToSegment(mx, my, dispPts[2], dispPts[3]) <= threshold
      );
    }
    case "Rectangle": {
      if (dispPts.length < 2) return false;
      const [a, b] = dispPts;
      const tl = { x: a.x, y: a.y };
      const tr = { x: b.x, y: a.y };
      const br = { x: b.x, y: b.y };
      const bl = { x: a.x, y: b.y };
      return (
        distToSegment(mx, my, tl, tr) <= threshold ||
        distToSegment(mx, my, tr, br) <= threshold ||
        distToSegment(mx, my, br, bl) <= threshold ||
        distToSegment(mx, my, bl, tl) <= threshold
      );
    }
    case "Ellipse": {
      if (dispPts.length < 2) return false;
      const [a, b] = dispPts;
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      const rx = Math.abs(b.x - a.x) / 2;
      const ry = Math.abs(b.y - a.y) / 2;
      if (rx < 1 || ry < 1) return false;
      const norm = Math.sqrt(((mx - cx) / rx) ** 2 + ((my - cy) / ry) ** 2);
      const tol = threshold / Math.min(rx, ry);
      return Math.abs(norm - 1) <= tol;
    }
    default:
      return false;
  }
};

const IDENTITY_MATRIX: Matrix3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

const cloneMatrix = (m: Matrix3): Matrix3 => [
  m[0], m[1], m[2],
  m[3], m[4], m[5],
  m[6], m[7], m[8],
];

const applyMatrix = (m: Matrix3, v: Vec3): Vec3 => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];

const multiplyMatrix = (a: Matrix3, b: Matrix3): Matrix3 => [
  a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
  a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
  a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
  a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
  a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
  a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
  a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
  a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
  a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
];

const axisAngleMatrix = (axis: Vec3, angleDeg: number): Matrix3 => {
  const magnitude = Math.hypot(axis[0], axis[1], axis[2]);
  if (magnitude < 1e-8) return cloneMatrix(IDENTITY_MATRIX);
  const nx = axis[0] / magnitude;
  const ny = axis[1] / magnitude;
  const nz = axis[2] / magnitude;
  const ang = (angleDeg * Math.PI) / 180;
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const C = 1 - c;
  return [
    c + nx * nx * C,      nx * ny * C - nz * s, nx * nz * C + ny * s,
    ny * nx * C + nz * s, c + ny * ny * C,      ny * nz * C - nx * s,
    nz * nx * C - ny * s, nz * ny * C + nx * s, c + nz * nz * C,
  ];
};

const identityRotation = (): RotationState => ({
  matrix: cloneMatrix(IDENTITY_MATRIX),
});

const addVec = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const subVec = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scaleVec = (v: Vec3, scalar: number): Vec3 => [v[0] * scalar, v[1] * scalar, v[2] * scalar];
const cloneVec3 = (value: Vec3): Vec3 => [value[0], value[1], value[2]];
const cloneRotation = (value: RotationState): RotationState => ({
  matrix: cloneMatrix(value.matrix),
});
const equalVec3 = (a: Vec3, b: Vec3) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const equalMatrix = (a: Matrix3, b: Matrix3, tolerance = 1e-6) => {
  for (let i = 0; i < 9; i += 1) {
    if (Math.abs(a[i] - b[i]) > tolerance) return false;
  }
  return true;
};
const equalRotation = (a: RotationState, b: RotationState) =>
  equalMatrix(a.matrix, b.matrix);
const clonePaneSyncState = (value: PaneSyncState): PaneSyncState => ({
  crosshair: cloneVec3(value.crosshair),
  rotation: cloneRotation(value.rotation),
});
const approximatelyEqual = (a: number, b: number, tolerance = 1e-3) =>
  Math.abs(a - b) <= tolerance;
const equalPaneSyncState = (a: PaneSyncState, b: PaneSyncState) =>
  approximatelyEqual(a.crosshair[0], b.crosshair[0]) &&
  approximatelyEqual(a.crosshair[1], b.crosshair[1]) &&
  approximatelyEqual(a.crosshair[2], b.crosshair[2]) &&
  equalMatrix(a.rotation.matrix, b.rotation.matrix, 1e-3);
const createPaneSyncStateMap = (
  crosshair: Vec3,
  rotation: RotationState,
): Record<PlaneOrientation, PaneSyncState> => ({
  Axial: { crosshair: cloneVec3(crosshair), rotation: cloneRotation(rotation) },
  Coronal: { crosshair: cloneVec3(crosshair), rotation: cloneRotation(rotation) },
  Sagittal: { crosshair: cloneVec3(crosshair), rotation: cloneRotation(rotation) },
});

const clampToVolume = (point: Vec3, volume: VolumeData): Vec3 => {
  const [cols, rows, slices] = volume.dimensions;
  return [
    clamp(point[0], 0, cols - 1),
    clamp(point[1], 0, rows - 1),
    clamp(point[2], 0, slices - 1),
  ];
};

const getPlaneBaseVectors = (
  orientation: PlaneOrientation,
  volume: VolumeData,
): { normal: Vec3; u: Vec3; v: Vec3; width: number; height: number } => {
  const [cols, rows, slices] = volume.dimensions;
  if (orientation === "Axial") {
    return {
      normal: [0, 0, 1],
      u: [1, 0, 0],
      v: [0, 1, 0],
      width: cols,
      height: rows,
    };
  }
  if (orientation === "Coronal") {
    return {
      normal: [0, 1, 0],
      u: [1, 0, 0],
      v: [0, 0, -1],
      width: cols,
      height: slices,
    };
  }
  return {
    normal: [1, 0, 0],
    u: [0, 1, 0],
    v: [0, 0, -1],
    width: rows,
    height: slices,
  };
};

export function ObliqueMPRViewer({
  volume,
  className = "",
  syncMode: controlledSyncMode,
  onSyncModeChange,
  syncNowCallbackRef,
  resetCallbackRef,
}: ObliqueMPRViewerProps) {
  const { activeTool, setActiveTool, mouseBindings } = useViewerContext();
  const [volumeCols, volumeRows, volumeSlices] = volume.dimensions;
  const paneContainerRefs = useRef<Record<PlaneOrientation, HTMLDivElement | null>>({
    Axial: null,
    Coronal: null,
    Sagittal: null,
  });
  const paneCursorRef = useRef<Record<PlaneOrientation, { x: number; y: number } | null>>({
    Axial: null,
    Coronal: null,
    Sagittal: null,
  });
  const paneCanvasRefs = useRef<Record<PlaneOrientation, HTMLCanvasElement | null>>({
    Axial: null,
    Coronal: null,
    Sagittal: null,
  });
  const paneOffscreenRefs = useRef<Partial<Record<PlaneOrientation, HTMLCanvasElement>>>({});
  const paneSampleKeyRef = useRef<Partial<Record<PlaneOrientation, string>>>({});
  const paneMetricsRef = useRef<Partial<Record<PlaneOrientation, PaneMetrics>>>({});
  const paneRenderFrameRef = useRef<Partial<Record<PlaneOrientation, number>>>({});
  const dragStateRef = useRef<DragState | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const wheelAnimationFrameRef = useRef<number | null>(null);
  const interactionTimeoutRef = useRef<number | null>(null);
  const wheelAccumulatorRef = useRef<Record<PlaneOrientation, PaneWheelAccumulator>>({
    Axial: { stepBudget: 0, direction: 0 },
    Coronal: { stepBudget: 0, direction: 0 },
    Sagittal: { stepBudget: 0, direction: 0 },
  });
  const interactionToolRef = useRef<ViewerTool | null>(null);
  const currentAnnotationRef = useRef<ActiveAnnotationDraft | null>(null);
  const isToolDraggingRef = useRef(false);
  const angleClickCountRef = useRef(0);
  const [annotationRenderTick, setAnnotationRenderTick] = useState(0);
  const [paneAnnotations, setPaneAnnotations] = useState<
    Record<PlaneOrientation, PaneAnnotationRecord[]>
  >({
    Axial: [],
    Coronal: [],
    Sagittal: [],
  });
  const paneAnnotationsRef = useRef(paneAnnotations);
  paneAnnotationsRef.current = paneAnnotations;

  // Currently selected annotation (for showing the delete handle / keyboard delete).
  const [selectedAnnotation, setSelectedAnnotation] = useState<{
    paneId: PlaneOrientation;
    id: string;
  } | null>(null);
  const selectedAnnotationRef = useRef(selectedAnnotation);
  selectedAnnotationRef.current = selectedAnnotation;

  // Active drag-to-move of an existing annotation. Holds the grab point and a
  // snapshot of the annotation's points so movement is a pure translation.
  const annotationDragRef = useRef<{
    paneId: PlaneOrientation;
    id: string;
    startPanePoint: { x: number; y: number };
    originalPoints: { x: number; y: number }[];
    moved: boolean;
  } | null>(null);

  // Per-pane 2D viewport transform (Pan / Zoom / Rotate / Window-Level).
  const [paneViewTransforms, setPaneViewTransforms] = useState<
    Record<PlaneOrientation, PaneViewTransform>
  >(createPaneTransformMap);
  const paneViewTransformsRef = useRef(paneViewTransforms);
  paneViewTransformsRef.current = paneViewTransforms;

  // Active Pan/Zoom/Contrast/FreeRotate drag.
  const viewDragRef = useRef<{
    paneId: PlaneOrientation;
    tool: ViewerTool;
    lastX: number;
    lastY: number;
    centerX: number;
    centerY: number;
    lastAngle: number | null;
  } | null>(null);

  // ---- Spine labeling state (mirrors the normal 2D viewer) ----
  const [spineLabelingModalOpen, setSpineLabelingModalOpen] = useState(false);
  const [spineStartLabel, setSpineStartLabel] = useState("C1");
  const [spineDirection, setSpineDirection] = useState<"Descend" | "Ascend">("Descend");
  const [spineIncludeL6, setSpineIncludeL6] = useState(false);
  const [spineSessionActive, setSpineSessionActive] = useState(false);
  const [spineNextLabelIndex, setSpineNextLabelIndex] = useState<number | null>(null);
  const [spineInitialLabelIndex, setSpineInitialLabelIndex] = useState<number | null>(null);
  const spinePlacementStackRef = useRef<{ paneId: PlaneOrientation; id: string }[]>([]);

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

  const nextSpineLabel =
    spineNextLabelIndex === null ? null : spineLabelSequence[spineNextLabelIndex] ?? null;
  const canStartSpineLabeling = spineLabelSequence.includes(spineStartLabel);
  const spinePanelVisible = activeTool === "SpineLabeling" && !spineLabelingModalOpen;

  // Refs so mouse handlers read the latest spine state without re-creating callbacks.
  const spineSessionActiveRef = useRef(spineSessionActive);
  spineSessionActiveRef.current = spineSessionActive;
  const spineNextLabelIndexRef = useRef(spineNextLabelIndex);
  spineNextLabelIndexRef.current = spineNextLabelIndex;
  const spineDirectionRef = useRef(spineDirection);
  spineDirectionRef.current = spineDirection;
  const spineLabelSequenceRef = useRef(spineLabelSequence);
  spineLabelSequenceRef.current = spineLabelSequence;
  const spineInitialLabelIndexRef = useRef(spineInitialLabelIndex);
  spineInitialLabelIndexRef.current = spineInitialLabelIndex;

  // In-progress text annotation: shows a floating input so the user can type the
  // label, instead of stamping a hard-coded "Text" string onto the slice.
  const [textDraft, setTextDraft] = useState<{
    paneId: PlaneOrientation;
    panePoint: { x: number; y: number };
    paneState: PaneSyncState;
    localX: number;
    localY: number;
  } | null>(null);
  const [textDraftValue, setTextDraftValue] = useState("");
  const textDraftInputRef = useRef<HTMLInputElement>(null);

  const volumeCenter = useMemo<Vec3>(
    () => [volumeCols / 2, volumeRows / 2, volumeSlices / 2],
    [volumeCols, volumeRows, volumeSlices],
  );

  const [majorPane, setMajorPane] = useState<PlaneOrientation>("Axial");
  const [activePane, setActivePane] = useState<PlaneOrientation>("Axial");
  const [layoutTick, setLayoutTick] = useState(0);
  const [isInteracting, setIsInteracting] = useState(false);
  const [internalSyncMode, setInternalSyncMode] = useState<SyncMode>("auto");
  const syncMode = controlledSyncMode ?? internalSyncMode;
  const setSyncMode = onSyncModeChange ?? setInternalSyncMode;
  const [autoSyncState, setAutoSyncState] = useState<PaneSyncState>(() => ({
    crosshair: cloneVec3(volumeCenter),
    rotation: identityRotation(),
  }));
  const [manualPaneStates, setManualPaneStates] = useState<
    Record<PlaneOrientation, PaneSyncState>
  >(() => createPaneSyncStateMap(volumeCenter, identityRotation()));

  useEffect(() => {
    setAutoSyncState({
      crosshair: cloneVec3(volumeCenter),
      rotation: identityRotation(),
    });
    setManualPaneStates(createPaneSyncStateMap(volumeCenter, identityRotation()));
    setSyncMode("auto");
    setMajorPane("Axial");
    setActivePane("Axial");
  }, [volumeCenter, setSyncMode]);

  const paneSyncStates = useMemo<Record<PlaneOrientation, PaneSyncState>>(() => {
    if (syncMode === "auto") {
      // Crosshair is shared in auto mode, but rotation is per-pane so the
      // source pane (the one being interacted with) can stay still while the
      // other two reorient.
      return {
        Axial: { crosshair: autoSyncState.crosshair, rotation: manualPaneStates.Axial.rotation },
        Coronal: { crosshair: autoSyncState.crosshair, rotation: manualPaneStates.Coronal.rotation },
        Sagittal: { crosshair: autoSyncState.crosshair, rotation: manualPaneStates.Sagittal.rotation },
      };
    }
    // manual and none: each pane has its own state (none = no syncing between them)
    return manualPaneStates;
  }, [autoSyncState, manualPaneStates, syncMode]);
  const paneSyncStatesRef = useRef(paneSyncStates);
  paneSyncStatesRef.current = paneSyncStates;

  const beginInteraction = useCallback(() => {
    setIsInteracting((prev) => (prev ? prev : true));
    if (interactionTimeoutRef.current !== null) {
      window.clearTimeout(interactionTimeoutRef.current);
    }
    interactionTimeoutRef.current = window.setTimeout(() => {
      interactionTimeoutRef.current = null;
      setIsInteracting(false);
    }, 90);
  }, []);

  const requestAnnotationRender = useCallback(() => {
    setAnnotationRenderTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    currentAnnotationRef.current = null;
    interactionToolRef.current = null;
    isToolDraggingRef.current = false;
    angleClickCountRef.current = 0;
    annotationDragRef.current = null;
    requestAnnotationRender();
  }, [activeTool, requestAnnotationRender]);

  // Keep the chosen start label valid when the L6 toggle changes the sequence.
  useEffect(() => {
    if (spineLabelSequence.includes(spineStartLabel)) return;
    setSpineStartLabel("C1");
  }, [spineLabelSequence, spineStartLabel]);

  // Open the spine config modal when the tool is selected; tear down on exit.
  useEffect(() => {
    if (activeTool === "SpineLabeling") {
      setSpineLabelingModalOpen(true);
      setSpineSessionActive(false);
      setSpineNextLabelIndex(null);
      setSpineInitialLabelIndex(null);
      setSelectedAnnotation(null);
    } else {
      setSpineLabelingModalOpen(false);
      setSpineSessionActive(false);
      setSpineNextLabelIndex(null);
      setSpineInitialLabelIndex(null);
    }
  }, [activeTool]);

  const setPaneCrosshair = useCallback(
    (paneId: PlaneOrientation, nextCrosshair: Vec3) => {
      const clamped = clampToVolume(nextCrosshair, volume);
      if (syncMode === "auto") {
        setAutoSyncState((prev) =>
          equalVec3(prev.crosshair, clamped)
            ? prev
            : {
                ...prev,
                crosshair: clamped,
              },
        );
        return;
      }
      setManualPaneStates((prev) =>
        equalVec3(prev[paneId].crosshair, clamped)
          ? prev
          : {
              ...prev,
              [paneId]: {
                ...prev[paneId],
                crosshair: clamped,
              },
            },
      );
    },
    [syncMode, volume],
  );

  const setPaneRotation = useCallback(
    (
      paneId: PlaneOrientation,
      srcPane: PlaneOrientation | null,
      updater: (prev: RotationState) => RotationState,
    ) => {
      if (syncMode === "auto") {
        // Rotation around the source pane's normal must leave the source pane
        // unchanged — rotate the other two panes instead. With no source pane,
        // rotate all three together.
        setManualPaneStates((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const pane of PLANE_ORDER) {
            if (pane === srcPane) continue;
            const nextRotation = updater(prev[pane].rotation);
            if (!equalRotation(prev[pane].rotation, nextRotation)) {
              next[pane] = { ...prev[pane], rotation: nextRotation };
              changed = true;
            }
          }
          return changed ? next : prev;
        });
        return;
      }
      setManualPaneStates((prev) => {
        const nextRotation = updater(prev[paneId].rotation);
        return equalRotation(prev[paneId].rotation, nextRotation)
          ? prev
          : {
              ...prev,
              [paneId]: {
                ...prev[paneId],
                rotation: nextRotation,
              },
            };
      });
    },
    [syncMode],
  );

  const handleManualSyncNow = useCallback(() => {
    if (syncMode !== "manual") return;
    const source = manualPaneStates[activePane] ?? manualPaneStates.Axial;
    setManualPaneStates(
      createPaneSyncStateMap(source.crosshair, source.rotation),
    );
  }, [activePane, manualPaneStates, syncMode]);

  // When sync mode is controlled from parent (e.g. header), apply same transition logic
  const prevControlledRef = useRef<SyncMode | undefined>(undefined);
  useEffect(() => {
    if (controlledSyncMode === undefined) return;
    if (prevControlledRef.current === controlledSyncMode) return;
    const prev = prevControlledRef.current;
    prevControlledRef.current = controlledSyncMode;
    if (controlledSyncMode === "manual" || controlledSyncMode === "none") {
      // Per-pane rotations are already current; just sync the crosshair from
      // the shared auto-mode value so each pane starts where the user left off.
      setManualPaneStates((prevStates) => ({
        Axial: { ...prevStates.Axial, crosshair: cloneVec3(autoSyncState.crosshair) },
        Coronal: { ...prevStates.Coronal, crosshair: cloneVec3(autoSyncState.crosshair) },
        Sagittal: { ...prevStates.Sagittal, crosshair: cloneVec3(autoSyncState.crosshair) },
      }));
    } else if (controlledSyncMode === "auto" && (prev === "manual" || prev === "none")) {
      const source = manualPaneStates[activePane] ?? manualPaneStates.Axial;
      // Re-orthogonalize: align all three panes to the active pane's rotation.
      setManualPaneStates(
        createPaneSyncStateMap(source.crosshair, source.rotation),
      );
      setAutoSyncState({
        crosshair: cloneVec3(source.crosshair),
        rotation: cloneRotation(source.rotation),
      });
    }
  }, [controlledSyncMode, activePane, autoSyncState, manualPaneStates]);

  // Register Sync Now callback for header when in manual mode
  useEffect(() => {
    if (!syncNowCallbackRef) return;
    if (syncMode === "manual") {
      syncNowCallbackRef.current = handleManualSyncNow;
    }
    return () => {
      syncNowCallbackRef.current = null;
    };
  }, [syncMode, syncNowCallbackRef, handleManualSyncNow]);

  const handleReset = useCallback(() => {
    setAutoSyncState({
      crosshair: cloneVec3(volumeCenter),
      rotation: identityRotation(),
    });
    setManualPaneStates(createPaneSyncStateMap(volumeCenter, identityRotation()));
    setPaneAnnotations({ Axial: [], Coronal: [], Sagittal: [] });
    setSelectedAnnotation(null);
    setTextDraft(null);
    setTextDraftValue("");
    setPaneViewTransforms(createPaneTransformMap());
    annotationDragRef.current = null;
    viewDragRef.current = null;
    spinePlacementStackRef.current = [];
    setSyncMode("auto");
    setMajorPane("Axial");
    setActivePane("Axial");
    PLANE_ORDER.forEach((paneId) => {
      wheelAccumulatorRef.current[paneId].direction = 0;
      wheelAccumulatorRef.current[paneId].stepBudget = 0;
      paneCursorRef.current[paneId] = null;
    });
    dragStateRef.current = null;
  }, [setSyncMode, volumeCenter]);

  useEffect(() => {
    if (!resetCallbackRef) return;
    resetCallbackRef.current = handleReset;
    return () => {
      if (resetCallbackRef.current === handleReset) {
        resetCallbackRef.current = null;
      }
    };
  }, [resetCallbackRef, handleReset]);

  const planes = useMemo<Record<PlaneOrientation, PlaneDefinition>>(() => {
    const definitions = {} as Record<PlaneOrientation, PlaneDefinition>;
    PLANE_ORDER.forEach((planeId) => {
      const paneState = paneSyncStates[planeId];
      const base = getPlaneBaseVectors(planeId, volume);
      const rotMatrix = paneState.rotation.matrix;
      const rotatedNormal = normalize(applyMatrix(rotMatrix, base.normal)) as Vec3;
      const rotatedU = normalize(applyMatrix(rotMatrix, base.u)) as Vec3;
      const rotatedV = normalize(applyMatrix(rotMatrix, base.v)) as Vec3;
      const [spX, spY, spZ] = volume.spacing;
      const uMmPerVoxel = Math.hypot(
        rotatedU[0] * spX,
        rotatedU[1] * spY,
        rotatedU[2] * spZ,
      );
      const vMmPerVoxel = Math.hypot(
        rotatedV[0] * spX,
        rotatedV[1] * spY,
        rotatedV[2] * spZ,
      );

      // Keep sampling planes centered in view; only move them along their normal.
      const normalOffset = dot(
        subVec(paneState.crosshair, volumeCenter),
        rotatedNormal,
      );
      const planeOrigin = clampToVolume(
        addVec(volumeCenter, scaleVec(rotatedNormal, normalOffset)),
        volume,
      );

      definitions[planeId] = {
        plane: {
          origin: planeOrigin,
          normal: rotatedNormal,
          u: rotatedU,
          v: rotatedV,
          rotation: 0,
        },
        baseWidth: base.width,
        baseHeight: base.height,
        uMmPerVoxel,
        vMmPerVoxel,
      };
    });
    return definitions;
  }, [paneSyncStates, volume, volumeCenter]);
  const planesRef = useRef(planes);
  planesRef.current = planes;

  const resolveToolForButton = useCallback(
    (button: number): ViewerTool | null => {
      const mouseButton = button as MouseButton;
      const boundTool = mouseBindings[mouseButton];
      if ((mouseButton === 1 || mouseButton === 2) && !boundTool) {
        return null;
      }
      return boundTool ?? activeTool;
    },
    [activeTool, mouseBindings],
  );

  const updatePaneTransform = useCallback(
    (paneId: PlaneOrientation, updater: (prev: PaneViewTransform) => PaneViewTransform) => {
      setPaneViewTransforms((prev) => ({ ...prev, [paneId]: updater(prev[paneId]) }));
    },
    [],
  );

  // Convert client coordinates to the pane's *unrotated* local space, undoing
  // the in-plane view rotation so all geometry math stays rotation-agnostic.
  const toUnrotatedLocal = useCallback(
    (
      paneId: PlaneOrientation,
      clientX: number,
      clientY: number,
    ): { x: number; y: number; rect: DOMRect } | null => {
      const container = paneContainerRefs.current[paneId];
      if (!container) return null;
      const rect = container.getBoundingClientRect();
      let x = clientX - rect.left;
      let y = clientY - rect.top;
      const rotation = paneViewTransformsRef.current[paneId]?.rotation ?? 0;
      if (rotation) {
        const cx = container.clientWidth / 2;
        const cy = container.clientHeight / 2;
        const rad = (-rotation * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const dx = x - cx;
        const dy = y - cy;
        x = cx + dx * cos - dy * sin;
        y = cy + dx * sin + dy * cos;
      }
      return { x, y, rect };
    },
    [],
  );

  const screenToPanePoint = useCallback(
    (
      paneId: PlaneOrientation,
      clientX: number,
      clientY: number,
    ): { x: number; y: number } | null => {
      const metrics = paneMetricsRef.current[paneId];
      const pane = planesRef.current[paneId];
      const local = toUnrotatedLocal(paneId, clientX, clientY);
      if (!metrics || !pane || !local) return null;

      const localX = local.x;
      const localY = local.y;
      if (
        localX < metrics.drawX ||
        localX > metrics.drawX + metrics.drawWidth ||
        localY < metrics.drawY ||
        localY > metrics.drawY + metrics.drawHeight
      ) {
        return null;
      }
      const boundedX = clamp(localX, metrics.drawX, metrics.drawX + metrics.drawWidth);
      const boundedY = clamp(localY, metrics.drawY, metrics.drawY + metrics.drawHeight);
      const baseWidthSpan = Math.max(1, pane.baseWidth - 1);
      const baseHeightSpan = Math.max(1, pane.baseHeight - 1);

      return {
        x: ((boundedX - metrics.drawX) / metrics.drawWidth - 0.5) * baseWidthSpan,
        y: ((boundedY - metrics.drawY) / metrics.drawHeight - 0.5) * baseHeightSpan,
      };
    },
    [toUnrotatedLocal],
  );

  const getHUAtPanePoint = useCallback(
    (paneId: PlaneOrientation, point: { x: number; y: number }): number => {
      const pane = planesRef.current[paneId];
      const origin = pane.plane.origin as Vec3;
      const voxel = addVec(
        addVec(origin, scaleVec(pane.plane.u as Vec3, point.x)),
        scaleVec(pane.plane.v as Vec3, point.y),
      );
      return Math.round(trilinearInterpolation(volume, voxel[0], voxel[1], voxel[2]));
    },
    [volume],
  );

  const commitPaneAnnotation = useCallback(
    (
      paneId: PlaneOrientation,
      annotation: Annotation,
      paneState: PaneSyncState,
    ) => {
      setPaneAnnotations((prev) => ({
        ...prev,
        [paneId]: [
          ...prev[paneId],
          {
            annotation: {
              ...annotation,
              index: prev[paneId].length + 1,
            },
            paneState: clonePaneSyncState(paneState),
          },
        ],
      }));
    },
    [],
  );

  const deleteAnnotation = useCallback(
    (paneId: PlaneOrientation, id: string) => {
      setPaneAnnotations((prev) => ({
        ...prev,
        [paneId]: prev[paneId].filter((record) => record.annotation.id !== id),
      }));
      setSelectedAnnotation((sel) => (sel && sel.id === id ? null : sel));
      requestAnnotationRender();
    },
    [requestAnnotationRender],
  );

  // ---- Spine labeling handlers ----
  const placeSpineLabel = useCallback(
    (paneId: PlaneOrientation, panePoint: { x: number; y: number }) => {
      const sequence = spineLabelSequenceRef.current;
      const index = spineNextLabelIndexRef.current;
      if (index === null) return;
      const label = sequence[index];
      if (!label) return;

      const id = Math.random().toString(36).slice(2, 11);
      commitPaneAnnotation(
        paneId,
        {
          id,
          type: "Text",
          points: [panePoint],
          text: label,
          color: SPINE_LABEL_COLOR,
          textSize: 18,
          sourceTool: "SpineLabeling",
        },
        clonePaneSyncState(paneSyncStatesRef.current[paneId]),
      );
      spinePlacementStackRef.current.push({ paneId, id });

      const step = spineDirectionRef.current === "Descend" ? 1 : -1;
      const target = index + step;
      if (target >= 0 && target < sequence.length) {
        setSpineNextLabelIndex(target);
      } else {
        setSpineSessionActive(false);
        setSpineNextLabelIndex(null);
      }
      requestAnnotationRender();
    },
    [commitPaneAnnotation, requestAnnotationRender],
  );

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

  const handleSpineUndo = useCallback(() => {
    const stack = spinePlacementStackRef.current;
    const last = stack[stack.length - 1];
    if (!last) return;
    const record = paneAnnotationsRef.current[last.paneId]?.find(
      (r) => r.annotation.id === last.id,
    );
    stack.pop();
    setPaneAnnotations((prev) => ({
      ...prev,
      [last.paneId]: prev[last.paneId].filter((r) => r.annotation.id !== last.id),
    }));
    const label = record?.annotation.text;
    if (label) {
      const idx = spineLabelSequenceRef.current.indexOf(label);
      if (idx >= 0) {
        setSpineNextLabelIndex(idx);
        setSpineSessionActive(true);
      }
    } else if (spineInitialLabelIndexRef.current !== null) {
      setSpineNextLabelIndex(spineInitialLabelIndexRef.current);
      setSpineSessionActive(true);
    }
    setSelectedAnnotation(null);
    requestAnnotationRender();
  }, [requestAnnotationRender]);

  const handleSpineClearAll = useCallback(() => {
    if (spinePlacementStackRef.current.length === 0) return;
    spinePlacementStackRef.current = [];
    setPaneAnnotations((prev) => ({
      Axial: prev.Axial.filter((r) => r.annotation.sourceTool !== "SpineLabeling"),
      Coronal: prev.Coronal.filter((r) => r.annotation.sourceTool !== "SpineLabeling"),
      Sagittal: prev.Sagittal.filter((r) => r.annotation.sourceTool !== "SpineLabeling"),
    }));
    setSelectedAnnotation(null);
    setSpineNextLabelIndex(spineInitialLabelIndexRef.current);
    setSpineSessionActive(true);
    requestAnnotationRender();
  }, [requestAnnotationRender]);

  const spineLabelCount = useMemo(
    () =>
      PLANE_ORDER.reduce(
        (sum, paneId) =>
          sum +
          paneAnnotations[paneId].filter(
            (r) => r.annotation.sourceTool === "SpineLabeling",
          ).length,
        0,
      ),
    [paneAnnotations],
  );

  const handleTextDraftSubmit = useCallback(() => {
    const value = textDraftValue.trim();
    if (textDraft && value) {
      commitPaneAnnotation(
        textDraft.paneId,
        {
          id: Math.random().toString(36).slice(2, 11),
          type: "Text",
          points: [textDraft.panePoint],
          text: value,
          color: "#00ff00",
          textSize: 18,
        },
        textDraft.paneState,
      );
      requestAnnotationRender();
    }
    setTextDraft(null);
    setTextDraftValue("");
  }, [textDraft, textDraftValue, commitPaneAnnotation, requestAnnotationRender]);

  const handleTextDraftCancel = useCallback(() => {
    setTextDraft(null);
    setTextDraftValue("");
  }, []);

  // Focus the text input as soon as it appears so the user can type immediately.
  useEffect(() => {
    if (!textDraft) return;
    const raf = requestAnimationFrame(() => textDraftInputRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [textDraft]);

  // Delete / Backspace removes the selected annotation (matches normal mode).
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      const selected = selectedAnnotationRef.current;
      if (!selected) return;
      const node = event.target as HTMLElement | null;
      if (
        node &&
        (node.tagName === "INPUT" ||
          node.tagName === "TEXTAREA" ||
          node.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      deleteAnnotation(selected.paneId, selected.id);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [deleteAnnotation]);

  // Hit-test the visible annotations in a pane against a screen point. Returns
  // the topmost annotation hit and whether its delete handle was clicked.
  const hitTestAnnotationInPane = useCallback(
    (
      paneId: PlaneOrientation,
      clientX: number,
      clientY: number,
    ): { id: string; isDeleteHandle: boolean } | null => {
      const metrics = paneMetricsRef.current[paneId];
      const pane = planesRef.current[paneId];
      const local = toUnrotatedLocal(paneId, clientX, clientY);
      if (!metrics || !pane || !local) return null;

      const mx = local.x;
      const my = local.y;
      const baseWidthSpan = Math.max(1, pane.baseWidth - 1);
      const baseHeightSpan = Math.max(1, pane.baseHeight - 1);
      const toDisplay = (point: { x: number; y: number }) => ({
        x: metrics.drawX + (point.x / baseWidthSpan + 0.5) * metrics.drawWidth,
        y: metrics.drawY + (point.y / baseHeightSpan + 0.5) * metrics.drawHeight,
      });

      const currentState = paneSyncStatesRef.current[paneId];
      const records = paneAnnotationsRef.current[paneId].filter((record) =>
        equalPaneSyncState(record.paneState, currentState),
      );
      const selected = selectedAnnotationRef.current;

      for (let i = records.length - 1; i >= 0; i -= 1) {
        const annotation = records[i].annotation;
        const dispPts = annotation.points.map(toDisplay);

        if (
          selected &&
          selected.paneId === paneId &&
          selected.id === annotation.id
        ) {
          const handle = deleteHandlePosition(
            dispPts,
            metrics.drawX,
            metrics.drawY,
            metrics.drawWidth,
            metrics.drawHeight,
          );
          if (
            handle &&
            Math.hypot(mx - handle.x, my - handle.y) <= DELETE_HANDLE_RADIUS + 3
          ) {
            return { id: annotation.id, isDeleteHandle: true };
          }
        }

        if (isAnnotationHit(annotation, dispPts, mx, my, 8)) {
          return { id: annotation.id, isDeleteHandle: false };
        }
      }
      return null;
    },
    [toUnrotatedLocal],
  );

  const renderPaneAnnotations = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      paneId: PlaneOrientation,
      drawX: number,
      drawY: number,
      drawWidth: number,
      drawHeight: number,
      baseWidthSpan: number,
      baseHeightSpan: number,
      pane: PlaneDefinition,
      paneState: PaneSyncState,
    ) => {
      const annotations = paneAnnotations[paneId]
        .filter((record) => equalPaneSyncState(record.paneState, paneState))
        .map((record) => record.annotation);
      const draft =
        currentAnnotationRef.current?.paneId === paneId
          ? [currentAnnotationRef.current.annotation]
          : [];
      const allAnnotations = [...annotations, ...draft];
      if (allAnnotations.length === 0) return;

      const toDisplay = (point: { x: number; y: number }) => ({
        x: drawX + (point.x / baseWidthSpan + 0.5) * drawWidth,
        y: drawY + (point.y / baseHeightSpan + 0.5) * drawHeight,
      });

      allAnnotations.forEach((annotation, index) => {
        const color = annotation.color || "#00ff00";
        ctx.save();
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 1.5;
        ctx.font = "12px sans-serif";

        if (annotation.type === "Length" && annotation.points.length >= 2) {
          const p1 = toDisplay(annotation.points[0]);
          const p2 = toDisplay(annotation.points[1]);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
          const dxMm = (annotation.points[1].x - annotation.points[0].x) * pane.uMmPerVoxel;
          const dyMm = (annotation.points[1].y - annotation.points[0].y) * pane.vMmPerVoxel;
          ctx.fillText(
            `${annotation.index ?? index + 1}: ${Math.hypot(dxMm, dyMm).toFixed(1)} mm`,
            p2.x + 6,
            p2.y + 6,
          );
        } else if (annotation.type === "Ellipse" && annotation.points.length >= 2) {
          const p1 = toDisplay(annotation.points[0]);
          const p2 = toDisplay(annotation.points[1]);
          const centerX = (p1.x + p2.x) / 2;
          const centerY = (p1.y + p2.y) / 2;
          const radiusX = Math.abs(p2.x - p1.x) / 2;
          const radiusY = Math.abs(p2.y - p1.y) / 2;
          if (radiusX > 0 && radiusY > 0) {
            ctx.beginPath();
            ctx.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, 2 * Math.PI);
            ctx.stroke();
          }
        } else if (annotation.type === "Rectangle" && annotation.points.length >= 2) {
          const p1 = toDisplay(annotation.points[0]);
          const p2 = toDisplay(annotation.points[1]);
          ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
        } else if (annotation.type === "Freehand" && annotation.points.length >= 2) {
          const points = annotation.points.map(toDisplay);
          ctx.beginPath();
          ctx.moveTo(points[0].x, points[0].y);
          points.slice(1).forEach((point) => ctx.lineTo(point.x, point.y));
          if (points.length > 2) ctx.closePath();
          ctx.stroke();
        } else if (annotation.type === "HU" && annotation.points.length >= 1) {
          const p = toDisplay(annotation.points[0]);
          ctx.strokeStyle = "#ffff00";
          ctx.fillStyle = "#ffff00";
          ctx.beginPath();
          ctx.moveTo(p.x - 6, p.y);
          ctx.lineTo(p.x + 6, p.y);
          ctx.moveTo(p.x, p.y - 6);
          ctx.lineTo(p.x, p.y + 6);
          ctx.stroke();
          ctx.fillText(
            `${annotation.index ?? index + 1}: ${annotation.huValue ?? "?"} HU`,
            p.x + 10,
            p.y + 4,
          );
        } else if (annotation.type === "Angle" && annotation.points.length >= 2) {
          const points = annotation.points.map(toDisplay);
          ctx.beginPath();
          ctx.moveTo(points[0].x, points[0].y);
          ctx.lineTo(points[1].x, points[1].y);
          ctx.stroke();
          if (annotation.points.length === 3) {
            ctx.beginPath();
            ctx.moveTo(points[1].x, points[1].y);
            ctx.lineTo(points[2].x, points[2].y);
            ctx.stroke();
            const angle = calculateAngle(
              annotation.points[0],
              annotation.points[1],
              annotation.points[2],
            );
            const vec1 = {
              x: points[0].x - points[1].x,
              y: points[0].y - points[1].y,
            };
            const vec2 = {
              x: points[2].x - points[1].x,
              y: points[2].y - points[1].y,
            };
            const startAngle = Math.atan2(vec1.y, vec1.x);
            let delta = Math.atan2(vec2.y, vec2.x) - startAngle;
            while (delta <= -Math.PI) delta += 2 * Math.PI;
            while (delta > Math.PI) delta -= 2 * Math.PI;
            const arcRadius = 20;
            ctx.beginPath();
            ctx.arc(points[1].x, points[1].y, arcRadius, startAngle, startAngle + delta, delta < 0);
            ctx.stroke();
            const midAngle = startAngle + delta / 2;
            ctx.fillText(
              `${annotation.index ?? index + 1}: ${angle.toFixed(1)}°`,
              points[1].x + (arcRadius + 10) * Math.cos(midAngle),
              points[1].y + (arcRadius + 10) * Math.sin(midAngle),
            );
          }
        } else if (annotation.type === "CobbsAngle" && annotation.points.length >= 2) {
          const points = annotation.points.map(toDisplay);
          ctx.beginPath();
          ctx.moveTo(points[0].x, points[0].y);
          ctx.lineTo(points[1].x, points[1].y);
          ctx.stroke();
          if (annotation.points.length >= 4) {
            ctx.beginPath();
            ctx.moveTo(points[2].x, points[2].y);
            ctx.lineTo(points[3].x, points[3].y);
            ctx.stroke();
            const angle = calculateCobbsAngle(
              annotation.points[0],
              annotation.points[1],
              annotation.points[2],
              annotation.points[3],
            );
            const midX = (points[2].x + points[3].x) / 2;
            const midY = (points[2].y + points[3].y) / 2;
            ctx.fillText(
              `${annotation.index ?? index + 1}: Cobb ${angle.toFixed(1)}°`,
              midX + 10,
              midY,
            );
          }
        } else if (annotation.type === "Text" && annotation.points.length >= 1) {
          const p = toDisplay(annotation.points[0]);
          ctx.strokeStyle = "rgba(0, 0, 0, 0.85)";
          ctx.lineWidth = 3;
          ctx.strokeText(annotation.text || "Text", p.x, p.y);
          ctx.fillStyle = annotation.color || "#00ff00";
          ctx.fillText(annotation.text || "Text", p.x, p.y);
        }

        const selected = selectedAnnotationRef.current;
        if (
          selected &&
          selected.paneId === paneId &&
          selected.id === annotation.id
        ) {
          const dispPts = annotation.points.map(toDisplay);
          const bounds = displayBounds(dispPts);
          const handle = deleteHandlePosition(
            dispPts,
            drawX,
            drawY,
            drawWidth,
            drawHeight,
          );
          if (bounds && handle) {
            const pad = 6;
            ctx.save();
            ctx.setLineDash([4, 3]);
            ctx.strokeStyle = "#38bdf8";
            ctx.lineWidth = 1;
            ctx.globalAlpha = 0.9;
            ctx.strokeRect(
              bounds.minX - pad,
              bounds.minY - pad,
              bounds.maxX - bounds.minX + pad * 2,
              bounds.maxY - bounds.minY + pad * 2,
            );
            ctx.restore();

            ctx.save();
            ctx.beginPath();
            ctx.arc(handle.x, handle.y, DELETE_HANDLE_RADIUS, 0, Math.PI * 2);
            ctx.fillStyle = "#dc2626";
            ctx.fill();
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 1.5;
            ctx.stroke();
            const arm = DELETE_HANDLE_RADIUS * 0.5;
            ctx.beginPath();
            ctx.moveTo(handle.x - arm, handle.y - arm);
            ctx.lineTo(handle.x + arm, handle.y + arm);
            ctx.moveTo(handle.x + arm, handle.y - arm);
            ctx.lineTo(handle.x - arm, handle.y + arm);
            ctx.stroke();
            ctx.restore();
          }
        }

        ctx.restore();
      });
    },
    [paneAnnotations],
  );

  const renderPane = useCallback(
    (paneId: PlaneOrientation) => {
      const container = paneContainerRefs.current[paneId];
      const canvas = paneCanvasRefs.current[paneId];
      if (!container || !canvas) return;

      const cssWidth = Math.max(1, Math.round(container.clientWidth));
      const cssHeight = Math.max(1, Math.round(container.clientHeight));
      const dpr = window.devicePixelRatio || 1;
      const pixelWidth = Math.max(1, Math.round(cssWidth * dpr));
      const pixelHeight = Math.max(1, Math.round(cssHeight * dpr));

      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssWidth, cssHeight);
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, cssWidth, cssHeight);

      const pane = planes[paneId];
      const viewTransform = paneViewTransforms[paneId];
      const sourceAspect =
        (pane.baseWidth * pane.uMmPerVoxel) /
        Math.max(1e-6, pane.baseHeight * pane.vMmPerVoxel);
      const longEdge = clamp(
        Math.round(Math.max(cssWidth, cssHeight)),
        isInteracting ? 160 : 192,
        isInteracting ? 320 : 640,
      );
      let sampleWidth = longEdge;
      let sampleHeight = longEdge;
      if (sourceAspect >= 1) {
        sampleHeight = clamp(Math.round(longEdge / sourceAspect), 128, 640);
      } else {
        sampleWidth = clamp(Math.round(longEdge * sourceAspect), 128, 640);
      }

      // Keep the sampled slab FOV stable while allowing lower render resolution
      // during interaction. Without this, wheel-scrolling shrinks the sampled
      // extent and the anatomy appears to zoom in.
      const baseWidthSpan = Math.max(1, pane.baseWidth - 1);
      const baseHeightSpan = Math.max(1, pane.baseHeight - 1);
      const uVoxelPerSample =
        sampleWidth > 1 ? baseWidthSpan / (sampleWidth - 1) : 1;
      const vVoxelPerSample =
        sampleHeight > 1 ? baseHeightSpan / (sampleHeight - 1) : 1;
      const samplingPlane: ObliquePlane = {
        ...pane.plane,
        u: scaleVec(pane.plane.u as Vec3, uVoxelPerSample),
        v: scaleVec(pane.plane.v as Vec3, vVoxelPerSample),
      };

      let offscreen = paneOffscreenRefs.current[paneId];
      const planeNormal = pane.plane.normal as Vec3;
      const planeU = pane.plane.u as Vec3;
      const planeV = pane.plane.v as Vec3;
      const planeOriginVec = pane.plane.origin as Vec3;
      const windowCenter = viewTransform.windowCenter ?? volume.windowCenter ?? 40;
      const windowWidth = viewTransform.windowWidth ?? volume.windowWidth ?? 400;
      const sampleKey = `${sampleWidth}x${sampleHeight}|` +
        `o:${planeOriginVec[0].toFixed(4)},${planeOriginVec[1].toFixed(4)},${planeOriginVec[2].toFixed(4)}|` +
        `n:${planeNormal[0].toFixed(5)},${planeNormal[1].toFixed(5)},${planeNormal[2].toFixed(5)}|` +
        `u:${planeU[0].toFixed(5)},${planeU[1].toFixed(5)},${planeU[2].toFixed(5)}|` +
        `v:${planeV[0].toFixed(5)},${planeV[1].toFixed(5)},${planeV[2].toFixed(5)}|` +
        `wl:${windowCenter},${windowWidth}`;
      const cachedKey = paneSampleKeyRef.current[paneId];
      const needsResample =
        !offscreen ||
        offscreen.width !== sampleWidth ||
        offscreen.height !== sampleHeight ||
        cachedKey !== sampleKey;

      if (needsResample) {
        if (!offscreen) {
          offscreen = document.createElement("canvas");
          paneOffscreenRefs.current[paneId] = offscreen;
        }
        if (offscreen.width !== sampleWidth || offscreen.height !== sampleHeight) {
          offscreen.width = sampleWidth;
          offscreen.height = sampleHeight;
        }
        const offscreenCtx = offscreen.getContext("2d");
        if (!offscreenCtx) return;
        const rawSlice = sampleObliquePlane(
          volume,
          samplingPlane,
          sampleWidth,
          sampleHeight,
        );
        const imageData = applyWindowLevel(
          rawSlice,
          sampleWidth,
          sampleHeight,
          windowCenter,
          windowWidth,
        );
        offscreenCtx.putImageData(imageData, 0, 0);
        paneSampleKeyRef.current[paneId] = sampleKey;
      }
      if (!offscreen) return;

      const containerAspect = cssWidth / cssHeight;
      let drawWidth = cssWidth;
      let drawHeight = cssHeight;
      if (sourceAspect > containerAspect) {
        drawHeight = cssWidth / sourceAspect;
      } else {
        drawWidth = cssHeight * sourceAspect;
      }
      // Fold per-pane zoom and pan into the draw rectangle so every downstream
      // coordinate (crosshair handle, scout lines, annotations, hit-tests) tracks
      // the transform automatically.
      drawWidth *= viewTransform.zoom;
      drawHeight *= viewTransform.zoom;
      const drawX = (cssWidth - drawWidth) / 2 + viewTransform.panX;
      const drawY = (cssHeight - drawHeight) / 2 + viewTransform.panY;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      // In-plane view rotation: rotate the whole pane around its centre. Input
      // coordinates are un-rotated in toUnrotatedLocal so the math below stays
      // in this un-rotated space.
      const rotationDeg = viewTransform.rotation;
      ctx.save();
      if (rotationDeg) {
        ctx.translate(cssWidth / 2, cssHeight / 2);
        ctx.rotate((rotationDeg * Math.PI) / 180);
        ctx.translate(-cssWidth / 2, -cssHeight / 2);
      }
      ctx.drawImage(offscreen, drawX, drawY, drawWidth, drawHeight);

      const planeOrigin = pane.plane.origin as Vec3;
      const paneCrosshair = paneSyncStates[paneId].crosshair;
      const toCrosshair = subVec(paneCrosshair, planeOrigin);
      const uOffset = dot(toCrosshair, pane.plane.u as Vec3);
      const vOffset = dot(toCrosshair, pane.plane.v as Vec3);
      const handleX = clamp(
        drawX + drawWidth / 2 + uOffset * (drawWidth / baseWidthSpan),
        drawX,
        drawX + drawWidth,
      );
      const handleY = clamp(
        drawY + drawHeight / 2 + vOffset * (drawHeight / baseHeightSpan),
        drawY,
        drawY + drawHeight,
      );
      const lineMetrics: PaneLineMetric[] = [];
      const ballRadius = 7;
      const minBallOffset = Math.min(drawWidth, drawHeight) * 0.18;
      const maxBallOffset = Math.min(drawWidth, drawHeight) * 0.48;
      const defaultBallOffset = Math.min(drawWidth, drawHeight) * 0.32;
      const cursor = paneCursorRef.current[paneId];

      PLANE_ORDER.filter((other) => other !== paneId).forEach((other) => {
        const lineDir = normalize(
          cross(
            pane.plane.normal,
            planes[other].plane.normal,
          ) as Vec3,
        ) as Vec3;
        let dirX = dot(lineDir, pane.plane.u as Vec3);
        let dirY = dot(lineDir, pane.plane.v as Vec3);
        const magnitude = Math.hypot(dirX, dirY);
        if (magnitude < 1e-6) return;
        dirX /= magnitude;
        dirY /= magnitude;
        const extension = Math.max(drawWidth, drawHeight) * 1.25;

        ctx.save();
        ctx.strokeStyle = SCOUT_COLORS[other];
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.moveTo(handleX - dirX * extension, handleY - dirY * extension);
        ctx.lineTo(handleX + dirX * extension, handleY + dirY * extension);
        ctx.stroke();
        ctx.restore();

        let signedOffset = defaultBallOffset;
        if (cursor) {
          const projection =
            (cursor.x - handleX) * dirX + (cursor.y - handleY) * dirY;
          const sign = projection >= 0 ? 1 : -1;
          signedOffset = sign * clamp(Math.abs(projection), minBallOffset, maxBallOffset);
        }
        const balls: PaneBallMetric[] = [
          {
            centerX: handleX + dirX * signedOffset,
            centerY: handleY + dirY * signedOffset,
            radius: ballRadius,
          },
        ];

        balls.forEach((ball) => {
          ctx.save();
          ctx.shadowColor = "rgba(0,0,0,0.6)";
          ctx.shadowBlur = 3;
          ctx.fillStyle = SCOUT_COLORS[other];
          ctx.globalAlpha = 0.95;
          ctx.beginPath();
          ctx.arc(ball.centerX, ball.centerY, ball.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.strokeStyle = "#000";
          ctx.lineWidth = 1.5;
          ctx.globalAlpha = 0.75;
          ctx.stroke();
          ctx.restore();
        });

        lineMetrics.push({
          plane: other,
          dirX,
          dirY,
          anchorX: handleX,
          anchorY: handleY,
          balls,
        });
      });

      ctx.save();
      ctx.strokeStyle = "#ffffff";
      ctx.fillStyle = "#ffffff";
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(handleX, handleY, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(handleX, handleY, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      renderPaneAnnotations(
        ctx,
        paneId,
        drawX,
        drawY,
        drawWidth,
        drawHeight,
        baseWidthSpan,
        baseHeightSpan,
        pane,
        paneSyncStates[paneId],
      );

      // Close the in-plane rotation transform opened before drawImage.
      ctx.restore();

      paneMetricsRef.current[paneId] = {
        drawX,
        drawY,
        drawWidth,
        drawHeight,
        sampleWidth,
        sampleHeight,
        handleX,
        handleY,
        lines: lineMetrics,
      };
    },
    [
      annotationRenderTick,
      isInteracting,
      paneSyncStates,
      paneViewTransforms,
      planes,
      renderPaneAnnotations,
      volume,
    ],
  );

  const renderPaneRef = useRef(renderPane);
  renderPaneRef.current = renderPane;

  const renderAll = useCallback(() => {
    PLANE_ORDER.forEach((paneId) => renderPane(paneId));
  }, [renderPane]);

  useEffect(() => {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
    }
    animationFrameRef.current = requestAnimationFrame(() => {
      animationFrameRef.current = null;
      renderAll();
    });
  }, [renderAll, layoutTick]);

  useEffect(() => {
    return () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      if (wheelAnimationFrameRef.current !== null) {
        cancelAnimationFrame(wheelAnimationFrameRef.current);
      }
      if (interactionTimeoutRef.current !== null) {
        window.clearTimeout(interactionTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const observer = new ResizeObserver(() => {
      setLayoutTick((prev) => prev + 1);
    });
    PLANE_ORDER.forEach((paneId) => {
      const container = paneContainerRefs.current[paneId];
      if (container) observer.observe(container);
    });
    return () => observer.disconnect();
  }, []);

  const hitTestBall = useCallback(
    (
      paneId: PlaneOrientation,
      clientX: number,
      clientY: number,
    ): PlaneOrientation | null => {
      const metrics = paneMetricsRef.current[paneId];
      const local = toUnrotatedLocal(paneId, clientX, clientY);
      if (!metrics || !local) return null;

      const x = local.x;
      const y = local.y;

      for (const line of metrics.lines) {
        for (const ball of line.balls) {
          const dx = x - ball.centerX;
          const dy = y - ball.centerY;
          const hitRadius = ball.radius + 4;
          if (dx * dx + dy * dy <= hitRadius * hitRadius) {
            return line.plane;
          }
        }
      }
      return null;
    },
    [toUnrotatedLocal],
  );

  const hitTestLine = useCallback(
    (
      paneId: PlaneOrientation,
      clientX: number,
      clientY: number,
    ): PlaneOrientation | null => {
      const metrics = paneMetricsRef.current[paneId];
      const local = toUnrotatedLocal(paneId, clientX, clientY);
      if (!metrics || !local) return null;

      const x = local.x;
      const y = local.y;

      for (const line of metrics.lines) {
        const dx = x - line.anchorX;
        const dy = y - line.anchorY;
        const distance = Math.abs(dx * line.dirY - dy * line.dirX);
        if (distance <= 10) {
          return line.plane;
        }
      }

      return null;
    },
    [toUnrotatedLocal],
  );

  const updateCrosshairFromLine = useCallback(
    (
      paneId: PlaneOrientation,
      targetPlane: PlaneOrientation,
      clientX: number,
      clientY: number,
    ) => {
      const metrics = paneMetricsRef.current[paneId];
      const local = toUnrotatedLocal(paneId, clientX, clientY);
      if (!metrics || !local) return;

      const line = metrics.lines.find((entry) => entry.plane === targetPlane);
      if (!line) return;

      const pane = planes[paneId];
      const localX = local.x;
      const localY = local.y;

      const boundedX = clamp(localX, metrics.drawX, metrics.drawX + metrics.drawWidth);
      const boundedY = clamp(localY, metrics.drawY, metrics.drawY + metrics.drawHeight);
      const baseWidthSpan = Math.max(1, pane.baseWidth - 1);
      const baseHeightSpan = Math.max(1, pane.baseHeight - 1);

      const cursorU =
        ((boundedX - metrics.drawX) / metrics.drawWidth - 0.5) * baseWidthSpan;
      const cursorV =
        ((boundedY - metrics.drawY) / metrics.drawHeight - 0.5) * baseHeightSpan;

      const origin = pane.plane.origin as Vec3;
      const paneCrosshair = paneSyncStates[paneId].crosshair;
      const toCrosshair = subVec(paneCrosshair, origin);
      const currentU = dot(toCrosshair, pane.plane.u as Vec3);
      const currentV = dot(toCrosshair, pane.plane.v as Vec3);

      const normalU = -line.dirY;
      const normalV = line.dirX;
      const deltaU = cursorU - currentU;
      const deltaV = cursorV - currentV;
      const movement = deltaU * normalU + deltaV * normalV;

      const nextPoint = addVec(
        addVec(
          origin,
          scaleVec(
            pane.plane.u as Vec3,
            currentU + normalU * movement,
          ),
        ),
        scaleVec(
          pane.plane.v as Vec3,
          currentV + normalV * movement,
        ),
      );

      setPaneCrosshair(paneId, nextPoint);
    },
    [paneSyncStates, planes, setPaneCrosshair, toUnrotatedLocal],
  );

  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      // Pan / Zoom / Window-Level / Rotate drag of the pane viewport.
      const viewDrag = viewDragRef.current;
      if (viewDrag) {
        const dx = event.clientX - viewDrag.lastX;
        const dy = event.clientY - viewDrag.lastY;
        viewDrag.lastX = event.clientX;
        viewDrag.lastY = event.clientY;
        beginInteraction();
        if (viewDrag.tool === "Pan") {
          updatePaneTransform(viewDrag.paneId, (t) => ({
            ...t,
            panX: t.panX + dx,
            panY: t.panY + dy,
          }));
        } else if (viewDrag.tool === "Zoom") {
          updatePaneTransform(viewDrag.paneId, (t) => ({
            ...t,
            zoom: clamp(t.zoom - dy * 0.01, 0.2, 8),
          }));
        } else if (viewDrag.tool === "Contrast") {
          updatePaneTransform(viewDrag.paneId, (t) => {
            const ww = (t.windowWidth ?? volume.windowWidth ?? 400) + dx * 1.25;
            const wc = (t.windowCenter ?? volume.windowCenter ?? 40) - dy * 1.25;
            return { ...t, windowWidth: Math.max(1, ww), windowCenter: wc };
          });
        } else if (viewDrag.tool === "FreeRotate") {
          const angle = Math.atan2(
            event.clientY - viewDrag.centerY,
            event.clientX - viewDrag.centerX,
          );
          const prevAngle = viewDrag.lastAngle ?? angle;
          let delta = ((angle - prevAngle) * 180) / Math.PI;
          while (delta > 180) delta -= 360;
          while (delta < -180) delta += 360;
          viewDrag.lastAngle = angle;
          if (event.shiftKey) delta *= 0.35;
          updatePaneTransform(viewDrag.paneId, (t) => ({
            ...t,
            rotation: (t.rotation + delta + 360) % 360,
          }));
        }
        return;
      }

      // Dragging an existing annotation to a new location.
      const moveDrag = annotationDragRef.current;
      if (moveDrag) {
        const panePoint = screenToPanePoint(moveDrag.paneId, event.clientX, event.clientY);
        if (!panePoint) return;
        const dx = panePoint.x - moveDrag.startPanePoint.x;
        const dy = panePoint.y - moveDrag.startPanePoint.y;
        if (!moveDrag.moved && Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return;
        moveDrag.moved = true;
        setPaneAnnotations((prev) => ({
          ...prev,
          [moveDrag.paneId]: prev[moveDrag.paneId].map((record) =>
            record.annotation.id === moveDrag.id
              ? {
                  ...record,
                  annotation: {
                    ...record.annotation,
                    points: moveDrag.originalPoints.map((point) => ({
                      x: point.x + dx,
                      y: point.y + dy,
                    })),
                  },
                }
              : record,
          ),
        }));
        return;
      }

      const tool = interactionToolRef.current;
      const activeDraft = currentAnnotationRef.current;
      if (tool && activeDraft) {
        const panePoint = screenToPanePoint(activeDraft.paneId, event.clientX, event.clientY);
        if (panePoint && tool === "Angle" && (angleClickCountRef.current === 1 || angleClickCountRef.current === 2)) {
          if (angleClickCountRef.current === 1) {
            activeDraft.annotation.points[1] = panePoint;
          } else {
            activeDraft.annotation.points[2] = panePoint;
          }
          requestAnnotationRender();
        }
      }

      if (tool && activeDraft && isToolDraggingRef.current) {
        const panePoint = screenToPanePoint(activeDraft.paneId, event.clientX, event.clientY);
        if (!panePoint) return;

        if (["Length", "Ellipse", "Rectangle"].includes(tool)) {
          activeDraft.annotation.points[1] = panePoint;
          requestAnnotationRender();
          return;
        }

        if (tool === "Freehand") {
          activeDraft.annotation.points.push(panePoint);
          requestAnnotationRender();
          return;
        }

        if (tool === "CobbsAngle") {
          if (angleClickCountRef.current === 1) {
            activeDraft.annotation.points[1] = panePoint;
          } else if (angleClickCountRef.current === 3) {
            activeDraft.annotation.points[3] = panePoint;
          }
          requestAnnotationRender();
          return;
        }
      }

      const dragState = dragStateRef.current;
      if (!dragState) return;

      if (dragState.mode === "translate") {
        beginInteraction();
        dragStateRef.current = {
          ...dragState,
          lastX: event.clientX,
          lastY: event.clientY,
        };
        const panePoint = screenToPanePoint(
          dragState.pane,
          event.clientX,
          event.clientY,
        );
        if (!panePoint) return;
        const translatePane = planesRef.current[dragState.pane];
        const nextPoint = addVec(
          addVec(
            translatePane.plane.origin as Vec3,
            scaleVec(translatePane.plane.u as Vec3, panePoint.x),
          ),
          scaleVec(translatePane.plane.v as Vec3, panePoint.y),
        );
        setPaneCrosshair(dragState.pane, nextPoint);
        return;
      }

      if (dragState.mode === "rotate-line") {
        if (
          !dragState.targetPlane ||
          dragState.centerX === undefined ||
          dragState.centerY === undefined ||
          !dragState.axis
        ) {
          return;
        }
        beginInteraction();
        const dx = event.clientX - dragState.centerX;
        const dy = event.clientY - dragState.centerY;
        if (Math.hypot(dx, dy) < 4) {
          return;
        }
        const angle = Math.atan2(dy, dx);
        const prevAngle = dragState.lastAngle ?? angle;
        let delta = ((angle - prevAngle) * 180) / Math.PI;
        while (delta > 180) delta -= 360;
        while (delta < -180) delta += 360;
        dragStateRef.current = {
          ...dragState,
          lastAngle: angle,
          lastX: event.clientX,
          lastY: event.clientY,
        };
        if (Math.abs(delta) < 1e-4) return;
        const rotationAxis = dragState.axis;
        setPaneRotation(dragState.targetPlane, dragState.pane, (prev) => {
          const next = multiplyMatrix(
            axisAngleMatrix(rotationAxis, delta),
            prev.matrix,
          );
          return { matrix: next };
        });
        return;
      }

      dragStateRef.current = {
        ...dragState,
        lastX: event.clientX,
        lastY: event.clientY,
      };
      if (dragState.targetPlane) {
        beginInteraction();
        updateCrosshairFromLine(
          dragState.pane,
          dragState.targetPlane,
          event.clientX,
          event.clientY,
        );
      }
    };

    const handleMouseUp = () => {
      if (viewDragRef.current) {
        viewDragRef.current = null;
        return;
      }

      if (annotationDragRef.current) {
        const finished = annotationDragRef.current;
        annotationDragRef.current = null;
        if (finished.moved) requestAnnotationRender();
        return;
      }

      const tool = interactionToolRef.current;
      const activeDraft = currentAnnotationRef.current;
      isToolDraggingRef.current = false;

      if (tool && activeDraft) {
        if (tool === "Angle") {
          dragStateRef.current = null;
          return;
        }

        if (tool === "CobbsAngle") {
          if (
            angleClickCountRef.current === 1 &&
            activeDraft.annotation.points.length >= 2
          ) {
            angleClickCountRef.current = 2;
            dragStateRef.current = null;
            return;
          }
          if (
            angleClickCountRef.current === 3 &&
            activeDraft.annotation.points.length >= 4
          ) {
            commitPaneAnnotation(
              activeDraft.paneId,
              activeDraft.annotation,
              activeDraft.paneState,
            );
            currentAnnotationRef.current = null;
            angleClickCountRef.current = 0;
            requestAnnotationRender();
          }
          dragStateRef.current = null;
          return;
        }

        const annotation = activeDraft.annotation;
        if (
          annotation.points.length >= 2 ||
          annotation.type === "HU" ||
          annotation.type === "Text"
        ) {
          commitPaneAnnotation(
            activeDraft.paneId,
            annotation,
            activeDraft.paneState,
          );
        }
        currentAnnotationRef.current = null;
        requestAnnotationRender();
      }

      dragStateRef.current = null;
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [
    beginInteraction,
    commitPaneAnnotation,
    requestAnnotationRender,
    screenToPanePoint,
    setPaneAnnotations,
    setPaneCrosshair,
    setPaneRotation,
    updateCrosshairFromLine,
    updatePaneTransform,
    volume,
  ]);

  const onPaneMouseDown = useCallback(
    (paneId: PlaneOrientation, event: React.MouseEvent<HTMLDivElement>) => {
      // Let clicks on selects/buttons open dropdowns and work normally (don't preventDefault)
      const target = event.target as Node;
      if (
        target &&
        (target instanceof HTMLSelectElement ||
          target instanceof HTMLButtonElement ||
          (target instanceof Element && target.closest("select, button")))
      ) {
        setActivePane(paneId);
        return;
      }

      const tool = resolveToolForButton(event.button);
      if (!tool) return;

      setActivePane(paneId);
      interactionToolRef.current = tool;

      // Spine labeling: drop the next vertebra label at the click and advance.
      if (tool === "SpineLabeling") {
        event.preventDefault();
        if (spineSessionActiveRef.current && spineNextLabelIndexRef.current !== null) {
          const panePoint = screenToPanePoint(paneId, event.clientX, event.clientY);
          if (panePoint) placeSpineLabel(paneId, panePoint);
        }
        return;
      }

      // Annotation selection / deletion takes priority on a primary click, as
      // long as we're not in the middle of a multi-click angle measurement.
      if (
        event.button === 0 &&
        !currentAnnotationRef.current &&
        angleClickCountRef.current === 0
      ) {
        const hit = hitTestAnnotationInPane(paneId, event.clientX, event.clientY);
        if (hit) {
          event.preventDefault();
          dragStateRef.current = null;
          if (hit.isDeleteHandle) {
            deleteAnnotation(paneId, hit.id);
          } else {
            setSelectedAnnotation({ paneId, id: hit.id });
            // Begin a potential drag-to-move; nothing changes until the cursor
            // actually moves, so a plain click just selects.
            const grabPoint = screenToPanePoint(paneId, event.clientX, event.clientY);
            const record = paneAnnotationsRef.current[paneId].find(
              (r) => r.annotation.id === hit.id,
            );
            if (grabPoint && record) {
              annotationDragRef.current = {
                paneId,
                id: hit.id,
                startPanePoint: grabPoint,
                originalPoints: record.annotation.points.map((point) => ({ ...point })),
                moved: false,
              };
            }
            requestAnnotationRender();
          }
          return;
        }
        // Clicked empty space: drop any existing selection before continuing.
        if (selectedAnnotationRef.current) {
          setSelectedAnnotation(null);
          requestAnnotationRender();
        }
      }

      // Viewport manipulation tools: pan / zoom / window-level / in-plane rotate.
      if (
        tool === "Pan" ||
        tool === "Zoom" ||
        tool === "Contrast" ||
        tool === "FreeRotate"
      ) {
        event.preventDefault();
        dragStateRef.current = null;
        const container = paneContainerRefs.current[paneId];
        const rect = container?.getBoundingClientRect();
        const centerX = rect ? rect.left + rect.width / 2 : event.clientX;
        const centerY = rect ? rect.top + rect.height / 2 : event.clientY;
        viewDragRef.current = {
          paneId,
          tool,
          lastX: event.clientX,
          lastY: event.clientY,
          centerX,
          centerY,
          lastAngle:
            tool === "FreeRotate"
              ? Math.atan2(event.clientY - centerY, event.clientX - centerX)
              : null,
        };
        beginInteraction();
        return;
      }

      const panePoint = screenToPanePoint(paneId, event.clientX, event.clientY);
      if (
        panePoint &&
        (DRAWING_TOOLS.includes(tool) || tool === "HU" || tool === "Text")
      ) {
        event.preventDefault();
        dragStateRef.current = null;
        const paneStateSnapshot = clonePaneSyncState(paneSyncStatesRef.current[paneId]);

        if (
          currentAnnotationRef.current &&
          currentAnnotationRef.current.paneId !== paneId &&
          (tool === "Angle" || tool === "CobbsAngle")
        ) {
          return;
        }

        if (tool === "HU") {
          const huValue = getHUAtPanePoint(paneId, panePoint);
          commitPaneAnnotation(
            paneId,
            {
              id: Math.random().toString(36).slice(2, 11),
              type: "HU",
              points: [panePoint],
              huValue,
              color: "#ffff00",
            },
            paneStateSnapshot,
          );
          requestAnnotationRender();
          return;
        }

        if (tool === "Text") {
          const container = paneContainerRefs.current[paneId];
          if (container) {
            const rect = container.getBoundingClientRect();
            setSelectedAnnotation(null);
            setTextDraftValue("");
            setTextDraft({
              paneId,
              panePoint,
              paneState: paneStateSnapshot,
              localX: event.clientX - rect.left,
              localY: event.clientY - rect.top,
            });
          }
          return;
        }

        isToolDraggingRef.current = true;

        if (tool === "Angle") {
          if (angleClickCountRef.current === 0 || !currentAnnotationRef.current) {
            currentAnnotationRef.current = {
              paneId,
              annotation: {
                id: Math.random().toString(36).slice(2, 11),
                type: "Angle",
                points: [panePoint],
                color: "#00ff00",
              },
              paneState: paneStateSnapshot,
            };
            angleClickCountRef.current = 1;
          } else if (angleClickCountRef.current === 1) {
            currentAnnotationRef.current.annotation.points[1] = panePoint;
            angleClickCountRef.current = 2;
          } else if (angleClickCountRef.current === 2) {
            currentAnnotationRef.current.annotation.points[2] = panePoint;
            commitPaneAnnotation(
              paneId,
              currentAnnotationRef.current.annotation,
              currentAnnotationRef.current.paneState,
            );
            currentAnnotationRef.current = null;
            angleClickCountRef.current = 0;
            isToolDraggingRef.current = false;
          }
          requestAnnotationRender();
          return;
        }

        if (tool === "CobbsAngle") {
          if (angleClickCountRef.current === 0 || !currentAnnotationRef.current) {
            currentAnnotationRef.current = {
              paneId,
              annotation: {
                id: Math.random().toString(36).slice(2, 11),
                type: "CobbsAngle",
                points: [panePoint],
                color: "#ffff00",
              },
              paneState: paneStateSnapshot,
            };
            angleClickCountRef.current = 1;
          } else if (angleClickCountRef.current === 2) {
            currentAnnotationRef.current.annotation.points[2] = panePoint;
            currentAnnotationRef.current.annotation.points[3] = panePoint;
            angleClickCountRef.current = 3;
          }
          requestAnnotationRender();
          return;
        }

        currentAnnotationRef.current = {
          paneId,
          annotation: {
            id: Math.random().toString(36).slice(2, 11),
            type: tool as Annotation["type"],
            points: [panePoint],
            color: "#00ff00",
          },
          paneState: paneStateSnapshot,
        };
        requestAnnotationRender();
        return;
      }

      const metrics = paneMetricsRef.current[paneId];
      const container = paneContainerRefs.current[paneId];
      const local = toUnrotatedLocal(paneId, event.clientX, event.clientY);
      if (!metrics || !container || !local) return;

      const rect = local.rect;
      const x = local.x;
      const y = local.y;
      const distSq =
        (x - metrics.handleX) * (x - metrics.handleX) +
        (y - metrics.handleY) * (y - metrics.handleY);
      const isOnHandle = distSq <= 14 * 14;

      const targetBall = isOnHandle
        ? null
        : hitTestBall(paneId, event.clientX, event.clientY);
      const targetLine = isOnHandle || targetBall
        ? null
        : hitTestLine(paneId, event.clientX, event.clientY);
      if (!isOnHandle && !targetBall && !targetLine) {
        return;
      }

      if (targetBall) {
        // Pivot for the rotation drag must be the handle's on-screen position,
        // which is rotated when the pane has an in-plane view rotation.
        const rotationDeg = paneViewTransformsRef.current[paneId]?.rotation ?? 0;
        let visualHandleX = metrics.handleX;
        let visualHandleY = metrics.handleY;
        if (rotationDeg) {
          const ccx = container.clientWidth / 2;
          const ccy = container.clientHeight / 2;
          const rad = (rotationDeg * Math.PI) / 180;
          const cos = Math.cos(rad);
          const sin = Math.sin(rad);
          const ddx = metrics.handleX - ccx;
          const ddy = metrics.handleY - ccy;
          visualHandleX = ccx + ddx * cos - ddy * sin;
          visualHandleY = ccy + ddx * sin + ddy * cos;
        }
        const centerX = rect.left + visualHandleX;
        const centerY = rect.top + visualHandleY;
        const paneNormal = planesRef.current[paneId].plane.normal as Vec3;
        dragStateRef.current = {
          mode: "rotate-line",
          pane: paneId,
          targetPlane: targetBall,
          lastX: event.clientX,
          lastY: event.clientY,
          lastAngle: Math.atan2(event.clientY - centerY, event.clientX - centerX),
          centerX,
          centerY,
          axis: [paneNormal[0], paneNormal[1], paneNormal[2]],
        };
      } else {
        dragStateRef.current = {
          mode: isOnHandle ? "translate" : "line",
          pane: paneId,
          targetPlane: targetLine ?? undefined,
          lastX: event.clientX,
          lastY: event.clientY,
        };
      }
      beginInteraction();

      if (isOnHandle) {
        const panePoint = screenToPanePoint(paneId, event.clientX, event.clientY);
        if (panePoint) {
          const translatePane = planesRef.current[paneId];
          const nextPoint = addVec(
            addVec(
              translatePane.plane.origin as Vec3,
              scaleVec(translatePane.plane.u as Vec3, panePoint.x),
            ),
            scaleVec(translatePane.plane.v as Vec3, panePoint.y),
          );
          setPaneCrosshair(paneId, nextPoint);
        }
      } else if (targetLine) {
        updateCrosshairFromLine(
          paneId,
          targetLine,
          event.clientX,
          event.clientY,
        );
      }
      event.preventDefault();
    },
    [
      beginInteraction,
      commitPaneAnnotation,
      deleteAnnotation,
      getHUAtPanePoint,
      hitTestAnnotationInPane,
      hitTestBall,
      hitTestLine,
      placeSpineLabel,
      requestAnnotationRender,
      resolveToolForButton,
      screenToPanePoint,
      setPaneCrosshair,
      toUnrotatedLocal,
      updateCrosshairFromLine,
    ],
  );

  const scheduleCursorRender = useCallback(
    (paneId: PlaneOrientation) => {
      if (paneRenderFrameRef.current[paneId] !== undefined) return;
      paneRenderFrameRef.current[paneId] = requestAnimationFrame(() => {
        delete paneRenderFrameRef.current[paneId];
        renderPaneRef.current(paneId);
      });
    },
    [],
  );

  const onPaneHoverMove = useCallback(
    (paneId: PlaneOrientation, event: React.MouseEvent<HTMLDivElement>) => {
      const container = paneContainerRefs.current[paneId];
      const metrics = paneMetricsRef.current[paneId];
      const local = toUnrotatedLocal(paneId, event.clientX, event.clientY);
      if (!container || !metrics || !local) return;
      const localX = local.x;
      const localY = local.y;
      const prev = paneCursorRef.current[paneId];
      if (!prev || Math.abs(prev.x - localX) > 0.5 || Math.abs(prev.y - localY) > 0.5) {
        paneCursorRef.current[paneId] = { x: localX, y: localY };
        scheduleCursorRender(paneId);
      }
      if (viewDragRef.current) {
        container.style.cursor =
          viewDragRef.current.tool === "Pan" ? "grabbing" : "default";
        return;
      }
      if (annotationDragRef.current) {
        container.style.cursor = "grabbing";
        return;
      }
      if (dragStateRef.current) return;
      if (activeTool === "Pan") {
        container.style.cursor = "grab";
        return;
      }
      if (activeTool === "Zoom") {
        container.style.cursor = "zoom-in";
        return;
      }
      if (activeTool === "Contrast" || activeTool === "FreeRotate") {
        container.style.cursor = "crosshair";
        return;
      }
      if (interactionToolRef.current || currentAnnotationRef.current) {
        container.style.cursor = "";
        return;
      }
      const onBall = hitTestBall(paneId, event.clientX, event.clientY);
      if (onBall) {
        container.style.cursor = ROTATION_CURSOR;
        return;
      }
      if (hitTestAnnotationInPane(paneId, event.clientX, event.clientY)) {
        container.style.cursor = "move";
        return;
      }
      const dx = localX - metrics.handleX;
      const dy = localY - metrics.handleY;
      if (dx * dx + dy * dy <= 14 * 14) {
        container.style.cursor = "move";
        return;
      }
      const onLine = hitTestLine(paneId, event.clientX, event.clientY);
      container.style.cursor = onLine ? "crosshair" : "";
    },
    [
      activeTool,
      hitTestAnnotationInPane,
      hitTestBall,
      hitTestLine,
      scheduleCursorRender,
      toUnrotatedLocal,
    ],
  );

  const onPaneHoverLeave = useCallback(
    (paneId: PlaneOrientation) => {
      const container = paneContainerRefs.current[paneId];
      if (container) container.style.cursor = "";
      if (paneCursorRef.current[paneId]) {
        paneCursorRef.current[paneId] = null;
        scheduleCursorRender(paneId);
      }
    },
    [scheduleCursorRender],
  );

  const wheelHandlerRef = useRef<(paneId: PlaneOrientation, event: WheelEvent) => void>(
    () => {},
  );
  wheelHandlerRef.current = (paneId, event) => {
    event.preventDefault();
    event.stopPropagation();
    beginInteraction();
    setActivePane((prev) => (prev === paneId ? prev : paneId));

    const wheelThreshold = 24;
    const stepScale = event.shiftKey ? 3 : 1;
    const accumulator = wheelAccumulatorRef.current[paneId];
    const direction = Math.sign(event.deltaY) as -1 | 0 | 1;
    if (
      direction !== 0 &&
      accumulator.direction !== 0 &&
      accumulator.direction !== direction &&
      Math.abs(event.deltaY) < 18
    ) {
      return;
    }
    if (
      direction !== 0 &&
      accumulator.direction !== 0 &&
      accumulator.direction !== direction
    ) {
      accumulator.stepBudget = 0;
    }
    if (direction !== 0) {
      accumulator.direction = direction;
    }
    accumulator.stepBudget += (event.deltaY / wheelThreshold) * stepScale;

    if (wheelAnimationFrameRef.current !== null) {
      return;
    }

    wheelAnimationFrameRef.current = requestAnimationFrame(() => {
      wheelAnimationFrameRef.current = null;
      const wholeSteps = Math.trunc(wheelAccumulatorRef.current[paneId].stepBudget);
      if (wholeSteps === 0) {
        return;
      }

      wheelAccumulatorRef.current[paneId].stepBudget -= wholeSteps;
      const normal = planesRef.current[paneId].plane.normal as Vec3;
      const baseCrosshair = paneSyncStatesRef.current[paneId].crosshair;
      const moved = addVec(baseCrosshair, scaleVec(normal, wholeSteps));
      setPaneCrosshair(paneId, moved);
    });
  };

  const paneContainerRefCallbacks = useMemo(
    () =>
      Object.fromEntries(
        PLANE_ORDER.map((paneId) => {
          let attachedTo: HTMLDivElement | null = null;
          let attachedHandler: ((event: WheelEvent) => void) | null = null;
          const detach = () => {
            if (attachedTo && attachedHandler) {
              attachedTo.removeEventListener("wheel", attachedHandler);
            }
            attachedTo = null;
            attachedHandler = null;
          };
          const setter = (element: HTMLDivElement | null) => {
            if (attachedTo === element) return;
            detach();
            paneContainerRefs.current[paneId] = element;
            if (element) {
              const handler = (event: WheelEvent) => {
                wheelHandlerRef.current(paneId, event);
              };
              element.addEventListener("wheel", handler, { passive: false });
              attachedTo = element;
              attachedHandler = handler;
            }
          };
          return [paneId, setter];
        }),
      ) as Record<PlaneOrientation, (element: HTMLDivElement | null) => void>,
    [],
  );

  useEffect(() => {
    if (!isInteracting) {
      PLANE_ORDER.forEach((paneId) => {
        wheelAccumulatorRef.current[paneId].direction = 0;
        wheelAccumulatorRef.current[paneId].stepBudget = 0;
      });
    }
  }, [isInteracting]);

  const getSlicePositionLabel = useCallback(
    (paneId: PlaneOrientation): string => {
      const [cols, rows, slices] = volume.dimensions;
      const paneCrosshair = paneSyncStates[paneId].crosshair;
      if (paneId === "Axial") {
        return `${Math.round(paneCrosshair[2]) + 1} / ${slices}`;
      }
      if (paneId === "Coronal") {
        return `${Math.round(paneCrosshair[1]) + 1} / ${rows}`;
      }
      return `${Math.round(paneCrosshair[0]) + 1} / ${cols}`;
    },
    [paneSyncStates, volume.dimensions],
  );

  const minorPanes = PLANE_ORDER.filter((paneId) => paneId !== majorPane);

  const renderPaneCard = (
    paneId: PlaneOrientation,
    isMajor: boolean,
  ) => (
    <div
      key={paneId}
      className={`relative h-full w-full min-h-0 overflow-hidden bg-black ${
        activePane === paneId
          ? "ring-2 ring-green-500 ring-inset"
          : "ring-1 ring-gray-700 ring-inset"
      }`}
      style={{ overscrollBehavior: "contain" }}
      onMouseDown={(event) => onPaneMouseDown(paneId, event)}
      onMouseMove={(event) => onPaneHoverMove(paneId, event)}
      onMouseLeave={() => onPaneHoverLeave(paneId)}
      onContextMenu={(event) => event.preventDefault()}
      ref={paneContainerRefCallbacks[paneId]}
    >
      <canvas
        ref={(element) => {
          paneCanvasRefs.current[paneId] = element;
        }}
        className="block w-full h-full"
      />

      {textDraft && textDraft.paneId === paneId && (
        <div
          className="absolute z-30"
          style={{ left: textDraft.localX, top: textDraft.localY - 12 }}
          onMouseDown={(event) => event.stopPropagation()}
          onMouseUp={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          <input
            ref={textDraftInputRef}
            type="text"
            value={textDraftValue}
            onChange={(event) => setTextDraftValue(event.target.value)}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === "Enter") {
                handleTextDraftSubmit();
              } else if (event.key === "Escape") {
                handleTextDraftCancel();
              }
            }}
            className="bg-slate-950/95 border border-slate-500/70 rounded px-2.5 py-1.5 outline-none text-slate-100 font-medium text-xs min-w-[140px] shadow-lg shadow-black/50 focus:border-slate-300/70"
            placeholder="Type, Enter to save"
          />
        </div>
      )}

      <div className="absolute top-2 left-2 z-10 bg-black/70 px-2 py-1 rounded text-[11px] font-mono text-white border border-gray-700">
        {paneId}
      </div>
      <div className="absolute bottom-2 left-2 z-10 bg-black/70 px-2 py-1 rounded text-[11px] font-mono text-gray-300 border border-gray-700">
        {getSlicePositionLabel(paneId)}
      </div>

      {isMajor && (
        <>
          <div className="absolute top-2 left-1/2 -translate-x-1/2 z-20">
            <select
              value={majorPane}
              onChange={(event) => setMajorPane(event.target.value as PlaneOrientation)}
              onClick={(event) => event.stopPropagation()}
              className="bg-black/85 text-white text-xs px-2 py-1 rounded border border-gray-600 hover:border-gray-400 cursor-pointer outline-none focus:border-green-500"
            >
              <option value="Axial">Axial</option>
              <option value="Coronal">Coronal</option>
              <option value="Sagittal">Sagittal</option>
            </select>
          </div>

          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 bg-black/75 px-2 py-1 rounded text-[10px] text-gray-300 border border-gray-700 whitespace-nowrap">
            Drag center to move crosshair | Drag colored ball to rotate plane | Drag line to pan | Wheel to move slab
          </div>

          <div className="absolute top-2 right-2 z-20 flex items-center gap-2 rounded border border-gray-700 bg-black/70 px-2 py-1 text-[10px] text-gray-300">
            {PLANE_ORDER.map((plane) => (
              <span key={plane} className="flex items-center gap-1 whitespace-nowrap">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: SCOUT_COLORS[plane] }}
                />
                {plane}
              </span>
            ))}
          </div>

        </>
      )}
    </div>
  );

  return (
    <div className={`relative flex-1 flex flex-col bg-black pb-1 ${className}`}>
      <div className="flex-1 flex bg-black divide-x divide-gray-800">
        <div className="w-1/2 h-full min-h-0">{renderPaneCard(majorPane, true)}</div>
        <div className="w-1/2 h-full min-h-0 flex flex-col divide-y divide-gray-800">
          <div className="flex-1 h-1/2 min-h-0">{renderPaneCard(minorPanes[0], false)}</div>
          <div className="flex-1 h-1/2 min-h-0">{renderPaneCard(minorPanes[1], false)}</div>
        </div>
      </div>

      {/* Spine labeling: in-session control panel */}
      {spinePanelVisible && (
        <div className="absolute right-4 top-1/2 -translate-y-1/2 z-30">
          <div className="flex flex-col gap-2">
            <div className="rounded-md border border-blue-500/40 bg-gray-900/90 px-2 py-1.5 text-[10px] text-blue-200 shadow-lg shadow-black/40 whitespace-nowrap">
              Next: {nextSpineLabel ?? "Completed"}
            </div>
            <button
              onClick={handleSpineUndo}
              disabled={spineLabelCount === 0}
              title="Undo last spine label"
              className="rounded-md border border-gray-600 bg-gray-900/90 px-2 py-1.5 text-xs text-gray-100 hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-black/40"
            >
              Undo
            </button>
            <button
              onClick={handleSpineClearAll}
              disabled={spineLabelCount === 0}
              title="Clear all spine labels"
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

      {/* Spine labeling: configuration modal */}
      {spineLabelingModalOpen && activeTool === "SpineLabeling" && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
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
                            name="mpr-spine-start-label"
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
                    <label
                      key={dir}
                      className="inline-flex items-center gap-1.5 text-[13px] cursor-pointer text-gray-200"
                    >
                      <input
                        type="radio"
                        name="mpr-spine-direction"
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
    </div>
  );
}

export default ObliqueMPRViewer;
