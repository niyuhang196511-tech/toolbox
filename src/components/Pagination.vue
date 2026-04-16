<script setup lang="ts">
defineProps<{
  page: number;
  totalPages: number;
  pageNums: (number | string)[];
}>();

const emit = defineEmits<{
  (e: 'go', page: number): void;
}>();
</script>

<template>
  <div class="pagination" v-if="totalPages > 1">
    <button class="pg-btn" @click="emit('go', 1)" :disabled="page === 1" title="首页">«</button>
    <button class="pg-btn" @click="emit('go', page - 1)" :disabled="page === 1" title="上一页">‹</button>
    <template v-for="pg in pageNums" :key="'pg' + pg">
      <span v-if="pg === '...'" class="pg-dots">…</span>
      <button v-else class="pg-btn" :class="{ active: pg === page }" @click="emit('go', pg as number)">{{ pg }}</button>
    </template>
    <button class="pg-btn" @click="emit('go', page + 1)" :disabled="page === totalPages" title="下一页">›</button>
    <button class="pg-btn" @click="emit('go', totalPages)" :disabled="page === totalPages" title="末页">»</button>
    <span style="font-size:.75rem;color:var(--text-muted);margin-left:4px">共 {{ totalPages }} 页</span>
  </div>
</template>
