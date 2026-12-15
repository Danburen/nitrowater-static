import {LRUCacheLinked} from "../common/memory.ts";
import {floorDiv} from "../../utils/math.ts";
import type {ChunkPos, StructureStartRef, TownChunkData} from "./chunk.ts";
import {
    CELLS_PER_CHUNK,
    CELLS_PER_CHUNK_MASK,
    CHUNK_SIZE,
    ROAD_CELL_SIZE,
    chunkCellBounds,
} from "./chunk.ts";
import type {TownRoadLayout} from "./roadNetwork.ts";
import {generateTownRoadLayout, markLayoutIntoMask} from "./roadNetwork.ts";
import {generateTownPlacement} from "./townPieceGenerator.ts";
import {markPlacementIntoMask} from "./placement.ts";
import type {TownPlacement} from "./placement.ts";
import {seed32, TownRandom} from "./random.ts";
import type {RandomSpreadPlacement, TownScaleRange, TownStructureDefinition} from "./structure.ts";
import {
    DEFAULT_MAX_ATTRACTOR_COUNT,
    DEFAULT_TOWN_MAX_LIFE_RANGE,
    DEFAULT_TOWN_SCALE_RANGES,
    normalizeMaxAttractorCount,
    normalizeScaleRange,
    TOWN_MAX_LIFE_LIMITS,
    TOWN_PLACEMENT,
    TOWN_SCALE_LIMITS,
    TOWN_STRUCTURE,
} from "./structure.ts";
import {normalizeLevelSeed} from "../../utils/seedHelper.ts";
import type {AttractorModeOption} from "./attractors.ts";
import {TownTerrain} from "./terrain.ts";
import type {TerrainOptions} from "./terrain.ts";
import type {BoundingBox} from "../common/physics.ts";
import {intersectsBoundingBox} from "../common/physics.ts";
import type {TownPieceGenerationMeta, TownStructurePiece, TownStructureReference} from "./pipeline.ts";
import {
    TownStructureStart,
    createBoundingBox,
} from "./pipeline.ts";

export interface TownStart {
    anchorChunk: ChunkPos;
    centerX: number;
    centerZ: number;
    structureId: string;
}

export interface TownGeneratorOptions {
    structure?: TownStructureDefinition;
    placement?: RandomSpreadPlacement;
    chunkCacheCapacity?: number;
    townCacheCapacity?: number;
    /** Override attractor sampling mode for all towns. "auto" picks by seed. */
    attractorMode?: AttractorModeOption;
    /** Per-town growth multiplier range, derived deterministically from layout seed. */
    growthScaleRange?: Partial<TownScaleRange>;
    /** Per-town attractor count used for scatter generation. */
    maxAttractorCount?: number;
    /** Per-town branch max-life range (integer lattice steps), derived from layout seed. */
    maxLifeRange?: Partial<TownScaleRange>;
    /** Terrain options (noise/biome/sea level). */
    terrainOptions?: TerrainOptions;
}

interface ChunkPlacementStats {
    roadCount: number;
    tileCount: number;
}

/**
 * Chunk-driven town generator.
 *
 * Linear per-chunk pipeline (Minecraft-like stages):
 *   1. STRUCTURE_STARTS: RandomSpread placement finds the owning chunk, then
 *      StructureStart is baked into piece metadata + bounding boxes only.
 *   2. STRUCTURE_REFERENCES: collect start references whose bounding boxes
 *      intersect this chunk and store them on the target chunk.
 *   3. FULL / PLACE_IN_CHUNK: resolve each referenced start and write only the
 *      intersecting piece cells inside the current chunk.
 */
export class TownGenerator {
    private readonly levelSeed: bigint;
    private readonly seed: number;
    private readonly structure: TownStructureDefinition;
    private readonly placement: RandomSpreadPlacement;
    private readonly attractorMode: AttractorModeOption | undefined;
    private readonly growthScaleRange: TownScaleRange;
    private readonly maxLifeRange: TownScaleRange;
    private readonly maxAttractorCount: number;
    private readonly maxRadius: number;
    private readonly referenceReachChunks: number;
    public readonly terrain: TownTerrain;

    /** Baked structure starts (pieces + precise bounds). Source-start storage. */
    private readonly starts: LRUCacheLinked<string, TownStructureStart | null>;
    /** Target-chunk structure references (Minecraft: chunk.structureReferences). */
    private readonly chunkReferences: LRUCacheLinked<string, TownStructureReference[]>;
    /** Final chunk output cache (result of the linear pipeline). */
    private readonly chunks: LRUCacheLinked<string, TownChunkData>;

