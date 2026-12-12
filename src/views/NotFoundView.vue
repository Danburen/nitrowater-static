<script setup lang="ts">
import { RouterLink, useRoute } from 'vue-router'
import DelaunayBackdrop from '../components/DelaunayBackdrop.vue'
import LavaLamp from '../components/LavaLamp.vue'

type Backdrop = 'default' | 'lava' | 'delaunay'

const BACKDROPS: readonly Backdrop[] = ['default', 'lava', 'delaunay']

const route = useRoute()

/** One effect per page load; `?bg=` keeps screenshots and debugging stable. */
function pickBackdrop(): Backdrop {
  const requested = route.query.bg
  if (requested === 'default' || requested === 'lava' || requested === 'delaunay') {
    return requested
  }

  return BACKDROPS[Math.floor(Math.random() * BACKDROPS.length)] ?? 'default'
}

const backdrop = pickBackdrop()
</script>

<template>
  <section class="relative isolate overflow-hidden">
    <LavaLamp
      v-if="backdrop === 'lava'"
      class="lava-bg pointer-events-none absolute inset-0 h-full w-full"
      :blobs="18"
      :seed="404"
      :viscosity="0.6"
    />
    <DelaunayBackdrop
      v-else-if="backdrop === 'delaunay'"
      class="delaunay-bg absolute inset-0 h-full w-full"
    />

    <div
      class="relative mx-auto flex w-full max-w-[1120px] flex-col items-center px-[18px] py-24 text-center sm:px-6"
      :class="backdrop === 'delaunay' ? 'pointer-events-none' : ''"
    >
      <div class="relative my-2 inline-block">
        <span
          v-if="backdrop === 'default'"
          class="hero-glow pointer-events-none absolute left-1/2 top-1/2 h-[200%] w-[140%] -translate-x-1/2 -translate-y-1/2"
          aria-hidden="true"
        />
        <p
          class="relative text-[clamp(72px,16vw,132px)] font-bold leading-none tracking-[-0.06em]"
          :class="backdrop === 'default' ? 'hero-gradient' : 'text-ink'"
        >
          404
        </p>
      </div>

      <h1 class="mt-4 text-[clamp(24px,4vw,34px)] font-bold leading-[1.2] tracking-[-0.03em]">
        欢迎您，探险者，您似乎踏入了一个不被人所知的新世界...
      </h1>
      <p class="mt-3 max-w-[520px] text-[15px] leading-[1.8] text-dim">
        这个地址可能已经移动、改名，或者从未存在。
      </p>

      <div class="pointer-events-auto mt-8 flex flex-wrap items-center justify-center gap-3">
        <RouterLink
          to="/"
          class="rounded-lg border border-line bg-card px-4 py-2 text-sm text-ink no-underline transition hover:border-line-strong hover:text-accent"
        >
          返回首页
        </RouterLink>
        <RouterLink
          to="/play"
          class="rounded-lg border border-line bg-card px-4 py-2 text-sm text-ink no-underline transition hover:border-line-strong hover:text-accent"
        >
          去实验室
        </RouterLink>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* Fade the lamp into the page so the 404 copy keeps its contrast. */
.lava-bg {
  opacity: 0.78;
  -webkit-mask-image: radial-gradient(ellipse 62% 58% at 50% 26%, #000 0%, transparent 78%);
  mask-image: radial-gradient(ellipse 62% 58% at 50% 26%, #000 0%, transparent 78%);
}

/* The accent tokens are darker on the light theme, so the same opacity reads heavier. */
:root[data-theme='light'] .lava-bg {
  opacity: 0.5;
}

/* Fade the triangulation toward the edges and keep the copy readable. */
.delaunay-bg {
  opacity: 0.85;
  -webkit-mask-image: radial-gradient(ellipse 72% 68% at 50% 40%, #000 0%, transparent 84%);
  mask-image: radial-gradient(ellipse 72% 68% at 50% 40%, #000 0%, transparent 84%);
}
</style>
