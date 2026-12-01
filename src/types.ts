export interface Point {
  x: number;
  y: number;
}
export type Direction = 0 | 1 | 2 | 3;
export type Shape =
  | "rectangle"
  | "circle"
  | "hexagon"
  | "octagon"
  | "cross"
  | "apse"
  | "L"
  | "Z"
  | "U"
  | "courtyard";
export type Layout =
  | "program"
  | "mixed"
  | "gallery"
  | "arcade"
  | "organic"
  | "axial"
  | "radial"
  | "clusters"
  | "string";
export type Curve =
  | { kind: "line"; a: Point; b: Point; capStart?: number; capEnd?: number }
  | {
      kind: "arc";
      center: Point;
      radius: number;
      start: number;
      sweep: number;
    };
export type Theme = "temple" | "crypt" | "fortress" | "ruins";
export interface Room extends Point {
  id: number;
  w: number;
  h: number;
  heading: Direction;
  parent: number | null;
  shape?: Shape;
  rotation?: number;
  role?: string;
  zone?: number;
  secret?: boolean;
  level?: number;
  /** Circulation spaces are graph nodes too, not pairwise room connectors. */
  spaceType?: "chamber" | "circulation";
  rings?: Point[][];
  axis?: number;
  curve?: Curve;
  passageWidth?: number;
  motif?: string;
  label?: number;
  anchor?: Point;
  /** Whole-tile dimensions in the room's local coordinate frame. */
  module?: { origin: Point; width: number; depth: number; axis: number };
  purpose?: string;
  access?: "public" | "private";
  district?: string;
  components?: { x: number; y: number; w: number; h: number; use: string }[];
  regular?: { center: Point; radius: number; sides: number };
  spatial?: {
    topology: "terminal" | "through" | "branch" | "hub";
    circulation: "room" | "gallery" | "passage";
    doorRelation: "any" | "opposed" | "orthogonal" | "distributed";
    minimumFaces: number;
    frontageCount?: number;
    galleryLength?: number;
    passageTurn?: boolean;
    passageLength?: number;
    organization?: 'hub' | 'gallery' | 'sequence' | 'branching';
    regionAxis?: 'x' | 'y';
    portLayout?:
      "paired-wings" | "turning-bays" | "offset-bays" | "recessed-end";
    routeTags: string[];
  };
}
export interface Connection {
  /** Analytic constant-width route, when this edge contains a circular turn. */
  curves?: Curve[];
  id: number;
  from: number;
  to: number;
  cells: Point[];
  /** Continuous centerline, including one interior anchor in each endpoint room. */
  path: Point[];
  width: number;
  quality: PassageQuality;
  kind: "tree" | "loop";
  detourSaved?: number;
  walkSaved?: number;
  type?: "portal" | "junction" | "curved" | "angled" | "return";
  returnIntent?: number;
  routeFamily?: "diagonal" | "semicircle";
}
export interface PassageQuality {
  length: number;
  directDistance: number;
  detourRatio: number;
  bends: number;
  diagonalSegments: number;
  lengthLimit: number;
}
export type DoorKind =
  | "open"
  | "door"
  | "arch"
  | "locked"
  | "secret"
  | "portcullis"
  | "barred"
  | "steps";
export interface Door extends Point {
  direction: Direction;
  room: number;
  connection: number;
  kind?: DoorKind;
  outside?: Point;
  inside: Point;
  normal: Point;
  keyId?: string;
}
export interface Parameters {
  seed: string;
  rooms: number;
  symmetry: number;
  loops: number;
  layout?: Layout;
  theme?: Theme;
  shapes?: "mixed" | "rectangular" | "round" | "polygonal";
  variety?: number;
  compactness?: number;
  winding?: number;
  props?: number;
  water?: number;
  secrets?: number;
  danger?: number;
  levels?: boolean;
  backdoor?: boolean;
  colonnades?: boolean;
  diagonals?: boolean;
  maxCorridorLength?: number;
  curves?: boolean;
}
export type PropKind =
  | "column"
  | "altar"
  | "statue"
  | "chest"
  | "sarcophagus"
  | "table"
  | "bed"
  | "well"
  | "rubble"
  | "urn"
  | "bookshelf"
  | "trap"
  | "key"
  | "stairs-up"
  | "stairs-down";