    private generatedChunks = 0;
    private generatedTowns = 0;

    constructor(seed: number | bigint = 0, options: TownGeneratorOptions = {}) {
        this.levelSeed = normalizeLevelSeed(seed);
        this.seed = Number(BigInt.asUintN(32, this.levelSeed));
        this.structure = options.structure ?? TOWN_STRUCTURE;
        this.placement = options.placement ?? TOWN_PLACEMENT;
        validatePlacement(this.placement);
        this.attractorMode = options.attractorMode;
        this.growthScaleRange = normalizeScaleRange(
            options.growthScaleRange ?? this.structure.growthScaleRange,
            DEFAULT_TOWN_SCALE_RANGES.growth,
            TOWN_SCALE_LIMITS.growth,
        );
        const maxLifeRange = normalizeScaleRange(
            options.maxLifeRange ?? this.structure.maxLifeRange,
            DEFAULT_TOWN_MAX_LIFE_RANGE,
            TOWN_MAX_LIFE_LIMITS,
        );
        this.maxLifeRange = {
            min: Math.round(maxLifeRange.min),
            max: Math.round(maxLifeRange.max),
        };
        this.maxAttractorCount = normalizeMaxAttractorCount(
            options.maxAttractorCount ?? this.structure.maxAttractorCount,
            DEFAULT_MAX_ATTRACTOR_COUNT,
        );
        this.maxRadius = this.structure.radius * this.growthScaleRange.max;
        this.terrain = new TownTerrain(this.seed, options.terrainOptions);
        // Start bounds include placement inflation (6 cells) and the possible
        // center shift (8 cells). Add one chunk of safety to the reference scan.
        const maxReachCells =
            Math.ceil(this.maxRadius / ROAD_CELL_SIZE) + 8 + 6 + 2;
        this.referenceReachChunks = Math.ceil(maxReachCells / CELLS_PER_CHUNK);

        const townCapacity = options.townCacheCapacity ?? 64;
        const chunkCapacity = options.chunkCacheCapacity ?? 1024;
        this.starts = new LRUCacheLinked(townCapacity);
        this.chunkReferences = new LRUCacheLinked(chunkCapacity);
        this.chunks = new LRUCacheLinked(chunkCapacity);
    }

    /**
     * Potential structure chunk for the region containing (chunkX, chunkZ).
     *
     * Floors the chunk coordinate into its spaced-grid region, then picks a
     * deterministic offset in [0, spacing - separation) with mixSeed + TownRandom.
     */
    public getAnchorChunk(chunkX: number, chunkZ: number): ChunkPos {
        const spacing = this.placement.spacing;
        const regionX = floorDiv(Math.floor(chunkX), spacing);
        const regionZ = floorDiv(Math.floor(chunkZ), spacing);
        const limit = spacing - this.placement.separation;
        const random = new TownRandom(
            seed32(this.levelSeed, regionX, regionZ, this.placement.salt),
        );
        return {
            x: regionX * spacing + random.nextSpread(limit, this.placement.spreadType),
            z: regionZ * spacing + random.nextSpread(limit, this.placement.spreadType),
        };
    }

    /** Potential structure chunk for one spaced-grid region cell. */
    public getRegionAnchor(regionX: number, regionZ: number): ChunkPos {
        const spacing = this.placement.spacing;
        return this.getAnchorChunk(
            Math.floor(regionX) * spacing,
            Math.floor(regionZ) * spacing,
        );
    }

    /** Simple deterministic frequency check for a candidate anchor chunk. */
    private isAnchorAllowed(anchor: ChunkPos): boolean {
        const frequency = this.placement.frequency ?? 1;
        if (!(frequency < 1)) return true;
        if (frequency <= 0) return false;
        const random = new TownRandom(
            seed32(
                this.levelSeed,
                anchor.x,
                anchor.z,
                this.placement.salt,
                0x5f3759df,
            ),
        );
        return random.nextFloat() < frequency;
    }

    /** World center of a town start anchor chunk. */
    public getStartCenter(anchorChunk: ChunkPos): { centerX: number; centerZ: number } {
        return {
            centerX: anchorChunk.x * CHUNK_SIZE + CHUNK_SIZE / 2,
            centerZ: anchorChunk.z * CHUNK_SIZE + CHUNK_SIZE / 2,
        };
    }

