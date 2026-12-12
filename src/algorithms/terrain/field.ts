import { pMod, clamp01 } from "../../utils/math.ts";
import { periodicNoise2D } from "../noise/perlin.ts";
import type { Domain, Vec2 } from "../voronoi/types.ts";

// Terrain tuning defaults. The lab page exposes these four values.
export const BASE_PERIOD = 4;
export const ELEVATION_EXPONENT = 2;
export const MOISTURE_CONTRAST = 1.8;
/** Fixed octave frequency ratio. */
export const FREQ_MULTIPLIER = 2;

export interface TerrainParams {
    readonly basePeriod: number;
    readonly elevationExponent: number;
    readonly moistureContrast: number;
    readonly freqMultiplier: number;
}

export const DEFAULT_TERRAIN_PARAMS: TerrainParams = {
    basePeriod: BASE_PERIOD,
    elevationExponent: ELEVATION_EXPONENT,
    moistureContrast: MOISTURE_CONTRAST,
    freqMultiplier: FREQ_MULTIPLIER,
};

const DEFAULT_ELEVATION_AMPLITUDE = [
    1.0, 0.45, 0.2, 0.15, 0.07
];

const DEFAULT_MOISTURE_AMPLITUDE = [1.0, 0.4, 0.2, 0.1];

/** Optional per-layer amplitudes. Length = number of octaves; freq follows `freqMultiplier`. */
export interface TerrainFieldOptions extends Partial<TerrainParams> {
    elevationAmplitude?: readonly number[];
    moistureAmplitude?: readonly number[];
}

/** Continuous values for one cell. Both are normalized to [0, 1]. */
export interface TerrainSample {
    readonly elevation: number;
    readonly moisture: number;
}

/**
 * Periodic 2D Perlin field with the same octave structure as the reference.
 *
 * `pow(e, elevationExponent)` sharpens the coast; `elevationGain` maps the
 * narrow result back into a usable [0, 1] range.
 */
export class TerrainField {
    private readonly domain: Domain;
    private readonly elevationSeed: number;
    private readonly moistureSeed: number;
    private readonly aspect: number;

    private readonly elevationAmplitude: readonly number[];
    private readonly moistureAmplitude: readonly number[];
    private readonly params: TerrainParams;

    constructor(domain: Domain, seed: number, opts: TerrainFieldOptions = {}) {
        this.domain = domain;
        this.elevationSeed = seed | 0;
        this.moistureSeed = (seed + 1) | 0;
        this.aspect = domain.width > 0 ? domain.height / domain.width : 1;

        this.elevationAmplitude = opts.elevationAmplitude ?? DEFAULT_ELEVATION_AMPLITUDE;
        this.moistureAmplitude = opts.moistureAmplitude ?? DEFAULT_MOISTURE_AMPLITUDE;

        this.params = {
            basePeriod: opts.basePeriod ?? BASE_PERIOD,
            elevationExponent: opts.elevationExponent ?? ELEVATION_EXPONENT,
            moistureContrast: opts.moistureContrast ?? MOISTURE_CONTRAST,
            freqMultiplier: opts.freqMultiplier ?? FREQ_MULTIPLIER,
        };
    }

    sample(point: Vec2): TerrainSample {
        const nx = this.normalize(point.x, this.domain.width, this.domain.periodicX) - 0.5;
        const ny = this.normalize(point.y, this.domain.height, this.domain.periodicY) - 0.5;

        let elevation = 0;
        let elevationWeight = 0;
        let freq = 1;
        for (let i = 0; i < this.elevationAmplitude.length; i++) {
            const weight = this.elevationAmplitude[i];
            elevation += weight * this.noiseE(nx, ny, freq);
            elevationWeight += weight;
            freq *= this.params.freqMultiplier;
        }
        elevation = elevationWeight > 0 ? elevation / elevationWeight : 0.5;
        elevation = clamp01(
            Math.pow(elevation, this.params.elevationExponent),
        );

        let moisture = 0;
        let moistureWeight = 0;
        freq = 1;
        for (let i = 0; i < this.moistureAmplitude.length; i++) {
            const weight = this.moistureAmplitude[i];
            moisture += weight * this.noiseM(nx, ny, freq);
            moistureWeight += weight;
            freq *= this.params.freqMultiplier;
        }
        moisture = moistureWeight > 0 ? moisture / moistureWeight : 0.5;
        moisture = clamp01(
            (moisture - 0.5) * this.params.moistureContrast + 0.5,
        );

        return { elevation, moisture };
    }

    private noiseE(nx: number, ny: number, frequency: number): number {
        return this.noise(nx, ny, frequency, this.elevationSeed) * 0.5 + 0.5;
    }

    private noiseM(nx: number, ny: number, frequency: number): number {
        return this.noise(nx, ny, frequency, this.moistureSeed) * 0.5 + 0.5;
    }

    private noise(nx: number, ny: number, frequency: number, seed: number): number {
        const periodX = Math.max(
            2,
            Math.round(this.params.basePeriod * frequency),
        );
        const periodY = Math.max(2, Math.round(periodX * this.aspect));

        return periodicNoise2D(
            nx * periodX,
            ny * periodY,
            periodX,
            periodY,
            seed,
        );
    }

    private normalize(value: number, size: number, periodic: boolean): number {
        if (size <= 0) return 0;

        const wrapped = periodic ? pMod(value, size) : value;
        return wrapped / size;
    }
}
