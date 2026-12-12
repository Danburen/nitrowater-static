<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import { demoGroups } from './demos'
import './demo.css'

const route = useRoute()

const group = computed(() =>
  demoGroups.find((item) => route.path === item.base || route.path.startsWith(`${item.base}/`)),
)
</script>

<template>
  <div class="demo-page">
    <nav class="demo-nav" aria-label="Demo navigation">
      <RouterLink
        v-for="demo in group?.demos ?? []"
        :key="demo.slug"
        :to="demo.route"
      >
        {{ demo.navLabel }}
      </RouterLink>
      <RouterLink to="/play">实验室</RouterLink>
    </nav>

    <RouterView />
  </div>
</template>
