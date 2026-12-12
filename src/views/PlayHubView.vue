<script setup lang="ts">
import AppLink from '../components/AppLink.vue'
import { demoGroups, externalDemos } from '../play/demos'

interface HubDemo {
  slug: string
  title: string
  description: string
  thumbnail: string
  to?: string
  href?: string
  external?: boolean
}

const demos: readonly HubDemo[] = [
  ...demoGroups.flatMap((group) =>
    group.demos.map((demo) => ({
      slug: demo.slug,
      title: demo.title,
      description: demo.description,
      thumbnail: demo.thumbnail,
      to: demo.route,
    })),
  ),
  ...externalDemos.map((demo) => ({ ...demo, external: true })),
]

function assetUrl(name: string): string {
  return `${import.meta.env.BASE_URL}play/${name}`
}
</script>

<template>
  <section class="mx-auto w-full max-w-[1120px] px-[18px] py-12 sm:px-6">
    <h1 class="text-[clamp(28px,5vw,44px)] font-bold leading-[1.15] tracking-[-0.03em]">
      实验室
    </h1>
    <p class="mt-3 max-w-[620px] text-[15px] leading-[1.8] text-dim">
      这里收录一些有趣的算法与 Demo，纯前端实现，点开即可运行。
    </p>

    <div class="mt-9 grid grid-cols-1 gap-4 sm:grid-cols-3">
      <AppLink
        v-for="demo in demos"
        :key="demo.slug"
        :to="demo.to"
        :href="demo.href"
        :external="demo.external"
        class="group flex flex-col overflow-hidden rounded-[16px] border border-line bg-card text-inherit no-underline transition hover:-translate-y-0.5 hover:border-line-strong"
      >
        <div class="aspect-[16/9] overflow-hidden border-b border-line bg-soft">
          <img
            :src="assetUrl(demo.thumbnail)"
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
      </AppLink>
    </div>
  </section>
</template>