export interface Prop extends Point {
  id: string;
  kind: PropKind;
  room: number;
  w: number;
  h: number;
  rotation: number;
  blocking: boolean;
  keyId?: string;
}
export interface RoomNote {
  room: number;
  text: string;
  visible: boolean;
  position?: Point;
}
export interface WaterCell extends Point {
  depth: number;
}
export interface Dungeon {
  version: "0.4.0";
  parameters: Parameters;
  rooms: Room[];
  connections: Connection[];
  doors: Door[];
  floor: Point[];
  entrance: Point;
  exit: Point;
  exitRoom: number;
  route: Point[];
  attempts: number;
  bound: number;
  warnings: string[];
  title: string;
  story: string;
  notes: RoomNote[];
  props: Prop[];
  water: WaterCell[];
  backdoor?: Point;
  planner?: {
    algorithm: "circulation-grammar-v1" | "spatial-program-v2";
    motifs: string[];
    chamberCount: number;
    arcCount: number;
    diagonalCount: number;
    maxUninterruptedWalk: number;
    rejectedPlacements: number;
    requestedRooms: number;
  };
  program?: {
    revision?: number;
    regions?: {id:string;mode:'hub'|'gallery'|'sequence'|'branching';axis:'x'|'y';anchor:number;members:number[]}[];
    returns?: { policy?: "branch-coverage-v1"; minimum: number; target: number; alternatives: { id: number; from: number; to: number; treePath: number[] }[] };
    returnStage?: "before-destinations";
    regionalRelaxed?: boolean;
    branchRepair?: {
      attempted: number; accepted: boolean; before: number; after: number;
      policy?: "balanced-feedback-v1";
      considered?: number; probeBudget?: number; probes?: number;
      rejections?: Record<string, number>;
      compositionBefore?: { occupancy: number; aspectRatio: number; principalAspect: number };
      compositionAfter?: { occupancy: number; aspectRatio: number; principalAspect: number };
    };
    quality?: {maxBranchTravel:number;largestEmptyFraction:number;repetition:number;serialRun:number;cycleCoverage:number;score:number};
    interfaceRules?: "component-ports-v1";
    rooms: {
      id: number;
      purpose: string;
      access: "public" | "private";
      district: string;
      parent: number | null;
      area: [number, number];
      construction:
        | "rectangle"
        | "annex"
        | "sequence"
        | "wings"
        | "gallery"
        | "passage"
        | "regular";
      focal?: "circle" | "hexagon" | "octagon";
      parts: string[];
      spatial: NonNullable<Room["spatial"]>;
    }[];
    required: { from: number; to: number; reason: string }[];
    optional: { from: number; to: number; reason: string }[];
    objective: number;
    candidates: number;
    rejected: number;
    backtracks: number;
    score: number;
    composition?: { aspectRatio:number; principalAspect:number; occupancy:number; accepted:boolean; issues:string[] };
    evaluation: {
      compactness: number;
      corridorFraction: number;
      meanLinkLength: number;
      cycles: number;
      privateThroughRooms: number;
      composites: number;
      specials: number;
      topology: string;
      passages?: number;
      turningPassages?: number;
      branchingPassages?: number;
    };
  };
  stairs?: {
    room: number;
    center: Point;
    innerRadius: number;
    width: number;
    start: number;
    sweep: number;
    treads: number;
    direction: "up" | "down";
  }[];
  metrics: {
    routingSearches: number;
    routingExpanded: number;
    routingFailures: number;
    rejectedLength: number;
    rejectedDetour: number;
    rejectedBends: number;
    rejectedCollision: number;
  };
}
export interface Validation {
  valid: boolean;
  errors: string[];
  reachableRooms: number;
  reachableCells: number;
  components: number;
  loops: number;
}
export type StylePreset =
  "parchment" | "graphite" | "blueprint" | "ancient" | "minimal";
export interface DrawingSettings {
  view: "ink" | "geometry" | "graph";
  hatch: number;
  grid: boolean;
  route: boolean;
  style?: StylePreset;
  shading?: "hatching" | "stone" | "bricks" | "dots" | "none";
  gridMode?: "solid" | "dotted" | "dashed" | "broken";
  smallGrid?: boolean;
  notes?: "off" | "floating" | "tailed" | "legend" | "symbols" | "numbers";
  showProps?: boolean;
  showWater?: boolean;
  showSecrets?: boolean;
  showTitle?: boolean;
  showExits?: boolean;
  shadows?: boolean;
  monochrome?: boolean;
  stage?: number;
  rotate?: number;
  autoRotate?: boolean;
  selectedRoom?: number;
  inkColor?: string;
  paperColor?: string;
  floorColor?: string;
  waterColor?: string;
  lineWidth?: number;
  fontSize?: number;
  font?: "serif" | "sans" | "mono";
  corridorMetrics?: boolean;
  showProgram?: boolean;
  showComponents?: boolean;
}
export const DEFAULT_PARAMETERS: Parameters = {
  seed: "1473",
  rooms: 20,
  symmetry: 0.65,
  loops: 0.55,
  layout: "program",
  theme: "temple",
  shapes: "mixed",
  variety: 0.8,
  compactness: 0.65,
  winding: 0.55,
  props: 0.35,
  water: 0,
  secrets: 0.2,
  danger: 0.25,
  levels: true,
  backdoor: false,
  colonnades: true,
  diagonals: true,
  maxCorridorLength: 12,
  curves: true,
};
export const DEFAULT_DRAWING: DrawingSettings = {
  view: "geometry",
  hatch: 0,
  grid: true,
  route: false,
  style: "minimal",
  shading: "none",
  gridMode: "dashed",
  smallGrid: false,
  notes: "numbers",
  showProps: false,
  showWater: false,
  showSecrets: true,
  showTitle: true,
  showExits: true,
  shadows: false,
  monochrome: false,
  stage: 4,
  rotate: 0,
  lineWidth: 1,
  fontSize: 15,
  font: "sans",
  autoRotate: false,
  corridorMetrics: true,
  showProgram: true,
  showComponents: false,
};
