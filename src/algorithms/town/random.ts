import { mixSeed } from "../../utils/seedHelper.ts";
import type { SpreadType } from "./structure.ts";

/**
 * Small, deterministic 32-bit PRNG.
 *
 * Placement and layout both need a stream of values derived from a seed. The
 * seed is first passed through `mixSeed`/`mixSeed32`, then this generator only
 * does local, cheap arithmetic. No Math.random is involved anywhere.
 */
export class TownRandom {
    private state: number;

    constructor(seed: number | bigint) {
        this.state = toUint32(seed);
    }

    /** Float in [0, 1). */
    nextFloat(): number {
        // mulberry32
        this.state = (this.state + 0x6d2b79f5) >>> 0;
        let t = this.state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    /** Integer in [0, bound). */
    nextInt(bound: number): number {
        if (bound <= 0) return 0;
        return Math.floor(this.nextFloat() * bound);
    }

    nextSpread(bound: number, spreadType: SpreadType): number {
        if(spreadType === "triangular") {
            return Math.floor((this.nextInt(bound) + this.nextInt(bound)) / 2);
        } else {
            return this.nextInt(bound);
        }
    }
}

export function toUint32(value: number | bigint): number {
    if (typeof value === "number") {
        return Number.isFinite(value) ? Math.trunc(value) >>> 0 : 0;
    }
    return Number(BigInt.asUintN(32, value));
}

/** Mix an arbitrary set of values into a 32-bit seed. */
export function seed32(...inputs: Array<number | bigint>): number {
    return Number(
        mixSeed(...inputs.map((value) => (typeof value === "number" ? Math.trunc(value) : value))) >> 32n,
    );
}