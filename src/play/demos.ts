import type { Component } from 'vue'
import { links } from '../config/links'

/** One internal demo. Algorithms live in `src/algorithms/<package>`. */
export interface DemoEntry {
  slug: string
  title: string
  description: string
  /** Absolute route path. */
  route: string
  /** Short label used by the lab sub-nav. */
  navLabel: string
  /** File name under `public/play/`. */
  thumbnail: string
  load: () => Promise<{ default: Component }>
}

/** A lab group shares one layout and one sub-nav. */
export interface DemoGroup {
  key: string
  label: string
  /** Absolute base path; every demo route starts with it. */
  base: string
  demos: readonly DemoEntry[]
}

/** Demos hosted on another origin; shown on the hub only. */
export interface ExternalDemo {
  slug: string
  title: string
  description: string
  thumbnail: string
  href: string
}

export const demoGroups: readonly DemoGroup[] = [
  {
    key: 'terrain',
    label: '地形实验室',
    base: '/play/terrain-generator',
    demos: [
      {
        slug: 'voronoi',
        title: 'Voronoi / Delaunay',
        description: 'Voronoi / Delaunay 几何，可选生物群系地形层。',
        route: '/play/terrain-generator/voronoi',
        navLabel: 'Voronoi 地形图',
        thumbnail: 'voronoi.jpg',
        load: () => import('./terrain-generator/voronoi/VoronoiDemo.vue'),
      },
      {
        slug: 'noise',
        title: '柏林噪声地形',
        description: '逐像素 Perlin 噪声与生物群系。',
        route: '/play/terrain-generator/noise',
        navLabel: '噪声地图',
        thumbnail: 'noise.jpg',
        load: () => import('./terrain-generator/noise/NoiseDemo.vue'),
      },
    ],
  },
  {
    key: 'town',
    label: '小镇实验室',
    base: '/play/town',
    demos: [
      {
        slug: 'town',
        title: 'Minecraft 式小镇生成',
        description: 'Minecraft chunkgen + noise-terrain + 空间殖民：按区块流式生成完整小镇与建筑布局。',
        route: '/play/town',
        navLabel: '小镇生成',
        thumbnail: 'town-generator.jpg',
        load: () => import('./town/TownDemo.vue'),
      },
    ],
  },
  {
    key: 'visual',
    label: '视觉实验室',
    base: '/play/visual',
    demos: [
      {
        slug: 'lava-lamp',
        title: '熔岩灯',
        description: 'SVG 阈值蒙版实现的 metaball 熔岩灯。',
        route: '/play/visual/lava-lamp',
        navLabel: '熔岩灯',
        thumbnail: 'lava-lamp.svg',
        load: () => import('./visual/lava-lamp/LavaLampDemo.vue'),
      },
    ],
  },
  {
    key: 'maze',
    label: '迷宫实验室',
    base: '/play/maze',
    demos: [
      {
        slug: 'prim',
        title: 'Prim 随机迷宫',
        description: '随机化 Prim 从随机起点逐步开凿通路，生成连通无环的迷宫。',
        route: '/play/maze/prim',
        navLabel: 'Prim 迷宫',
        thumbnail: 'prim-maze.svg',
        load: () => import('./maze/prim/PrimMazeDemo.vue'),
      },
    ],
  },
]

export const externalDemos: readonly ExternalDemo[] = [
  {
    slug: 'nitro-battle',
    title: 'Nitro Battle',
    description: '独立部署的对战 Demo。',
    thumbnail: 'nitro-battle.jpg',
    href: links.nitroBattle,
  },
]
