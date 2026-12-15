import { clamp01 } from "../../utils/math.ts";
import { hexToRgb } from "../../utils/color.ts";
import type { Rgb } from "../../utils/color.ts";

/** Biome codes. A const object keeps this erasable (the project forbids enums). */
export const Biome = {
    OCEAN: 0,
    BEACH: 1,
    BARE: 2,
    ICE: 3,
    TUNDRA: 4,
    MOUNTAINS: 5,
    HILLS: 6,
    FOREST: 7,
    DESERT: 8,
    PLAINS: 9,
    MARSH: 10,

    LAKE: 11,
} as const;

export type Biome = (typeof Biome)[keyof typeof Biome];

/** Encoding order; count arrays use the same index. */
export const BIOME_VALUES: readonly Biome[] = [
    Biome.OCEAN,
    Biome.BEACH,
    Biome.BARE,
    Biome.ICE,
    Biome.TUNDRA,
    Biome.MOUNTAINS,
    Biome.HILLS,
    Biome.FOREST,
    Biome.DESERT,
    Biome.PLAINS,
    Biome.MARSH,

    Biome.LAKE,
];

/** Presentation and movement data for one biome. */
export interface BiomeProfile {
    readonly name: string;
    readonly color: string;
    readonly terrainCost: number;
    readonly passable: boolean;
}

export const BIOME_PROFILES: Readonly<Record<Biome, BiomeProfile>> = {
    [Biome.OCEAN]: { name: "Ocean", color: "#3B3F73", terrainCost: 8, passable: false },
    [Biome.BEACH]: { name: "Beach", color: "#DFCEA1", terrainCost: 1.3, passable: true },
    [Biome.DESERT]: { name: "Desert", color: "#E2B28A", terrainCost: 1.8, passable: true },
    [Biome.BARE]: { name: "Barren", color: "#CDB790", terrainCost: 1.7, passable: true },
    [Biome.PLAINS]: { name: "Plains", color: "#D2DCA9", terrainCost: 1, passable: true },
    [Biome.FOREST]: { name: "Forest", color: "#5F9E55", terrainCost: 1.6, passable: true },
    [Biome.MARSH]: { name: "Marsh", color: "#728657", terrainCost: 2.3, passable: true },
    [Biome.HILLS]: { name: "Hills", color: "#AAB898", terrainCost: 1.9, passable: true },
    [Biome.MOUNTAINS]: { name: "Mountains", color: "#B9B6BD", terrainCost: 3.2, passable: true },
    [Biome.TUNDRA]: { name: "Tundra", color: "#D6E0D9", terrainCost: 1.5, passable: true },
    [Biome.ICE]: { name: "Ice", color: "#ECECEC", terrainCost: 2.4, passable: true },
    [Biome.LAKE]: { name: "Lake", color: "#8fecff", terrainCost: 8, passable: false },
};

/** Biome base color as a numeric RGB tuple (cached). */
const BIOME_RGB: Readonly<Record<Biome, Rgb>> = Object.fromEntries(
    BIOME_VALUES.map((biome) => [biome, hexToRgb(BIOME_PROFILES[biome].color)]),
) as Record<Biome, Rgb>;

export function biomeRgb(biome: Biome): Rgb {
    return BIOME_RGB[biome];
}

/**
 * Base biome classification. This is generated once and never changes with
 * weather; snow is a separate overlay layer.
 */
export function classifyBiome(e: number, m: number): Biome {
    if (e < 0.20) return Biome.OCEAN;

    if (e > 0.42) {
        if (m < 0.35) return Biome.MOUNTAINS;
        if (m < 0.65) return Biome.TUNDRA;
        return Biome.ICE;
    }
    if (e > 0.30) {
        if (m < 0.30) return Biome.HILLS;
        return Biome.FOREST;
    }

    if (m < 0.30) return Biome.DESERT;
    if (m > 0.70) return Biome.MARSH;
    if (m > 0.50) return Biome.FOREST;
    return Biome.PLAINS;
}

/**
 * Temperature for the weather layer.
 *
 * `season` runs from -1 (deep winter) to 1 (hot summer). Only elevation and
 * season matter, so the result is seamless on a torus.
 */
export function computeTemperature(elevation: number, season: number): number {
    const elev = clamp01(elevation);
    const seasonal = Math.max(-1, Math.min(1, season)) * 0.35;
    const altitudePenalty = Math.max(0, elev - 0.32) * 2.0;

    return clamp01(0.75 + seasonal - altitudePenalty);
}

/** Snow overlay: 0 = none, 1 = shallow, 2 = deep. */
export function computeSnowCover(temperature: number, moisture: number): number {
    if (temperature < 0.15 && moisture > 0.3) return 2;
    if (temperature < 0.30 && moisture > 0.4) return 1;
    return 0;
}

export interface WeatherDebuff {
    readonly moveSpeed: number;
    readonly combatPenalty: number;
}

const NO_SNOW: WeatherDebuff = { moveSpeed: 1.0, combatPenalty: 1.0 };
const SHALLOW_SNOW: WeatherDebuff = { moveSpeed: 0.75, combatPenalty: 0.9 };
const DEEP_SNOW: WeatherDebuff = { moveSpeed: 0.50, combatPenalty: 0.8 };

/** Movement/combat multiplier for a snow-cover level. */
export function getWeatherDebuff(snowCover: number): WeatherDebuff {
    if (snowCover >= 2) return DEEP_SNOW;
    if (snowCover === 1) return SHALLOW_SNOW;
    return NO_SNOW;
}
