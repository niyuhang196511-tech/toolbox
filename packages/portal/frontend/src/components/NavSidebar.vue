<script setup lang="ts">
import { useRouter } from 'vue-router';
import type { Tool } from '../types';

const props = defineProps<{
  tools: Tool[];
  activeTool: Tool | null;
}>();
const emit = defineEmits<{ select: [tool: Tool] }>();
const router = useRouter();
</script>

<template>
  <aside class="nav-sidebar">
    <div class="sidebar-header">
      <button class="back-btn" @click="router.push('/')">← 返回门户</button>
    </div>

    <div class="sidebar-tools">
      <div
        v-for="tool in tools"
        :key="tool.id"
        class="sidebar-item"
        :class="{ active: activeTool?.id === tool.id }"
        @click="emit('select', tool)"
        :title="tool.description"
      >
        <span class="s-icon">{{ tool.icon }}</span>
        <span class="s-name">{{ tool.name }}</span>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.nav-sidebar {
  width: 220px; min-width: 220px; background: #1e293b; color: #cbd5e1;
  display: flex; flex-direction: column; overflow: hidden;
}
.sidebar-header {
  padding: 16px 12px; border-bottom: 1px solid #334155;
}
.back-btn {
  background: none; border: none; color: #94a3b8; cursor: pointer;
  font-size: .85rem; padding: 4px 0;
}
.back-btn:hover { color: #e2e8f0; }
.sidebar-tools { flex: 1; overflow-y: auto; padding: 8px 0; }
.sidebar-item {
  display: flex; align-items: center; gap: 10px;
  padding: 10px 16px; cursor: pointer; border-radius: 0;
  transition: background .12s;
}
.sidebar-item:hover { background: #334155; }
.sidebar-item.active { background: #4f46e5; color: #fff; }
.s-icon { font-size: 1.1rem; flex-shrink: 0; }
.s-name { font-size: .88rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
