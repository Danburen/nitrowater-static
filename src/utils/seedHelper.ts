/**
 * Deterministic, low-collision, uniformly distributed seed mixer
 * that supports any number of inputs (not just 4).
 *
 * Uses the classic MurmurHash3 / SplitMix64 style finalizer
 * for full-bit avalanche.
 */

const M64: bigint = (1n << 64n) - 1n;

/** Initial state (golden ratio 64-bit constant). */
const C0: bigint = 0x9e3779b97f4a7c15n;

/** Per-input accumulator multiplier (odd, so invertible mod 2^64). */
const P: bigint = 0xc2b2ae3d27d4eb4fn;

/**
 * Position-dependent multiplier for the i-th input.
 * Ensures `mix(a, b)` !== `mix(b, a)`.
 */
function posMultiplier(i: number): bigint {
    // golden ratio * (i + 1), forced odd
    return ((C0 * BigInt(i + 1)) & M64) | 1n;
}

/**
 * Fast per-value avalanche (SplitMix64-style finalizer).
 * Mixes all 64 bits of a single input.
 */
function finalize64(z: bigint): bigint {
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & M64;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & M64;
    return (z ^ (z >> 31n)) & M64;
}

/**
 * Mixes any number of inputs into a single 64-bit hash.
 *
 * @param inputs Arbitrary number of values (numbers or bigints).
 * @returns A 64-bit unsigned hash as a bigint.
 *
 * @example
 *   mixSeed(seed, gridX, gridZ);                // 3 inputs
 *   mixSeed(seed, gridX, gridZ, salt);          // 4 inputs
 *   mixSeed(seed, x, y, z, biomeId, salt);      // any count
 */
export function mixSeed(...inputs: Array<number | bigint>): bigint {
    let h: bigint = C0;
    for (let i = 0; i < inputs.length; i++) {
        // Normalize to unsigned 64-bit
        let x = BigInt.asUintN(64, BigInt(inputs[i]));
        // Scale by position-specific constant, then avalanche the input
        x = (x * posMultiplier(i)) & M64;
        x = finalize64(x);
        // Absorb into accumulator and scramble
        h = (h ^ x) & M64;
        h = (h * P) & M64;
    }
    // Final MurmurHash3 avalanche
    h = ((h ^ (h >> 33n)) * 0xff51afd7ed558ccdn) & M64;
    h = ((h ^ (h >> 33n)) * 0xc4ceb9fe1a85ec53n) & M64;
    h = (h ^ (h >> 33n)) & M64;
    return h;
}

/**
 * Convenience: returns the hash as an unsigned 32-bit number
 * (common for chunk / grid indexing).
 */
export function mixSeed32(...inputs: Array<number | bigint>): number {
    return Number(mixSeed(...inputs) >> 32n);
}

export function normalizeSeed(seed: number): number {
    if (!Number.isFinite(seed)) return 0;
    return Math.trunc(seed) >>> 0;
}

/** Normalize a level seed as a signed 64-bit Java long. */
export function normalizeLevelSeed(seed: number | bigint): bigint {
    if (typeof seed === "bigint") return BigInt.asIntN(64, seed);
    if (!Number.isFinite(seed)) return 0n;
    return BigInt.asIntN(64, BigInt(Math.trunc(seed)));
}