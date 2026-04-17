<script setup lang="ts">
import type { Tool } from '../types';

const props = defineProps<{ tools: Tool[] }>();
const emit = defineEmits<{
  open: [tool: Tool];
  openWorkspace: [tool: Tool];
}>();
</script>

<template>
  <table class="tool-list">
    <thead>
      <tr>
        <th>图标</th><th>名称</th><th>分类</th><th>类型</th><th>描述</th><th>操作</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="tool in tools" :key="tool.id">
        <td class="icon-cell">{{ tool.icon }}</td>
        <td class="name-cell">{{ tool.name }}</td>
        <td><span class="tag">{{ tool.category }}</span></td>
        <td><span class="tag type">{{ tool.type }}</span></td>
        <td class="desc-cell">{{ tool.description }}</td>
        <td class="action-cell">
          <button @click="emit('open', tool)" title="打开">↗</button>
          <button @click="emit('openWorkspace', tool)" title="工作台">⊞</button>
        </td>
      </tr>
    </tbody>
  </table>
</template>

<style scoped>
.tool-list { width: 100%; border-collapse: collapse; background: #fff;
  border-radius: 12px; overflow: hidden; box-shadow: 0 1px 4px rgba(0,0,0,.06); }
th { text-align: left; padding: 10px 16px; background: #f8fafc;
  font-size: .8rem; color: #64748b; border-bottom: 1px solid #e2e8f0; }
td { padding: 12px 16px; border-bottom: 1px solid #f1f5f9; font-size: .9rem; }
tr:last-child td { border-bottom: none; }
tr:hover td { background: #f8fafc; }
.icon-cell { font-size: 1.4rem; }
.name-cell { font-weight: 600; }
.desc-cell { color: #64748b; max-width: 300px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tag { font-size: .72rem; padding: 2px 8px; border-radius: 99px;
  background: #eef2ff; color: #4338ca; }
.tag.type { background: #f0fdf4; color: #166534; }
.action-cell { display: flex; gap: 6px; }
.action-cell button {
  width: 28px; height: 28px; border-radius: 6px; border: 1px solid #e5e7eb;
  background: #f9fafb; cursor: pointer; font-size: .9rem;
  display: flex; align-items: center; justify-content: center;
}
.action-cell button:hover { background: #dbeafe; color: #1d4ed8; }
</style>