    /**
     * STRUCTURE_STARTS stage (Minecraft-like): bake structure pieces and their
     * precise bounding boxes for one potential anchor chunk.
     *
     * `chunk` may be any chunk position; only the RandomSpread anchor chunk for
     * its region can produce a start.
     */
    public getStructureStart(chunk: ChunkPos): TownStructureStart | null {
        const cx = Math.floor(chunk.x);
        const cz = Math.floor(chunk.z);
        const key = chunkKey(cx, cz);
        const cached = this.starts.get(key);
        if (cached !== undefined) return cached;

        const potentialAnchor = this.getAnchorChunk(cx, cz);
        const isPlacementChunk = potentialAnchor.x === cx && potentialAnchor.z === cz;
        if (!isPlacementChunk) {
            this.starts.set(key, null);
            return null;
        }

        const anchorChunk: ChunkPos = {x: cx, z: cz};
        let start: TownStructureStart | null = null;
        if (this.isAnchorAllowed(anchorChunk)) {
            const meta = this.resolveTownMeta(anchorChunk);
            if (meta) {
                start = this.bakeStructureStart(anchorChunk, meta);
            }
        }

        this.starts.set(key, start);
        return start;
    }

    /**
     * STRUCTURE_REFERENCES stage (Minecraft: createReferences).
     * Returns references stored for the target chunk.
     */
    public getStructureReferences(chunkX: number, chunkZ: number): TownStructureReference[] {
        const cx = Math.floor(chunkX);
        const cz = Math.floor(chunkZ);
        return this.structureReferenceStage(cx, cz);
    }

    /** Baked road piece/layout for a structure start. */
    public getTownLayout(anchorChunk: ChunkPos): TownRoadLayout {
        const start = this.requireStructureStart(anchorChunk);
        const piece = start.pieces.find((candidate) => candidate.type === "town_road");
        if (!piece || piece.type !== "town_road") {
            throw new Error(`No road piece at chunk (${anchorChunk.x}, ${anchorChunk.z})`);
        }
        return piece.layout;
    }

    /** Baked placement piece for a structure start. */
    public getTownPlacement(anchorChunk: ChunkPos): TownPlacement {
        const start = this.requireStructureStart(anchorChunk);
        const piece = start.pieces.find((candidate) => candidate.type === "town_placement");
        if (!piece || piece.type !== "town_placement") {
            throw new Error(`No placement piece at chunk (${anchorChunk.x}, ${anchorChunk.z})`);
        }
        return piece.placement;
    }

    private requireStructureStart(anchorChunk: ChunkPos): TownStructureStart {
        const start = this.getStructureStart(anchorChunk);
        if (!start || !start.isValid) {
            throw new Error(
                `No valid town structure start at chunk (${anchorChunk.x}, ${anchorChunk.z})`,
            );
        }
        return start;
    }

    private bakeStructureStart(anchorChunk: ChunkPos, meta: TownPieceGenerationMeta): TownStructureStart {
        const layout = generateTownRoadLayout(meta.layoutSeed, meta.centerCell, {
            cellSize: ROAD_CELL_SIZE,
            radius: meta.radius,
            attractorCount: meta.attractorCount,
            influenceRadius: meta.influenceRadius,
            maxLife: meta.maxLife,
            maxRoadCells: meta.maxRoadCells,
            maxIterations: meta.maxIterations,
            attractorMode: meta.attractorMode,
            terrain: this.terrain,
            growthScale: meta.growthScale,
        });
        const placement = generateTownPlacement(layout, meta.placementSeed, {
            terrain: this.terrain,
        });

        const roadBounds = createBoundingBox(
            layout.bounds.minX,
            layout.bounds.minZ,
            layout.bounds.maxX,
            layout.bounds.maxZ,
        );
        const placementBounds = createBoundingBox(
            placement.bounds.minX,
            placement.bounds.minZ,
            placement.bounds.maxX,
            placement.bounds.maxZ,
        );
        const pieces: TownStructurePiece[] = [
            {
                type: "town_placement",
                boundingBox: placementBounds,
                meta,
                placement,
            },
            {
                type: "town_road",
                boundingBox: roadBounds,
                meta,
                layout,
            },
        ];
        this.generatedTowns++;
        return new TownStructureStart(this.structure.id, anchorChunk, pieces);
    }

    /**
     * FULL / PLACE_IN_CHUNK stage: write only cells inside the chunk from
     * every referenced start's intersecting pieces.
     *
     * Linear pipeline: STRUCTURE_STARTS -> STRUCTURE_REFERENCES -> FULL.
     */
    public getChunk(chunkX: number, chunkZ: number): TownChunkData {
        const cx = Math.floor(chunkX);
        const cz = Math.floor(chunkZ);
        const key = chunkKey(cx, cz);
        const cached = this.chunks.get(key);
        if (cached) return cached;

        this.structureStartStage(cx, cz);
        this.structureReferenceStage(cx, cz);
        const data = this.fullStage(cx, cz);
        this.chunks.set(key, data);
        return data;
    }

