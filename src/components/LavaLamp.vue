<script setup lang="ts">
import { computed } from 'vue'
import {
  BLOB_VIEWBOX_HEIGHT,
  BLOB_VIEWBOX_WIDTH,
  createBlobLayout,
  metaballMatrix,
} from '../algorithms/metaball/index.ts'

const props = withDefaults(defineProps<{
  blobs?: number
  seed?: number
  speed?: number
  viscosity?: number
}>(), {
  blobs: 10,
  seed: 20260301,
  speed: 1,
  viscosity: 0.55,
})

// Two lamps may be mounted at once (404 + demo), so every instance needs its
// own filter / mask / gradient ids.
let lampCount = 0
const uid = `lava-lamp-${lampCount++}`
const gooId = `${uid}-goo`
const paintId = `${uid}-paint`
const maskId = `${uid}-mask`

/** Blur radius in user units; with the threshold it sets the goo distance. */
const blur = 3.4

const layout = computed(() => createBlobLayout(props.seed, { count: props.blobs }))
const matrix = computed(() => metaballMatrix(props.viscosity))
const timeScale = computed(() => 1 / Math.max(0.05, props.speed))
</script>

<template>
  <svg
    class="lava-lamp"
    :viewBox="`0 0 ${BLOB_VIEWBOX_WIDTH} ${BLOB_VIEWBOX_HEIGHT}`"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
    focusable="false"
  >
    <defs>
      <!-- Blur the alpha, then threshold it: that is the metaball iso-surface. -->
      <filter :id="gooId" x="-25%" y="-25%" width="150%" height="150%" color-interpolation-filters="sRGB">
        <feGaussianBlur :stdDeviation="blur" result="blurred" />
        <feColorMatrix in="blurred" type="matrix" :values="matrix" />
      </filter>

      <linearGradient :id="paintId" x1="0" y1="0" x2="1" y2="1">
        <stop class="lava-lamp__stop lava-lamp__stop--a" offset="0%" />
        <stop class="lava-lamp__stop lava-lamp__stop--b" offset="48%" />
        <stop class="lava-lamp__stop lava-lamp__stop--c" offset="100%" />
      </linearGradient>

      <mask
        :id="maskId"
        maskUnits="userSpaceOnUse"
        x="0"
        y="0"
        :width="BLOB_VIEWBOX_WIDTH"
        :height="BLOB_VIEWBOX_HEIGHT"
      >
        <g :filter="`url(#${gooId})`" fill="#fff">
          <circle
            v-for="blob in layout"
            :key="blob.id"
            :cx="blob.cx"
            :cy="blob.cy"
            :r="blob.radius"
            :class="`lava-lamp__blob lava-lamp__blob--${blob.variant}`"
            :style="{
              animationDuration: `${(blob.duration * timeScale).toFixed(2)}s`,
              animationDelay: `${(blob.delay * timeScale).toFixed(2)}s`,
            }"
          />
        </g>
      </mask>
    </defs>

    <rect
      :width="BLOB_VIEWBOX_WIDTH"
      :height="BLOB_VIEWBOX_HEIGHT"
      :fill="`url(#${paintId})`"
      :mask="`url(#${maskId})`"
    />
  </svg>
</template>

<style scoped>
.lava-lamp {
  display: block;
  width: 100%;
  height: 100%;
}

/* Paint is static; only the mask circles move, so the browser never touches JS. */
.lava-lamp__stop--a {
  stop-color: var(--color-accent);
}

.lava-lamp__stop--b {
  stop-color: var(--color-accent-2);
}

.lava-lamp__stop--c {
  stop-color: var(--color-accent-strong);
}

.lava-lamp__blob {
  animation-duration: 20s;
  animation-timing-function: ease-in-out;
  animation-iteration-count: infinite;
}

.lava-lamp__blob--0 {
  animation-name: lava-drift-0;
}

.lava-lamp__blob--1 {
  animation-name: lava-drift-1;
}

.lava-lamp__blob--2 {
  animation-name: lava-drift-2;
}

@keyframes lava-drift-0 {
  0%, 100% { transform: translate(-9px, 6px); }
  35% { transform: translate(8px, -7px); }
  70% { transform: translate(2px, 9px); }
}

@keyframes lava-drift-1 {
  0%, 100% { transform: translate(7px, 8px); }
  30% { transform: translate(-8px, 3px); }
  65% { transform: translate(5px, -9px); }
}

@keyframes lava-drift-2 {
  0%, 100% { transform: translate(5px, -8px); }
  40% { transform: translate(-9px, -3px); }
  75% { transform: translate(8px, 7px); }
}

@media (prefers-reduced-motion: reduce) {
  .lava-lamp__blob {
    animation: none;
  }
}
</style>
