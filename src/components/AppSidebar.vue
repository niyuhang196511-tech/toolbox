<script setup lang="ts">
import type { Stats } from '../types';

const props = defineProps<{
  stats: Stats;
  sidebarProvince: string;
}>();

const emit = defineEmits<{
  (e: 'select', province: string): void;
}>();
</script>

<template>
  <div class="sidebar">
    <div class="sidebar-hd">
      <div class="sidebar-hd-title">省 / 直辖市</div>
    </div>
    <div class="prov-list">
      <div
        class="prov-item"
        :class="{ active: !props.sidebarProvince }"
        @click="emit('select', '')"
      >
        <span class="prov-name">全部省市</span>
        <span class="prov-cnt">{{ props.stats.total ? props.stats.total.toLocaleString() : '—' }}</span>
      </div>
      <div
        v-for="p in props.stats.provinces"
        :key="p.province"
        class="prov-item"
        :class="{ active: props.sidebarProvince === p.province }"
        @click="emit('select', p.province)"
      >
        <span class="prov-name">{{ p.province }}</span>
        <span class="prov-cnt">{{ p.cnt.toLocaleString() }}</span>
      </div>
    </div>
  </div>
</template>
