<script setup lang="ts">
import { RouterLink } from 'vue-router'

defineOptions({ inheritAttrs: false })

defineProps<{
  to?: string
  href?: string
  external?: boolean
}>()
</script>

<template>
  <RouterLink v-if="to" v-bind="$attrs" :to="to">
    <slot />
  </RouterLink>
  <a
    v-else
    v-bind="$attrs"
    :href="href"
    :target="external ? '_blank' : undefined"
    :rel="external ? 'noopener noreferrer' : undefined"
  >
    <slot />
  </a>
</template>
