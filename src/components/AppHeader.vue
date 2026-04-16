<script setup lang="ts">
import type { Stats } from '../types';

defineProps<{ stats: Stats }>();
</script>

<template>
  <div class="header">
    <div class="hdr-logo">
      <div class="hdr-icon">🏥</div>
      <div>
        <div class="hdr-title">医保耗材目录检索系统</div>
        <div class="hdr-sub">各省可单独收费耗材目录 · 智能检索</div>
      </div>
    </div>
    <div class="hdr-divider"></div>
    <div class="hdr-stat" v-if="stats.total">
      <div class="hdr-stat-item">
        <span class="hdr-stat-num">{{ stats.total.toLocaleString() }}</span>
        <span class="hdr-stat-label">条记录</span>
      </div>
      <div class="hdr-stat-item">
        <span class="hdr-stat-num">{{ stats.provinces.length }}</span>
        <span class="hdr-stat-label">个省市</span>
      </div>
    </div>
  </div>
</template>
