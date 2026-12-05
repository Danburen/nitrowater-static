<script setup lang="ts">
import SvgIcon from '../../components/SvgIcon.vue'
import { links } from '../../config/links'
import { theme, toggleTheme } from '../../composables/theme'

interface Demo {
  slug: string
  title: string
  description: string
  href: string
  external?: boolean
  thumbnail: string
}

const demos: readonly Demo[] = [
  {
    slug: 'voronoi',
    title: 'Voronoi / Delaunay',
    description: '最近邻剖分与对偶三角网格。',
    href: 'terrain-generator/voronoi/',
    thumbnail: 'voronoi.jpg',
  },
  {
    slug: 'noise',
    title: '柏林噪声地形',
    description: '多八度噪声与生物群系。',
    href: 'terrain-generator/noise/',
    thumbnail: 'noise.jpg',
  },
  {
    slug: 'nitro-battle',
    title: 'Nitro Battle',
    description: '独立部署的对战 Demo。',
    href: links.nitroBattle,
    external: true,
    thumbnail: 'nitro-battle.jpg',
  },
]

const nav = [
  { href: '../', label: '首页', external: false },
  { href: './', label: '实验室', external: false },
  { href: links.docs, label: '插件文档', external: true },
  { href: links.tools, label: '离线工具箱', external: true },
] as const

const logoUrl = '../favicon.svg'
</script>

<template>
  <div class="flex min-h-[100svh] flex-col">
    <header class="sticky top-0 z-20 h-[var(--app-header-h)] border-b border-line bg-bg/88 backdrop-blur-md">
      <div class="mx-auto flex h-full w-full max-w-[1120px] items-center gap-2.5 px-[18px] sm:gap-6 sm:px-6">
        <a href="../" class="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-ink no-underline" aria-label="返回 NitroWater 静态门户首页">
          <img :src="logoUrl" alt="" class="size-[26px] shrink-0">
          <span class="text-[15px] font-semibold tracking-[-0.2px]">NitroWater</span>
          <span class="hidden rounded border border-line px-1.5 py-0.5 text-[10px] tracking-[0.08em] text-faint sm:inline">LAB</span>
        </a>

        <nav class="ml-auto flex min-w-0 items-center gap-1 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="主导航">
          <a
            v-for="item in nav"
            :key="item.label"
            :href="item.href"
            class="shrink-0 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs text-dim no-underline transition hover:bg-soft hover:text-ink sm:px-3 sm:text-[13px]"
            :target="item.external ? '_blank' : undefined"
            :rel="item.external ? 'noopener noreferrer' : undefined"
          >
            {{ item.label }}
          </a>
        </nav>

        <div class="flex shrink-0 items-center gap-2 border-l border-line pl-3">
          <button
            type="button"
            class="inline-flex size-9 shrink-0 items-center justify-center rounded-[9px] border border-line bg-soft text-ink transition hover:border-line-strong hover:text-accent"
            :title="theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'"
            :aria-label="theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'"
            :aria-pressed="theme === 'dark'"
            @click="toggleTheme"
          >
            <SvgIcon v-if="theme === 'dark'" name="sun" :size="18" />
            <SvgIcon v-else name="moon" :size="18" />
          </button>
        </div>
      </div>
    </header>

    <main class="flex-1">
      <section class="mx-auto w-full max-w-[1120px] px-[18px] py-12 sm:px-6">
        <h1 class="text-[clamp(28px,5vw,44px)] font-bold leading-[1.15] tracking-[-0.03em]">
          实验室
        </h1>
        <p class="mt-3 max-w-[620px] text-[15px] leading-[1.8] text-dim">
          这里收录一些有趣的算法与 Demo，纯前端实现，点开即可运行。
        </p>

        <div class="mt-9 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <a
            v-for="demo in demos"
            :key="demo.slug"
            :href="demo.href"
            :target="demo.external ? '_blank' : undefined"
            :rel="demo.external ? 'noopener noreferrer' : undefined"
            class="group flex flex-col overflow-hidden rounded-[16px] border border-line bg-card text-inherit no-underline transition hover:-translate-y-0.5 hover:border-line-strong"
          >
            <div class="aspect-[16/9] overflow-hidden border-b border-line bg-soft">
              <img
                :src="demo.thumbnail"
                :alt="`${demo.title} 预览`"
                loading="lazy"
                decoding="async"
                class="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
              >
            </div>
            <div class="p-4">
              <h2 class="text-[14.5px] font-semibold text-ink">{{ demo.title }}</h2>
              <p class="mt-1 text-[12.5px] leading-[1.6] text-faint">{{ demo.description }}</p>
            </div>
          </a>
        </div>
      </section>
    </main>

    <footer class="border-t border-line">
      <div class="mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-x-5 gap-y-2 px-[18px] py-6 text-[12.5px] text-faint sm:px-6">
        <span>© 2026 NitroWater All Rights Reserved.</span>
        <a href="../" class="text-dim no-underline transition hover:text-accent">返回门户</a>
      </div>
    </footer>
  </div>
</template>
