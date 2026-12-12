<script setup lang="ts">
defineProps<{
  rows: readonly (readonly [string, string])[]
}>()
</script>

<template>
  <dl class="demo-stats">
    <template v-for="([label, value], index) in rows" :key="index">
      <dt>{{ label }}</dt>
      <dd>{{ value }}</dd>
    </template>
  </dl>
</template>
