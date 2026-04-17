<script setup lang="ts">
import type { Tool } from '../types';

const props = defineProps<{ tool: Tool }>();
const emit = defineEmits<{
  open: [tool: Tool];
  openWorkspace: [tool: Tool];
}>();
</script>

<template>
  <div class="tool-card" @click="emit('open', tool)">
    <div class="tool-icon">{{ tool.icon }}</div>
    <div class="tool-info">
      <div class="tool-name">{{ tool.name }}</div>
      <div class="tool-desc">{{ tool.description }}</div>
      <div class="tool-meta">
        <span class="tag">{{ tool.category }}</span>
        <span class="tag type">{{ tool.type }}</span>
      </div>
    </div>
    <div class="tool-actions">
      <button class="btn-open" @click.stop="emit('open', tool)" title="在新标签打开">
        ↗
      </button>
      <button class="btn-embed" @click.stop="emit('openWorkspace', tool)" title="在工作台中打开">
        ⊞
      </button>
    </div>
  </div>
</template>

<style scoped>
.tool-card {
  display: flex; align-items: flex-start; gap: 12px;
  background: #fff; border-radius: 12px; padding: 16px 20px;
  box-shadow: 0 1px 4px rgba(0,0,0,.06);
  cursor: pointer; transition: box-shadow .15s, transform .15s;
}
.tool-card:hover { box-shadow: 0 4px 16px rgba(0,0,0,.12); transform: translateY(-1px); }
.tool-icon { font-size: 2rem; flex-shrink: 0; width: 48px; text-align: center; }
.tool-info { flex: 1; min-width: 0; }
.tool-name { font-weight: 600; font-size: 1rem; margin-bottom: 4px; }
.tool-desc { font-size: .85rem; color: #666; margin-bottom: 8px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tool-meta { display: flex; gap: 6px; flex-wrap: wrap; }
.tag { font-size: .72rem; padding: 2px 8px; border-radius: 99px;
  background: #eef2ff; color: #4338ca; }
.tag.type { background: #f0fdf4; color: #166534; }
.tool-actions { display: flex; flex-direction: column; gap: 4px; flex-shrink: 0; }
.btn-open, .btn-embed {
  width: 28px; height: 28px; border-radius: 6px; border: 1px solid #e5e7eb;
  background: #f9fafb; cursor: pointer; font-size: .9rem;
  display: flex; align-items: center; justify-content: center;
  transition: background .1s;
}
.btn-open:hover { background: #dbeafe; color: #1d4ed8; }
.btn-embed:hover { background: #dcfce7; color: #166534; }
</style>
