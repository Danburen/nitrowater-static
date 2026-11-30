<script setup lang="ts">
import { links } from '../config/links'

// public/ 下的原始 PNG；BASE_URL 跟随 vite 的 relative base，开发与生产都能解析。
const gonganIconUrl = `${import.meta.env.BASE_URL}gongan-beian.png`
</script>

<template>
  <footer class="border-t border-line">
    <div class="mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-x-5 gap-y-3 px-[18px] py-6 text-[12.5px] text-faint sm:px-6">
      <span>© 2026 NitroWater All Rights Reserved.</span>
      <div class="flex flex-col items-end gap-1">
        <a
          v-if="links.beianNo"
          :href="links.beianUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="text-dim no-underline transition hover:text-accent"
        >{{ links.beianNo }}</a>
        <a
          v-if="links.gonganNo"
          :href="links.gonganUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-1 text-dim no-underline transition hover:text-accent"
        >
          <img
            :src="gonganIconUrl"
            alt=""
            width="36"
            height="40"
            class="h-4 w-auto"
          />
          <span>{{ links.gonganText }}</span>
        </a>
      </div>
    </div>
  </footer>
</template>
