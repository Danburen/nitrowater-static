import { parseCellKey } from "./chunk.ts";
import type { CellPos } from "./chunk.ts";
import type { TownTerrain } from "./terrain.ts";

export const TileId = {
    Empty: 0,
    House: 1,
    Yard: 2,
    Decor: 3,
    Garden: 4,
} as const;

export type TileId = (typeof TileId)[keyof typeof TileId];

/** Presentation metadata for placement tiles (debug rendering / legends). */
export interface TileProfile {
    readonly name: string;
    readonly color: string;
}

export const TILE_PROFILES: Readonly<Record<number, TileProfile>> = {
    [TileId.House]: { name: "House", color: "#c86b4a" },
    [TileId.Yard]: { name: "Yard", color: "#8a9a6a" },
    [TileId.Decor]: { name: "Decor", color: "#6b8f6a" },
    [TileId.Garden]: { name: "Garden", color: "#5f8f55" },
};

export type HouseShapeId = "Single" | "I" | "L" | "O";

export interface HousePlacement {
    /** Local origin cell of the chosen shape variant (min corner). */
    anchor: CellPos;
    shape: HouseShapeId;
    /** All occupied world cells; also present as TileId.House in `tiles`. */
    cells: CellPos[];
}

export interface PlacementOptions {
    /** Max BFS distance from road to consider. */
    maxDistance?: number;
    /** Min plot size (cells) to place a house. */
    minPlotSize?: number;
    /** When present, water/river cells are skipped so decor never floods. */
    terrain?: TownTerrain;
}

export interface TownPlacement {
    /** Sparse world-cell -> tile id (roads are NOT included). */
    tiles: Map<string, TileId>;
    /** For chunk cropping/debug. */
    bounds: { minX: number; minZ: number; maxX: number; maxZ: number };
    /** Multi-cell house instances; their cells are also House in `tiles`. */
    houses: HousePlacement[];
}

/** Mark sparse placement tiles into a chunk-local mask (values are TileId). */
export function markPlacementIntoMask(
    placement: TownPlacement,
    minCellX: number,
    minCellZ: number,
    width: number,
    height: number,
    mask: Uint8Array,
): number {
    let count = 0;
    for (const [key, tile] of placement.tiles) {
        if (tile === TileId.Empty) continue;
        const cell = parseCellKey(key);
        if (!cell) continue;
        const localX = cell.x - minCellX;
        const localZ = cell.z - minCellZ;
        if (localX < 0 || localZ < 0 || localX >= width || localZ >= height) continue;
        const index = localZ * width + localX;
        if (mask[index] !== 0) continue; // road or earlier town wins
        mask[index] = tile;
        count++;
    }
    return count;
}
