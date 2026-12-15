import type {AttractorModeOption} from "./attractors.ts";
import type {CellPos, ChunkPos} from "./chunk.ts";
import type {BoundingBox} from "../common/physics.ts";
import type {TownRoadLayout} from "./roadNetwork.ts";
import type {TownPlacement} from "./placement.ts";

export function createBoundingBox(minX: number, minZ: number, maxX: number, maxZ: number): BoundingBox {
    return {
        minX: Math.min(minX, maxX),
        minZ: Math.min(minZ, maxZ),
        maxX: Math.max(minX, maxX),
        maxZ: Math.max(minZ, maxZ),
    };
}

export function inflateBoundingBox(box: BoundingBox, amount: number): BoundingBox {
    return {
        minX: box.minX - amount,
        minZ: box.minZ - amount,
        maxX: box.maxX + amount,
        maxZ: box.maxZ + amount,
    };
}

export function unionBoundingBoxes(boxes: readonly BoundingBox[]): BoundingBox {
    if (boxes.length === 0) {
        return {minX: 0, minZ: 0, maxX: -1, maxZ: -1};
    }
    let minX = boxes[0].minX;
    let minZ = boxes[0].minZ;
    let maxX = boxes[0].maxX;
    let maxZ = boxes[0].maxZ;
    for (let i = 1; i < boxes.length; i++) {
        const box = boxes[i];
        if (box.minX < minX) minX = box.minX;
        if (box.minZ < minZ) minZ = box.minZ;
        if (box.maxX > maxX) maxX = box.maxX;
        if (box.maxZ > maxZ) maxZ = box.maxZ;
    }
    return {minX, minZ, maxX, maxZ};
}

/** Shared generation recipe stored in piece metadata. */
export interface TownPieceGenerationMeta {
    centerCell: CellPos;
    layoutSeed: number;
    placementSeed: number;
    radius: number;
    radiusCells: number;
    growthScale: number;
    attractorCount: number;
    influenceRadius: number;
    maxLife: number;
    maxRoadCells: number;
    maxIterations: number;
    attractorMode: AttractorModeOption;
}

export interface TownRoadPiece {
    type: "town_road";
    boundingBox: BoundingBox;
    meta: TownPieceGenerationMeta;
    layout: TownRoadLayout;
}

export interface TownPlacementPiece {
    type: "town_placement";
    boundingBox: BoundingBox;
    meta: TownPieceGenerationMeta;
    placement: TownPlacement;
}

export type TownStructurePiece = TownRoadPiece | TownPlacementPiece;

export interface TownStructureReference {
    structureId: string;
    anchorChunk: ChunkPos;
}

/**
 * Baked structure start: metadata + baked pieces + precise bounding boxes.
 *
 * Minecraft-like: start is baked at STRUCTURE_STARTS (pieces/shape known), target
 * chunks store references, and placement writes intersecting pieces into chunks.
 */
export class TownStructureStart {
    public readonly structureId: string;
    public readonly anchorChunk: ChunkPos;
    public readonly pieces: TownStructurePiece[];
    public readonly boundingBox: BoundingBox;

    constructor(
        structureId: string,
        anchorChunk: ChunkPos,
        pieces: TownStructurePiece[],
    ) {
        this.structureId = structureId;
        this.anchorChunk = anchorChunk;
        this.pieces = pieces;
        this.boundingBox = unionBoundingBoxes(pieces.map((piece) => piece.boundingBox));
    }

    public get isValid(): boolean {
        return this.pieces.length > 0;
    }
}
