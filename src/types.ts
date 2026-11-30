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
  | "courtyard";
export type Layout = "organic" | "axial" | "radial" | "clusters" | "string";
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
}
export interface Connection {
  id: number;
  from: number;
  to: number;
  cells: Point[];
  kind: "tree" | "loop";
  detourSaved?: number;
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
  version: "0.3.0";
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
  metrics: {
    routingSearches: number;
    routingExpanded: number;
    routingFailures: number;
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
}
export const DEFAULT_PARAMETERS: Parameters = {
  seed: "1473",
  rooms: 20,
  symmetry: 0.65,
  loops: 0.55,
  layout: "axial",
  theme: "temple",
  shapes: "mixed",
  variety: 0.8,
  compactness: 0.65,
  winding: 0.55,
  props: 0.7,
  water: 0.12,
  secrets: 0.2,
  danger: 0.25,
  levels: true,
  backdoor: false,
  colonnades: true,
};
export const DEFAULT_DRAWING: DrawingSettings = {
  view: "ink",
  hatch: 0.8,
  grid: true,
  route: false,
  style: "parchment",
  shading: "hatching",
  gridMode: "dotted",
  smallGrid: false,
  notes: "symbols",
  showProps: true,
  showWater: true,
  showSecrets: true,
  showTitle: true,
  showExits: true,
  shadows: true,
  monochrome: false,
  stage: 4,
  rotate: 0,
  lineWidth: 1,
  fontSize: 15,
  font: "serif",
  autoRotate: true,
};
