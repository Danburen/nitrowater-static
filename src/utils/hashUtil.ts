import {mixSeed32} from "./seedHelper.ts";

/** Deterministic hash of integer coordinates to [0, 1). */
export function hashUnit(x: number, z: number, salt: number | bigint): number {
    return mixSeed32(Math.trunc(x), Math.trunc(z), salt) / 4294967296;
}