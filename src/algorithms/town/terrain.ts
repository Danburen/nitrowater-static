import { periodicNoise2D } from "../noise/perlin.ts";
import { biomeRgb, Biome, classifyBiome } from "../terrain/biome.ts";
import { hashUnit } from "../../utils/hashUtil.ts";
import { clamp01 } from "../../utils/math.ts";
import { rgbToHex, shadeRgb } from "../../utils/color.ts";
import { ROAD_CELL_SIZE } from "./chunk.ts";
import { RiverNetwork } from "./river.ts";
import type { RiverOptions } from "./river.ts";

export interface TerrainCell {
    elevation: number;
    moisture: number;
    biome: Biome;
    color: string;
    river: boolean;
    /** River width in world units (0 when not a river). */
    riverWidth: number;
    tree: boolean;
}

export interface TerrainOptions {
    /** Base noise period in world units. */
    period?: number;
    seaLevel?: number;
    /** Spring-tracing river network options. */
    river?: RiverOptions;
}

interface ResolvedTerrainOptions {
    period: number;
    seaLevel: number;
    river: RiverOptions;
}

const DEFAULTS: ResolvedTerrainOptions = {
    period: 720,
    seaLevel: 0.36,
    river: {},
};

/**
 * Land elevation is remapped into the biome classifier's curve. Keeping the
 * base low and the range moderate gives ~50% lowland (plains/forest/desert),
 * ~40% hills/forest and only a small alpine band, instead of tundra everywhere.
 */
const LAND_BASE = 0.16;
const LAND_RANGE = 0.55;

/** Colors shared by the terrain layer and the demo renderer. */
export const TOWN_TERRAIN_COLORS = {
    river: "#4f8fc9",
    tree: "#2f6b3a",
} as const;

export class TownTerrain {
    private readonly seed: number;
    private readonly opts: ResolvedTerrainOptions;
    private readonly rivers: RiverNetwork;

    constructor(seed: number, options: TerrainOptions = {}) {
        this.seed = seed | 0;
        this.opts = { ...DEFAULTS, ...options };
        this.rivers = new RiverNetwork(
            (worldX, worldZ) => this.elevationAt(worldX, worldZ),
            this.opts.seaLevel,
            this.seed,
            this.opts.river,
        );
    }

    /** Suitability for town attractors/roads (0..1). */
    suitability(worldX: number, worldZ: number): number {
        const s = this.sample(worldX, worldZ);
        if (s.river) return 0.05;
        switch (s.biome) {
            case Biome.OCEAN:
            case Biome.LAKE:
                return 0;
            case Biome.BEACH:
                return 0.15;
            case Biome.MARSH:
                return 0.2;
            case Biome.DESERT:
                return 0.35;
            case Biome.ICE:
            case Biome.BARE:
                return 0.12;
            case Biome.MOUNTAINS:
                return 0.08;
            case Biome.TUNDRA:
                return 0.35;
            case Biome.HILLS:
                return 0.6;
            case Biome.FOREST:
                return 0.75;
            case Biome.PLAINS:
                return 1.0;
            default:
                return 0.5;
        }
    }

    /** Terrain elevation at a world position, ignoring water/rivers. */
    elevationAt(worldX: number, worldZ: number): number {
        const p = this.opts.period;
        const nx = worldX / p;
        const nz = worldZ / p;

        // Continental mask (large scale) so oceans/continents actually appear.
        const continent = periodicNoise2D(nx * 0.55, nz * 0.55, 0, 0, this.seed + 17) * 0.5 + 0.5;

        // Elevation: fBm.
        let e = 0;
        let amp = 1;
        let freq = 1;
        let sum = 0;
        for (let o = 0; o < 5; o++) {
            e += amp * (periodicNoise2D(nx * freq, nz * freq, 0, 0, this.seed + o * 101) * 0.5 + 0.5);
            sum += amp;
            amp *= 0.5;
            freq *= 2;
        }
        e = e / sum;
        // Blend with continent mask; keep range wide so sea/land both exist.
        return clamp01(e * 0.65 + continent * 0.55 - 0.08);
    }

    /** Moisture field at a world position. */
    moistureAt(worldX: number, worldZ: number): number {
        const p = this.opts.period;
        const nx = worldX / p;
        const nz = worldZ / p;

        // Moisture: lower frequency.
        let m = 0;
        let amp = 1;
        let freq = 1;
        let sum = 0;
        for (let o = 0; o < 4; o++) {
            m += amp * (periodicNoise2D(nx * freq + 31.7, nz * freq - 17.3, 0, 0, this.seed + 500 + o * 131) * 0.5 + 0.5);
            sum += amp;
            amp *= 0.55;
            freq *= 2.1;
        }
        return clamp01((m / sum - 0.5) * 1.3 + 0.5);
    }

    /** Sample terrain at a world position (world units). */
    sample(worldX: number, worldZ: number): Omit<TerrainCell, "tree"> {
        const elevation = this.elevationAt(worldX, worldZ);
        const moisture = this.moistureAt(worldX, worldZ);
        const biome = classifyBiomeWithSea(elevation, moisture, this.opts.seaLevel);
        const water = this.rivers.sample(worldX, worldZ);
        const color = shadeBiome(biome, elevation, water.river);
        return {
            elevation,
            moisture,
            biome,
            color,
            river: water.river,
            riverWidth: water.width,
        };
    }

    /** Detailed per-road-cell info (includes deterministic trees/decor). */
    sampleCell(cellX: number, cellZ: number): TerrainCell {
        const wx = (cellX + 0.5) * ROAD_CELL_SIZE;
        const wz = (cellZ + 0.5) * ROAD_CELL_SIZE;
        const base = this.sample(wx, wz);
        const tree = canHaveTree(base.biome, base.river) && hashUnit(cellX, cellZ, this.seed ^ 0x71d4) > 0.72;
        return { ...base, tree };
    }
}

function classifyBiomeWithSea(e: number, m: number, seaLevel: number): Biome {
    if (e < seaLevel) return Biome.OCEAN;
    // narrow beach band just above sea level
    const shore = seaLevel + 0.035;
    if (e < shore) return Biome.BEACH;
    // scale remaining land range into original classify curve
    const land = (e - shore) / Math.max(0.0001, 1 - shore);
    return classifyBiome(LAND_BASE + land * LAND_RANGE, m);
}

function canHaveTree(biome: Biome, river: boolean): boolean {
    if (river) return false;
    return biome === Biome.FOREST || biome === Biome.PLAINS || biome === Biome.HILLS || biome === Biome.MARSH || biome === Biome.TUNDRA;
}

function shadeBiome(biome: Biome, elevation: number, river: boolean): string {
    if (river) return TOWN_TERRAIN_COLORS.river;
    const base = biomeRgb(biome);
    // Oceans get depth shading; land gets elevation shading.
    const factor = (biome === Biome.OCEAN || biome === Biome.LAKE)
        ? 0.55 + elevation * 0.9
        : 0.78 + elevation * 0.42;
    return rgbToHex(shadeRgb(base, factor));
}
