<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue';
import type { Consumable, SearchIntent, Stats } from './types';
import AppHeader from './components/AppHeader.vue';
import AppSidebar from './components/AppSidebar.vue';
import SearchBar from './components/SearchBar.vue';
import IntentBar from './components/IntentBar.vue';
import ResultsArea from './components/ResultsArea.vue';
import ViewerDrawer from './components/ViewerDrawer.vue';

/* ── State ── */
const query = ref('');
const loading = ref(false);
const results = ref<Consumable[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);
const totalPages = ref(0);
const intent = ref<SearchIntent | null>(null);
const provinceCounts = ref<Record<string, number>>({});
const sidebarProvince = ref('');
const activeTab = ref('');
const error = ref('');
const stats = reactive<Stats>({ total: 0, provinces: [] });
const expandedIds = ref<Set<number>>(new Set());
const viewerRecord = ref<Consumable | null>(null);

/* ── Stats ── */
async function loadStats() {
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}api/stats`).then(r => r.json());
    stats.total = r.total || 0;
    stats.provinces = r.provinces || [];
  } catch { /* silent */ }
}

/* ── Search ── */
async function fetchSearch({ pg = 1, prov = activeTab.value } = {}) {
  const q = query.value.trim();
  const sp = sidebarProvince.value;
  if (!q && !sp) return;

  loading.value = true;
  error.value = '';
  expandedIds.value = new Set();

  try {
    const params = new URLSearchParams({ page: String(pg), pageSize: String(pageSize.value) });
    if (q) params.set('q', q);
    const provinceParam = sp || prov || '';
    if (provinceParam) params.set('province', provinceParam);

    const data = await fetch(`${import.meta.env.BASE_URL}api/search?${params}`).then(r => r.json());
    if (data.error && !data.results?.length) {
      error.value = data.error;
    } else {
      results.value = data.results || [];
      total.value = data.total || 0;
      page.value = data.page || 1;
      totalPages.value = data.totalPages || 0;
      intent.value = data.intent || null;
      provinceCounts.value = data.provinceCounts || {};
    }
  } catch {
    error.value = '网络错误，请检查服务是否启动';
  } finally {
    loading.value = false;
  }
}

function doSearch() { activeTab.value = ''; fetchSearch({ pg: 1 }); }
function quickSearch(h: string) { query.value = h; doSearch(); }

function clearAll() {
  query.value = '';
  results.value = [];
  total.value = 0;
  intent.value = null;
  provinceCounts.value = {};
  error.value = '';
  activeTab.value = '';
}

function setSidebarProvince(p: string) {
  sidebarProvince.value = p;
  activeTab.value = '';
  page.value = 1;
  if (p || query.value.trim()) fetchSearch({ pg: 1, prov: '' });
  else clearAll();
}

function setTab(p: string) { activeTab.value = p; fetchSearch({ pg: 1, prov: p }); }

function goPage(pg: number) {
  if (pg < 1 || pg > totalPages.value) return;
  fetchSearch({ pg, prov: activeTab.value });
  document.querySelector('.results-area')?.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ── Expand ── */
function toggleExpand(id: number) {
  const s = new Set(expandedIds.value);
  s.has(id) ? s.delete(id) : s.add(id);
  expandedIds.value = s;
}

/* ── Viewer ── */
function openViewer(r: Consumable) { viewerRecord.value = r; }
function closeViewer() { viewerRecord.value = null; }

onMounted(loadStats);
</script>

<template>
  <AppHeader :stats="stats" />

  <div class="layout">
    <AppSidebar
      :stats="stats"
      :sidebarProvince="sidebarProvince"
      @select="setSidebarProvince"
    />

    <div class="main">
      <SearchBar
        v-model:query="query"
        v-model:pageSize="pageSize"
        :loading="loading"
        :sidebarProvince="sidebarProvince"
        @search="doSearch"
      />

      <IntentBar
        :intent="intent"
        :sidebarProvince="sidebarProvince"
        :loading="loading"
        :hasResults="results.length > 0"
        @clearProvince="setSidebarProvince('')"
      />

      <ResultsArea
        :loading="loading"
        :results="results"
        :total="total"
        :page="page"
        :totalPages="totalPages"
        :intent="intent"
        :provinceCounts="provinceCounts"
        :sidebarProvince="sidebarProvince"
        :activeTab="activeTab"
        :error="error"
        :expandedIds="expandedIds"
        @goPage="goPage"
        @setTab="setTab"
        @openViewer="openViewer"
        @toggleExpand="toggleExpand"
        @quickSearch="quickSearch"
      />
    </div>
  </div>

  <ViewerDrawer
    :record="viewerRecord"
    @close="closeViewer"
  />
</template>
