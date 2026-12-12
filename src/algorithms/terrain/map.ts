import {
    BIOME_VALUES,
    Biome,
    computeSnowCover,
    computeTemperature,
    getWeatherDebuff,
} from "./biome.ts";
import type { WeatherDebuff } from "./biome.ts";
import type { VoronoiGraph } from "../voronoi/types.ts";

/** Read-only view of one cell; materialized on demand, never stored. */
export interface BiomeCell {
    readonly site: number;
    readonly elevation: number;
    readonly moisture: number;
    readonly biome: Biome;
    readonly terrainCost: number;
    readonly passable: boolean;
}

/** Compact terrain result: typed arrays, no per-cell objects. */
export class BiomeMap {
    readonly biome: Uint8Array;
    readonly elevation: Float32Array;
    readonly moisture: Float32Array;
    readonly snowCover: Uint8Array;
    readonly terrainCost: Float32Array;
    readonly passable: Uint8Array;

    constructor(count: number) {
        this.biome = new Uint8Array(count);
        this.elevation = new Float32Array(count);
        this.moisture = new Float32Array(count);
        this.snowCover = new Uint8Array(count);
        this.terrainCost = new Float32Array(count);
        this.passable = new Uint8Array(count);
    }

    get siteCount(): number {
        return this.biome.length;
    }

    biomeAt(site: number): Biome {
        return this.biome[site] as Biome;
    }

    cell(site: number): BiomeCell {
        return {
            site,
            elevation: this.elevation[site],
            moisture: this.moisture[site],
            biome: this.biomeAt(site),
            terrainCost: this.terrainCost[site],
            passable: this.passable[site] === 1,
        };
    }

    /** Number of cells per biome; index is the `Biome` code. */
    counts(): Uint32Array {
        const counts = new Uint32Array(BIOME_VALUES.length);

        for (const biome of this.biome) {
            counts[biome] += 1;
        }

        return counts;
    }

    /**
     * Recompute the snow overlay for a new season.
     *
     * The base biome, terrain cost and passability are not touched, so A*
     * never sees weather. Elevation and moisture are cached.
     */
    updateWeather(season: number): void {
        for (let site = 0; site < this.siteCount; site++) {
            if (this.biome[site] === Biome.OCEAN) {
                this.snowCover[site] = 0;
                continue;
            }

            const temperature = computeTemperature(this.elevation[site], season);
            this.snowCover[site] = computeSnowCover(
                temperature,
                this.moisture[site],
            );
        }
    }

    /** Convenience lookup for the currently cached snow level of a cell. */
    getWeatherDebuff(site: number): WeatherDebuff {
        return getWeatherDebuff(this.snowCover[site]);
    }

    /** Write terrain costs into the graph so `findCellPath` uses them by default. */
    applyToGraph(graph: VoronoiGraph): void {
        const count = Math.min(graph.cellCost.length, this.siteCount);

        for (let site = 0; site < count; site++) {
            graph.cellCost[site] = this.terrainCost[site];
        }
    }
}

/** `TerrainGenerator` only needs the graph's domain, sites and cells. */
export type TerrainSource = Pick<VoronoiGraph, "domain" | "sites" | "cells">;
