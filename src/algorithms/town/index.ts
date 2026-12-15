export {
    CHUNK_SIZE,
    ROAD_CELL_SIZE,
    CELLS_PER_CHUNK,
    CELLS_PER_CHUNK_MASK,
    cellKey,
    worldCellKey,
    parseCellKey,
    chunkCellBounds,
    isRoadCell,
    worldToCell,
} from "./chunk.ts";
export type { CellPos, ChunkPos, StructureStartRef, TownChunkData } from "./chunk.ts";
export { TownGenerator } from "./generator.ts";
export type { TownGeneratorOptions, TownStart } from "./generator.ts";
export {
    TownStructureStart,
    createBoundingBox,
    inflateBoundingBox,
    unionBoundingBoxes,
} from "./pipeline.ts";
export type {
    TownPieceGenerationMeta,
    TownStructurePiece,
    TownStructureReference,
} from "./pipeline.ts";
export { generateTownRoadLayout, markLayoutIntoMask } from "./roadNetwork.ts";
export type { RoadLayoutOptions, RoadSegment, TownRoadLayout } from "./roadNetwork.ts";
export { generateTownPlacement } from "./townPieceGenerator.ts";
export { markPlacementIntoMask, TileId, TILE_PROFILES } from "./placement.ts";
export type {
    HousePlacement,
    HouseShapeId,
    PlacementOptions,
    TileProfile,
    TownPlacement,
} from "./placement.ts";
export { TownTerrain, TOWN_TERRAIN_COLORS } from "./terrain.ts";
export type { TerrainCell, TerrainOptions } from "./terrain.ts";
export { RiverNetwork } from "./river.ts";
export type { RiverOptions, RiverSample } from "./river.ts";
export { scatterAttractors, resolveAttractorMode, sampleUniform, sampleCenterDecay, sampleClusters, sampleCorridor, samplePoisson, ATTRACTOR_MODES } from "./attractors.ts";
export type { Attractor, AttractorMode, AttractorModeOption, AttractorSampler, SamplerContext } from "./attractors.ts";
export {
    DEFAULT_MAX_ATTRACTOR_COUNT,
    DEFAULT_TOWN_MAX_LIFE_RANGE,
    DEFAULT_TOWN_SCALE_RANGES,
    normalizeMaxAttractorCount,
    normalizeScaleRange,
    TOWN_ATTRACTOR_LIMITS,
    TOWN_MAX_LIFE_LIMITS,
    TOWN_PLACEMENT,
    TOWN_SCALE_LIMITS,
    TOWN_STRUCTURE,
    TOWN_STRUCTURE_SET,
} from "./structure.ts";
export type {
    RandomSpreadPlacement,
    SpreadType,
    StructureSelectionEntry,
    StructureSet,
    TownScaleRange,
    TownStructureDefinition,
} from "./structure.ts";
export {intersectsBoundingBox} from "../common/physics.ts";
export type {BoundingBox} from "../common/physics.ts";
