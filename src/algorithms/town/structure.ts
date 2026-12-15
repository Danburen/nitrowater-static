/**
 * Declarative town structure description.
 *
 * This mirrors the vanilla StructureSet / StructurePlacement split:
 *   - placement decides which chunk owns a structure start,
 *   - the structure definition decides how big the baked layout is.
 *
 * Only one structure set (the town) exists for now. The weighted structure
 * list is kept so buildings / plazas can be added as sibling structures later
 * without changing the placement code.
 */

export type SpreadType = "linear" | "triangular";

/** Random spread placement, expressed in chunks. */
export interface RandomSpreadPlacement {
    /** Placement grid cell size in chunks. One candidate anchor per grid cell. */
    spacing: number;
    /** Minimum distance (in chunks) kept between anchors in adjacent grid cells. */
    separation: number;
    /** Placement salt, mixed into anchor/frequency hashes. */
    salt: number | bigint;
    spreadType: SpreadType;
    /** Optional placement frequency in [0, 1], default 1. */
    frequency?: number;
}

export interface StructureSelectionEntry {
    structureId: string;
    weight: number;
}

export interface StructureSet {
    structures: StructureSelectionEntry[];
    placement: RandomSpreadPlacement;
}

import type { AttractorModeOption } from "./attractors.ts";

/** Seed-derived per-town multiplier range. Min/max are inclusive. */
export interface TownScaleRange {
    min: number;
    max: number;
}

/** Hard bounds for user-facing scale ranges, keeping layouts bounded. */
export const TOWN_SCALE_LIMITS = {
    growth: { min: 0.5, max: 1.8 },
} as const satisfies Record<string, TownScaleRange>;

/** Default per-town variation ranges around the base structure values. */
export const DEFAULT_TOWN_SCALE_RANGES = {
    growth: { min: 0.75, max: 1.35 },
} as const satisfies Record<string, TownScaleRange>;

/** Hard bounds for the per-town attractor count cap. */
export const TOWN_ATTRACTOR_LIMITS = {
    min: 16,
    max: 200,
} as const;

/** Default hard cap on per-town attractors. */
export const DEFAULT_MAX_ATTRACTOR_COUNT = 80;

/** Hard bounds for per-town branch max-life (in lattice steps). */
export const TOWN_MAX_LIFE_LIMITS = {
    min: 2,
    max: 32,
} as const;

/** Default per-town max-life variation range. */
export const DEFAULT_TOWN_MAX_LIFE_RANGE = {
    min: 5,
    max: 16,
} as const satisfies TownScaleRange;

/** Clamp a range to hard limits and repair inverted/undefined values. */
export function normalizeScaleRange(
    range: Partial<TownScaleRange> | undefined,
    fallback: TownScaleRange,
    limits: TownScaleRange,
): TownScaleRange {
    const rawMin = Number(range?.min ?? fallback.min);
    const rawMax = Number(range?.max ?? fallback.max);
    const safeMin = Number.isFinite(rawMin) ? rawMin : fallback.min;
    const safeMax = Number.isFinite(rawMax) ? rawMax : fallback.max;
    const a = Math.min(limits.max, Math.max(limits.min, Math.min(safeMin, safeMax)));
    const b = Math.min(limits.max, Math.max(limits.min, Math.max(safeMin, safeMax)));
    return { min: a, max: b };
}

export function normalizeMaxAttractorCount(
    value: number | undefined,
    fallback: number = DEFAULT_MAX_ATTRACTOR_COUNT,
): number {
    const raw = Number(value ?? fallback);
    const safe = Number.isFinite(raw) ? Math.round(raw) : fallback;
    return Math.min(TOWN_ATTRACTOR_LIMITS.max, Math.max(TOWN_ATTRACTOR_LIMITS.min, safe));
}

/** Everything the space-colonization road baker needs. */
export interface TownStructureDefinition {
    id: string;
    /** Road network radius in world units. */
    radius: number;
    /** A branch only reacts to attractors within this distance (cells). */
    influenceRadius: number;
    /** How many steps a branch may go without reaching an attractor. */
    maxLife: number;
    /** Safety cap for the baked road tree. */
    maxRoadCells: number;
    /** Safety cap for the colonization loop. */
    maxIterations: number;
    /** Per-structure salt, mixed into the town layout seed. */
    salt: number | bigint;
    /** Attractor distribution mode. "auto" picks deterministically by seed. */
    attractorMode?: AttractorModeOption;
    /** Per-town growth multiplier range, derived deterministically from layout seed. */
    growthScaleRange?: TownScaleRange;
    /** Per-town attractor count used for scatter generation. */
    maxAttractorCount?: number;
    /** Per-town branch max-life range (integer lattice steps), derived from layout seed. */
    maxLifeRange?: TownScaleRange;
}

/**
 * 8-chunk placement grid cells (512 world units), separation 4 chunks.
 *
 * Offsets are picked in [0, spacing - separation), so two anchors in adjacent
 * grid cells are at least (separation + 1) chunks apart. With radius 120
 * (diameter 240 = 3.75 chunks) towns stay visually separate.
 */
export const TOWN_PLACEMENT: RandomSpreadPlacement = {
    spacing: 8,
    separation: 4,
    salt: 0x54a17c3d,
    spreadType: "linear",
};

export const TOWN_STRUCTURE: TownStructureDefinition = {
    id: "town:road_network",
    radius: 120,
    influenceRadius: 7,
    maxLife: 10,
    maxRoadCells: 2400,
    maxIterations: 1600,
    salt: 0x2f6b91a7,
    attractorMode: "auto",
    growthScaleRange: { ...DEFAULT_TOWN_SCALE_RANGES.growth },
    maxAttractorCount: DEFAULT_MAX_ATTRACTOR_COUNT,
    maxLifeRange: { ...DEFAULT_TOWN_MAX_LIFE_RANGE },
};

export const TOWN_STRUCTURE_SET: StructureSet = {
    structures: [{ structureId: TOWN_STRUCTURE.id, weight: 1 }],
    placement: TOWN_PLACEMENT,
};
