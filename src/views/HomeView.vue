<script setup lang="ts">
import { ref } from 'vue'
import AppLink from '../components/AppLink.vue'
import SvgIcon from '../components/SvgIcon.vue'
import BookmarkHintDialog from '../components/BookmarkHintDialog.vue'
import { links } from '../config/links'

interface Entry {
  key: string
  href?: string
  to?: string
  external?: boolean
  title: string
  sub: string
  icon: string
}

const entries: Entry[] = [
  {
    key: 'docs',
    href: links.docs,
    external: true,
    title: '插件文档',
    sub: 'VeloChatX · 说明 / 配置 / 指令',
    icon: 'M4 5.5h11l5 5v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-12a1 1 0 0 1 1-1zM15 5.5v5h5M8 13h8M8 16h5',
  },
  {
    key: 'tools',
    href: links.tools,
    external: true,
    title: '离线工具箱',
    sub: '浏览器本地离线运行',
    icon: 'M4 7.5h16M5 7.5l.9 11a2 2 0 0 0 2 1.9h8.2a2 2 0 0 0 2-1.9l.9-11M9.5 7.5V5.5a2 2 0 0 1 2-2h1a2 2 0 0 1 2 2v2',
  },
  {
    key: 'lab',
    to: '/play',
    title: '实验室',
    sub: '算法与 Demo 可视化',
    icon: 'M6 4h12M8 4v5.2L4.6 17A2 2 0 0 0 6.4 20h11.2a2 2 0 0 0 1.8-3L16 9.2V4M6 15h12',
  },
]

const bookmarkOpen = ref(false)
</script>

<template>
  <section class="mx-auto flex w-full max-w-[1120px] flex-col px-[18px] py-14 text-center sm:px-6">
    <div class="my-auto">
      <h1 class="relative my-8 inline-block text-[clamp(34px,6vw,58px)] font-bold leading-[1.2] tracking-[-0.04em]">
        <span class="hero-glow pointer-events-none absolute left-1/2 top-1/2 h-[140%] w-[82%] -translate-x-1/2 -translate-y-1/2" aria-hidden="true" />
        <span class="hero-gradient">Minecraft 腐竹的<br>一站式开服工具</span>
      </h1>

      <p class="mx-auto max-w-[640px] text-[15px] leading-[1.8] text-dim sm:text-base">
        查阅 VeloChatX 插件文档，在浏览器本地完成常用操作，或进入实验室查看算法与 Demo。
      </p>

      <div class="mx-auto mt-10 grid w-full max-w-[880px] grid-cols-1 gap-3 text-left sm:grid-cols-3">
        <AppLink
          v-for="entry in entries"
          :key="entry.key"
          :to="entry.to"
          :href="entry.href"
          :external="entry.external"
          class="flex items-center gap-3 rounded-[14px] border border-line bg-card p-3.5 text-inherit no-underline transition hover:-translate-y-0.5 hover:border-line-strong"
        >
          <span class="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border border-accent/25 bg-accent/10 text-accent" aria-hidden="true">
            <svg class="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
              <path :d="entry.icon" />
            </svg>
          </span>
          <span class="block min-w-0">
            <span class="block text-[13.5px] font-medium text-ink">{{ entry.title }}</span>
            <span class="block truncate text-xs text-faint">{{ entry.sub }}</span>
          </span>
        </AppLink>
      </div>

      <div class="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[12.5px] text-faint">
        <a
          :href="links.profile"
          target="_blank"
          rel="noopener noreferrer"
          title="访问 Danburen 的 GitHub 主页"
          class="inline-flex items-center gap-1.5 no-underline transition hover:text-ink"
        >
          <SvgIcon name="user" :size="15" />
          查看我的主页
        </a>
        <button
          type="button"
          title="把本站加入浏览器收藏夹"
          class="inline-flex cursor-pointer items-center gap-1.5 no-underline transition hover:text-ink"
          @click="bookmarkOpen = true"
        >
          <SvgIcon name="star" :size="15" />
          收藏 nitrowater
        </button>
        <a
          :href="links.github"
          target="_blank"
          rel="noopener noreferrer"
          title="在 GitHub 查看 nitrowater 项目"
          class="inline-flex items-center gap-1.5 no-underline transition hover:text-ink"
        >
          <SvgIcon name="github" :size="15" />
          查看 nitrowater 项目
        </a>
      </div>
    </div>

    <BookmarkHintDialog :open="bookmarkOpen" @close="bookmarkOpen = false" />
  </section>
</template>
