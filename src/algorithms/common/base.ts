export interface GridCeil {
    x: number;
    y: number;
}

export const Direction = {
    UP: 0,
    DOWN: 1,
    LEFT: 2,
    RIGHT: 3,
} as const;

export type F_Dir = typeof Direction[keyof typeof Direction];

export function typedKeys<T extends object>(obj: T): (keyof T)[] {
    return Object.keys(obj) as (keyof T)[];
}