    /** STRUCTURE_STARTS: only the placement anchor chunk can create a start. */
    private structureStartStage(cx: number, cz: number): void {
        this.getStructureStart({x: cx, z: cz});
    }

    /**
     * STRUCTURE_REFERENCES: collect starts whose bounds intersect this chunk and
     * store the reference list on the target chunk (Minecraft: structureReferences).
     */
    private structureReferenceStage(cx: number, cz: number): TownStructureReference[] {
        const key = chunkKey(cx, cz);
        const cached = this.chunkReferences.get(key);
        if (cached) return cached;

        const spacing = this.placement.spacing;
        const reachChunks = this.referenceReachChunks;
        const regionMinX = floorDiv(cx - reachChunks, spacing);
        const regionMaxX = floorDiv(cx + reachChunks, spacing);
        const regionMinZ = floorDiv(cz - reachChunks, spacing);
        const regionMaxZ = floorDiv(cz + reachChunks, spacing);
        const chunkBB = chunkCellBounds(cx, cz);
        const references: TownStructureReference[] = [];

        for (let regionX = regionMinX; regionX <= regionMaxX; regionX++) {
            for (let regionZ = regionMinZ; regionZ <= regionMaxZ; regionZ++) {
                const anchor = this.getRegionAnchor(regionX, regionZ);
                const start = this.getStructureStart(anchor);
                if (!start || !start.isValid) continue;
                if (!intersectsBoundingBox(start.boundingBox, chunkBB)) continue;
                references.push({
                    structureId: start.structureId,
                    anchorChunk: anchor,
                });
            }
        }

        this.chunkReferences.set(key, references);
        return references;
    }

    /** FULL: place intersecting pieces and build the final chunk data. */
    private fullStage(cx: number, cz: number): TownChunkData {
        const references = this.chunkReferences.get(chunkKey(cx, cz)) ?? [];
        const roads = new Uint8Array(CELLS_PER_CHUNK_MASK);
        const tiles = new Uint8Array(CELLS_PER_CHUNK_MASK);
        const starts: StructureStartRef[] = [];
        const stats: ChunkPlacementStats = {roadCount: 0, tileCount: 0};
        const chunkBB = chunkCellBounds(cx, cz);

        for (const reference of references) {
            const start = this.getStructureStart(reference.anchorChunk);
            if (!start || !start.isValid) continue;

            let placedAnyPiece = false;
            for (const piece of start.pieces) {
                if (!intersectsBoundingBox(piece.boundingBox, chunkBB)) continue;
                placedAnyPiece = true;
                this.placePieceInChunk(piece, chunkBB, roads, tiles, stats);
            }
            if (!placedAnyPiece) continue;
            // Only expose starts that actually wrote at least one piece in this chunk.
            const meta = start.pieces[0].meta;
            starts.push({
                structureId: start.structureId,
                anchorChunkX: reference.anchorChunk.x,
                anchorChunkZ: reference.anchorChunk.z,
                centerX: (meta.centerCell.x + 0.5) * ROAD_CELL_SIZE,
                centerZ: (meta.centerCell.z + 0.5) * ROAD_CELL_SIZE,
                radius: meta.radiusCells * ROAD_CELL_SIZE,
            });
        }
        // Roads override placement (safety, mirrors previous chunk merge rule).
        for (let i = 0; i < roads.length; i++) {
            if (roads[i] === 1 && tiles[i] !== 0) {
                tiles[i] = 0;
                stats.tileCount--;
            }
        }

        this.generatedChunks++;
        return {
            chunkX: cx,
            chunkZ: cz,
            roads,
            roadCount: stats.roadCount,
            tiles,
            tileCount: Math.max(0, stats.tileCount),
            starts,
        };
    }

    /** Simplified StructurePiece.postProcess: write only inside chunkBB. */
    private placePieceInChunk(
        piece: TownStructurePiece,
        chunkBB: BoundingBox,
        roads: Uint8Array,
        tiles: Uint8Array,
        stats: ChunkPlacementStats,
    ): void {
        if (piece.type === "town_road") {
            stats.roadCount += markLayoutIntoMask(
                piece.layout,
                chunkBB.minX,
                chunkBB.minZ,
                CELLS_PER_CHUNK,
                CELLS_PER_CHUNK,
                roads,
            );
            return;
        }

        stats.tileCount += markPlacementIntoMask(
            piece.placement,
            chunkBB.minX,
            chunkBB.minZ,
            CELLS_PER_CHUNK,
            CELLS_PER_CHUNK,
            tiles,
        );
    }

