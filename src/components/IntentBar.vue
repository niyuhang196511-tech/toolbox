<script setup lang="ts">
import type { SearchIntent } from '../types';

const props = defineProps<{
  intent: SearchIntent | null;
  sidebarProvince: string;
  loading: boolean;
  hasResults: boolean;
}>();

const emit = defineEmits<{
  (e: 'clearProvince'): void;
}>();

const show = () => {
  if (props.loading || !props.intent) return false;
  const i = props.intent;
  return i.province || i.code || i.name || i.category || (i.keywords && i.keywords.length) || props.sidebarProvince;
};
</script>

<template>
  <div class="intent-bar" v-if="show()">
    <span class="intent-label">理解为</span>
    <span class="intent-tag" v-if="intent && intent.province">🗺 {{ intent.province }}</span>
    <span class="intent-tag" v-if="intent && intent.code">编码 {{ intent.code }}</span>
    <span class="intent-tag" v-if="intent && intent.name">名称 {{ intent.name }}</span>
    <span class="intent-tag" v-if="intent && intent.category">分类 {{ intent.category }}</span>
    <span class="intent-tag" v-for="kw in ((intent && intent.keywords) || [])" :key="kw">「{{ kw }}」</span>
    <div class="filter-chip" v-if="sidebarProvince" @click="emit('clearProvince')">
      📍 {{ sidebarProvince }} <span class="chip-x">×</span>
    </div>
  </div>
  <div
    class="intent-bar"
    v-else-if="sidebarProvince && !loading && hasResults"
  >
    <div class="filter-chip" @click="emit('clearProvince')">
      📍 {{ sidebarProvince }} <span class="chip-x">×</span>
    </div>
  </div>
</template>
