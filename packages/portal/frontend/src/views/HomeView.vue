<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useToolsStore } from '../stores/tools';
import type { Tool } from '../types';
import ToolCard from '../components/ToolCard.vue';
import ToolList from '../components/ToolList.vue';
import AdminPanel from '../components/AdminPanel.vue';

const toolsStore = useToolsStore();
const router = useRouter();

const viewMode = ref<'card' | 'list'>('card');
const showAdmin = ref(false);
const searchQuery = ref('');
const activeCategory = ref('');

const categories = computed(() => {
  const set = new Set(toolsStore.tools.map(t => t.category));
  return ['全部', ...set];
});

const filtered = computed(() => {
  let list = toolsStore.tools;
  if (activeCategory.value && activeCategory.value !== '全部') {
    list = list.filter(t => t.category === activeCategory.value);
  }
  if (searchQuery.value) {
    const q = searchQuery.value.toLowerCase();
    list = list.filter(t =>
      t.name.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q) ||
      t.category.toLowerCase().includes(q)
    );
  }
  return list;
});

onMounted(async () => {
  await toolsStore.fetchTools();
});

function openTool(tool: Tool) {
  if (tool.type === 'redirect') {
    window.open(tool.config.url, '_blank', 'noopener');
  } else {
    router.push(`/workspace/${tool.id}`);
  }
}

function openWorkspace(tool: Tool) {
  router.push(`/workspace/${tool.id}`);
}
</script>

<template>
  <div class="home">
    <!-- Header -->
    <header class="home-header">
      <div class="header-left">
        <span class="logo">🧰</span>
        <span class="title">工具箱</span>
      </div>
      <div class="header-right">
        <button class="btn-ghost" @click="showAdmin = !showAdmin">
          {{ showAdmin ? '← 返回工具' : '⚙ 管理工具' }}
        </button>
      </div>
    </header>

    <!-- Admin Panel -->
    <AdminPanel v-if="showAdmin" />

    <!-- Main content -->
    <main v-else class="home-main">
      <!-- Search & Filter bar -->
      <div class="toolbar">
        <input
          v-model="searchQuery"
          class="search-input"
          placeholder="搜索工具…"
        />
        <div class="categories">
          <button
            v-for="cat in categories"
            :key="cat"
            class="cat-btn"
            :class="{ active: activeCategory === cat || (cat === '全部' && !activeCategory) }"
            @click="activeCategory = cat === '全部' ? '' : cat"
          >{{ cat }}</button>
        </div>
        <div class="view-toggle">
          <button :class="{ active: viewMode === 'card' }" @click="viewMode = 'card'" title="卡片视图">▦</button>
          <button :class="{ active: viewMode === 'list' }" @click="viewMode = 'list'" title="列表视图">≡</button>
        </div>
      </div>

      <!-- Loading / empty -->
      <div v-if="toolsStore.loading" class="status-msg">加载中…</div>
      <div v-else-if="!filtered.length" class="status-msg">暂无匹配工具</div>

      <!-- Card view -->
      <div v-else-if="viewMode === 'card'" class="cards-grid">
        <ToolCard
          v-for="tool in filtered"
          :key="tool.id"
          :tool="tool"
          @open="openTool"
          @openWorkspace="openWorkspace"
        />
      </div>

      <!-- List view -->
      <ToolList
        v-else
        :tools="filtered"
        @open="openTool"
        @openWorkspace="openWorkspace"
      />
    </main>
  </div>
</template>

<style scoped>
.home { min-height: 100vh; display: flex; flex-direction: column; background: #f5f6fa; }
.home-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 14px 32px; background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.06);
  position: sticky; top: 0; z-index: 100;
}
.header-left { display: flex; align-items: center; gap: 10px; }
.logo { font-size: 1.5rem; }
.title { font-size: 1.1rem; font-weight: 700; color: #1e293b; }
.header-right { display: flex; align-items: center; gap: 10px; }
.btn-ghost { padding: 7px 12px; background: none; border: 1px solid #e2e8f0;
  border-radius: 8px; cursor: pointer; font-size: .85rem; color: #64748b; }
.btn-ghost:hover { background: #f1f5f9; color: #334155; }

.home-main { flex: 1; padding: 28px 32px; max-width: 1400px; margin: 0 auto; width: 100%; }

.toolbar { display: flex; align-items: center; gap: 12px; margin-bottom: 20px; flex-wrap: wrap; }
.search-input {
  padding: 8px 14px; border: 1px solid #e2e8f0; border-radius: 8px;
  font-size: .9rem; outline: none; width: 220px; transition: border-color .15s;
}
.search-input:focus { border-color: #6366f1; }
.categories { display: flex; gap: 6px; flex-wrap: wrap; flex: 1; }
.cat-btn { padding: 5px 14px; border-radius: 99px; border: 1px solid #e2e8f0;
  background: #fff; cursor: pointer; font-size: .82rem; color: #64748b; transition: all .12s; }
.cat-btn.active, .cat-btn:hover { background: #eef2ff; color: #4338ca; border-color: #c7d2fe; }
.view-toggle { display: flex; gap: 4px; }
.view-toggle button { width: 32px; height: 32px; border-radius: 8px; border: 1px solid #e2e8f0;
  background: #fff; cursor: pointer; font-size: 1rem; color: #64748b; }
.view-toggle button:hover { background: #f1f5f9; color: #334155; }
.view-toggle button.active { background: #eef2ff; color: #4338ca; border-color: #c7d2fe; }

.cards-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px; }
.status-msg { text-align: center; color: #94a3b8; padding: 48px; font-size: .95rem; }
</style>
