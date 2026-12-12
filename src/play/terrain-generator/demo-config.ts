import type { TerrainParams } from "../../algorithms/terrain/index.ts";

export const CANVAS_WIDTH = 800;
export const CANVAS_HEIGHT = 800;
export const DEFAULT_SEED = 212311;

export const SEASONS = [
    { value: -1, label: "Deep winter" },
    { value: -0.5, label: "Winter" },
    { value: 0, label: "Mild" },
    { value: 0.5, label: "Summer" },
    { value: 1, label: "Hot summer" },
] as const;

export function seasonName(value: number): string {
    return SEASONS.find((season) => season.value === value)?.label ?? String(value);
}

export interface ParamSpec {
    readonly key: keyof TerrainParams;
    readonly label: string;
    readonly hint: string;
    readonly min: number;
    readonly max: number;
    readonly step: number;
}

export const TERRAIN_PARAM_SPECS: readonly ParamSpec[] = [
    {
        key: "basePeriod",
        label: "Base period",
        hint: "Lattice cells for the first octave. Higher = finer features.",
        min: 2,
        max: 32,
        step: 1,
    },
    {
        key: "elevationExponent",
        label: "Elevation exponent",
        hint: "pow(e, exponent). Higher pushes mid elevations into valleys; lower lifts them toward peaks.",
        min: 0.5,
        max: 8,
        step: 0.1,
    },
    {
        key: "moistureContrast",
        label: "Moisture contrast",
        hint: "Spreads moisture around 0.5. Higher = more biome variety.",
        min: 0.5,
        max: 6,
        step: 0.1,
    },
    {
        key: "freqMultiplier",
        label: "Frequency multiplier",
        hint: "Frequency ratio between octaves. Default 2.",
        min: 1,
        max: 12,
        step: 1,
    },
];