    /** Nearest valid town start for a world position. Searches a 5 x 5 region window. */
    public findNearestTown(worldX: number, worldZ: number): TownStart | null {
        const regionSize = this.placement.spacing * CHUNK_SIZE;
        const regionX = Math.floor(worldX / regionSize);
        const regionZ = Math.floor(worldZ / regionSize);

        let best: TownStart | null = null;
        let bestDistance = Number.POSITIVE_INFINITY;

        for (let dz = -2; dz <= 2; dz++) {
            for (let dx = -2; dx <= 2; dx++) {
                const anchor = this.getRegionAnchor(regionX + dx, regionZ + dz);
                const start = this.getStructureStart(anchor);
                if (!start || !start.isValid) continue;
                const meta = start.pieces[0].meta;
                const centerX = (meta.centerCell.x + 0.5) * ROAD_CELL_SIZE;
                const centerZ = (meta.centerCell.z + 0.5) * ROAD_CELL_SIZE;
                const distance = (centerX - worldX) ** 2 + (centerZ - worldZ) ** 2;
                if (distance >= bestDistance) continue;

                bestDistance = distance;
                best = {
                    anchorChunk: anchor,
                    centerX,
                    centerZ,
                    structureId: start.structureId,
                };
            }
        }

        return best;
    }

    public get cachedChunkCount(): number {
        return this.chunks.size;
    }

    /** Region width in chunks (RandomSpread placement spacing). */
    public get regionSpacingChunks(): number {
        return this.placement.spacing;
    }

    public get cachedTownCount(): number {
        return this.starts.size;
    }

    public get cachedStartCount(): number {
        return this.starts.size;
    }

    public get totalGeneratedChunks(): number {
        return this.generatedChunks;
    }

    public get totalGeneratedTowns(): number {
        return this.generatedTowns;
    }

    public clearChunkCache(): void {
        this.chunks.clear();
    }

    private resolveTownMeta(anchorChunk: ChunkPos): TownPieceGenerationMeta | null {
        const {centerX, centerZ} = this.getStartCenter(anchorChunk);
        const centerCell = {
            x: Math.floor(centerX / ROAD_CELL_SIZE),
            z: Math.floor(centerZ / ROAD_CELL_SIZE),
        };
        const suitability = this.terrain.suitability(
            (centerCell.x + 0.5) * ROAD_CELL_SIZE,
            (centerCell.z + 0.5) * ROAD_CELL_SIZE,
        );
        if (suitability < MIN_TOWN_SUITABILITY) return null;

        const layoutSeed = seed32(
            this.levelSeed,
            anchorChunk.x,
            anchorChunk.z,
            this.structure.salt,
        );

        const rng = new TownRandom(seed32(layoutSeed, 0x3c6ef372));

        const growthScale =
            this.growthScaleRange.min + (this.growthScaleRange.max - this.growthScaleRange.min) * rng.nextFloat();
        const maxLife = Math.round(
            this.maxLifeRange.min + (this.maxLifeRange.max - this.maxLifeRange.min) * rng.nextFloat(),
        );

        const areaScale = growthScale * growthScale;
        const radius = this.structure.radius * growthScale;
        const radiusCells = Math.max(1, Math.floor(radius / ROAD_CELL_SIZE));

        return {
            centerCell,
            layoutSeed,
            radius,
            radiusCells,
            growthScale,
            attractorCount: this.maxAttractorCount,
            influenceRadius: this.structure.influenceRadius,
            maxLife,
            maxRoadCells: Math.max(1, Math.round(this.structure.maxRoadCells * areaScale)),
            maxIterations: Math.max(1, Math.round(this.structure.maxIterations * areaScale)),
            attractorMode: this.attractorMode ?? this.structure.attractorMode ?? "auto",
            placementSeed: seed32(layoutSeed, 0x91e10da5),
        };
    }

}

const MIN_TOWN_SUITABILITY = 0.6;

function chunkKey(chunkX: number, chunkZ: number): string {
    return `${chunkX},${chunkZ}`;
}

function validatePlacement(placement: RandomSpreadPlacement): void {
    if (!Number.isFinite(placement.spacing) || placement.spacing <= 0) {
        throw new Error("Spacing must be positive");
    }
    if (!Number.isFinite(placement.separation) || placement.separation < 0) {
        throw new Error("Separation must be non-negative");
    }
    if (placement.spacing <= placement.separation) {
        throw new Error("Spacing has to be larger than separation");
    }
}
