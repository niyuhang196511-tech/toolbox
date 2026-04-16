<script setup lang="ts">
const props = defineProps<{
  query: string;
  loading: boolean;
  sidebarProvince: string;
  pageSize: number;
}>();

const emit = defineEmits<{
  (e: 'update:query', val: string): void;
  (e: 'update:pageSize', val: number): void;
  (e: 'search'): void;
}>();
</script>

<template>
  <div class="search-bar">
    <div class="search-wrap">
      <span class="search-icon">🔍</span>
      <input
        class="search-input"
        :value="props.query"
        @input="emit('update:query', ($event.target as HTMLInputElement).value)"
        placeholder="输入省份、编码、耗材名称、分类等，支持自然语言..."
        @keydown.enter="emit('search')"
        :disabled="props.loading"
      />
      <button
        class="search-clear"
        v-if="props.query"
        @click="emit('update:query', '')"
        title="清空"
      >✕</button>
    </div>
    <button
      class="search-btn"
      @click="emit('search')"
      :disabled="props.loading || (!props.query.trim() && !props.sidebarProvince)"
    >
      {{ props.loading ? '查询中…' : '检索' }}
    </button>
    <select
      class="pagesize-select"
      :value="props.pageSize"
      @change="emit('update:pageSize', Number(($event.target as HTMLSelectElement).value)); emit('search')"
      title="每页显示数量"
    >
      <option :value="10">10条/页</option>
      <option :value="20">20条/页</option>
      <option :value="50">50条/页</option>
    </select>
  </div>
</template>
