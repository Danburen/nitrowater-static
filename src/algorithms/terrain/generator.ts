import { BIOME_PROFILES, classifyBiome } from "./biome.ts";
import { TerrainField } from "./field.ts";
import type { TerrainFieldOptions } from "./field.ts";
import { BiomeMap } from "./map.ts";
import type { TerrainSource } from "./map.ts";
import type { Domain } from "../voronoi/types.ts";

/** Compose the periodic field, classifier and biome table into a `BiomeMap`. */
export class TerrainGenerator {
    private readonly field: TerrainField;

    constructor(seed: number, domain: Domain, opts: TerrainFieldOptions = {}) {
        this.field = new TerrainField(domain, seed, opts);
    }

    build(source: TerrainSource): BiomeMap {
        const count = source.sites.length;
        const map = new BiomeMap(count);

        for (let site = 0; site < count; site++) {
            const cell = source.cells[site];
            const point = cell.bounded ? cell.centroid : source.sites[site];
            const sample = this.field.sample(point);
            const biome = classifyBiome(sample.elevation, sample.moisture);
            const profile = BIOME_PROFILES[biome];

            map.elevation[site] = sample.elevation;
            map.moisture[site] = sample.moisture;
            map.biome[site] = biome;
            map.terrainCost[site] = profile.terrainCost;
            map.passable[site] = profile.passable ? 1 : 0;
        }

        return map;
    }
}
