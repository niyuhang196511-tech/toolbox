import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { Tool } from '../types';

export const useToolsStore = defineStore('tools', () => {
  const tools = ref<Tool[]>([]);
  const loading = ref(false);
  const error = ref('');

  async function fetchTools(all = false) {
    loading.value = true;
    error.value = '';
    try {
      const url = all ? '/api/tools/all' : '/api/tools';
      const res = await fetch(url);
      if (!res.ok) throw new Error('获取工具列表失败');
      const data = await res.json() as { tools: Tool[] };
      tools.value = data.tools;
    } catch (e) {
      error.value = (e as Error).message;
    } finally {
      loading.value = false;
    }
  }

  async function createTool(tool: Omit<Tool, 'source'>): Promise<void> {
    const res = await fetch('/api/tools', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tool),
    });
    if (!res.ok) {
      const err = await res.json() as { error: string };
      throw new Error(err.error);
    }
    await fetchTools(true);
  }

  async function updateTool(id: string, patch: Partial<Tool>): Promise<void> {
    const res = await fetch(`/api/tools/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      const err = await res.json() as { error: string };
      throw new Error(err.error);
    }
    await fetchTools(true);
  }

  async function deleteTool(id: string): Promise<void> {
    const res = await fetch(`/api/tools/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const err = await res.json() as { error: string };
      throw new Error(err.error);
    }
    await fetchTools(true);
  }

  return { tools, loading, error, fetchTools, createTool, updateTool, deleteTool };
});
