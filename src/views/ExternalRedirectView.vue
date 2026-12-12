<script setup lang="ts">
import { onMounted } from 'vue'
import { links } from '../config/links'

onMounted(() => {
  window.location.replace(links.nitroBattle)
})
</script>

<template>
  <section class="mx-auto w-full max-w-[1120px] px-[18px] py-16 text-center sm:px-6">
    <p class="text-sm text-dim">正在前往 Nitro Battle…</p>
  </section>
</template>
