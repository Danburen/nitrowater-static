<script setup lang="ts">
import { RouterLink, useRoute } from 'vue-router'
import SvgIcon from './SvgIcon.vue'
import GithubCorner from './GithubCorner.vue'
import { links } from '../config/links'
import { theme, toggleTheme } from '../composables/theme'

// `base: './'` — keep the nitrowater favicon working on a Pages project subpath too.
const logoUrl = `${import.meta.env.BASE_URL}favicon.svg`
const route = useRoute()

const nav = [
  { to: '/', label: '首页' },
  { to: '/play', label: '实验室' },
  { href: links.docs, label: '插件文档', external: true },
  { href: links.tools, label: '离线工具箱', external: true },
] as const

const navItemClass = 'shrink-0 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs text-dim no-underline transition hover:bg-soft hover:text-ink sm:px-3 sm:text-[13px]'

function isActive(to: string): boolean {
  if (to === '/') return route.path === '/'
  return route.path === to || route.path.startsWith(`${to}/`)
}
</script>

<template>
  <header class="sticky top-0 z-20 h-[var(--app-header-h)] border-b border-line bg-bg/88 backdrop-blur-md">
    <div class="mx-auto flex h-full w-full max-w-[1120px] items-center gap-2.5 pl-[18px] pr-[92px] sm:gap-6 sm:pl-6 sm:pr-6">
      <RouterLink to="/" class="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-ink no-underline" aria-label="NitroWater 静态门户首页">
        <img :src="logoUrl" alt="" class="size-[26px] shrink-0">
        <span class="text-[15px] font-semibold tracking-[-0.2px]">NitroWater</span>
        <span class="hidden rounded border border-line px-1.5 py-0.5 text-[10px] tracking-[0.08em] text-faint sm:inline">STATIC</span>
      </RouterLink>

      <nav class="ml-auto flex min-w-0 items-center gap-1 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="主导航">
        <template v-for="item in nav" :key="item.label">
          <RouterLink
            v-if="'to' in item"
            :to="item.to"
            :class="[navItemClass, isActive(item.to) ? 'bg-soft text-ink' : '']"
          >
            {{ item.label }}
          </RouterLink>
          <a
            v-else
            :href="item.href"
            target="_blank"
            rel="noopener noreferrer"
            :class="navItemClass"
          >
            {{ item.label }}
          </a>
        </template>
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

    <GithubCorner />
  </header>
</template>
