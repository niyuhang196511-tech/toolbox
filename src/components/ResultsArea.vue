<script setup lang="ts">
import { computed } from 'vue';
import type { Consumable, SearchIntent } from '../types';
import ResultCard from './ResultCard.vue';
import Pagination from './Pagination.vue';

const props = defineProps<{
  loading: boolean;
  results: Consumable[];
  total: number;
  page: number;
  totalPages: number;
  intent: SearchIntent | null;
  provinceCounts: Record<string, number>;
  sidebarProvince: string;
  activeTab: string;
  error: string;
  expandedIds: Set<number>;
}>();

const emit = defineEmits<{
  (e: 'goPage', page: number): void;
  (e: 'setTab', province: string): void;
  (e: 'openViewer', record: Consumable): void;
  (e: 'toggleExpand', id: number): void;
  (e: 'quickSearch', hint: string): void;
}>();

const hints = [
  '山西省心脏支架', '安徽编码C010101', '各省骨科耗材', '天津介入治疗材料',
  '浙江导管限价', '气管支气管支架', '北京甲类耗材', '江苏骨科限价',
];

const hasResults = computed(() => props.results.length > 0);
const tabProvinces = computed(() => Object.keys(props.provinceCounts));
const showProvince = computed(() => !props.sidebarProvince && !props.activeTab);

const kwList = computed(() => {
  if (!props.intent) return [];
  const i = props.intent;
  return [i.province, i.code, i.name, i.category, ...(i.keywords || [])].filter(Boolean);
});

const pageNums = computed(() => {
  const tp = props.totalPages, cp = props.page;
  if (tp <= 9) return Array.from({ length: tp }, (_, i) => i + 1);
  const nums = new Set([1, 2, cp - 1, cp, cp + 1, tp - 1, tp].filter(n => n >= 1 && n <= tp));
  const sorted = [...nums].sort((a, b) => a - b);
  const result: (number | string)[] = [];
  let prev = 0;
  for (const n of sorted) {
    if (n - prev > 1) result.push('...');
    result.push(n);
    prev = n;
  }
  return result;
});
</script>

<template>
  <div class="results-area">

    <!-- Skeleton loading -->
    <div class="skeleton-list" v-if="loading">
      <div class="skeleton-card" v-for="i in 6" :key="i">
        <div class="sk" style="width:4px;border-radius:4px"></div>
        <div class="sk-block">
          <div class="sk sk-line" :style="{ width: (40 + i * 7) + '%' }"></div>
          <div class="sk sk-line" style="width:70%"></div>
          <div class="sk sk-line" style="width:50%"></div>
        </div>
      </div>
    </div>

    <!-- Empty / welcome -->
    <div class="empty-state" v-else-if="!hasResults && !error">
      <div class="empty-icon">🔍</div>
      <div class="empty-title">输入关键词或选择省份开始检索</div>
      <div class="empty-desc">支持自然语言查询：省份名称、耗材编码、产品名称、分类、价格区间</div>
      <div class="hint-pills">
        <span class="hint-pill" v-for="h in hints" :key="h" @click="emit('quickSearch', h)">{{ h }}</span>
      </div>
    </div>

    <!-- Error -->
    <div class="empty-state" v-else-if="error">
      <div class="empty-icon">⚠️</div>
      <div class="empty-title">{{ error }}</div>
    </div>

    <!-- Results -->
    <template v-else>
      <div class="toolbar">
        <span class="result-count">共 <b>{{ total.toLocaleString() }}</b> 条，第 {{ page }}/{{ totalPages }} 页</span>

        <div class="prov-tabs" v-if="tabProvinces.length > 1 && !sidebarProvince">
          <div class="prov-tab" :class="{ active: !activeTab }" @click="emit('setTab', '')">
            全部 <span class="tab-cnt">{{ total.toLocaleString() }}</span>
          </div>
          <div
            v-for="(cnt, prov) in provinceCounts"
            :key="prov"
            class="prov-tab"
            :class="{ active: activeTab === prov }"
            @click="emit('setTab', prov)"
          >
            {{ prov }} <span class="tab-cnt">{{ Number(cnt).toLocaleString() }}</span>
          </div>
        </div>
      </div>

      <div class="card-list">
        <ResultCard
          v-for="r in results"
          :key="r.id"
          :record="r"
          :kwList="kwList"
          :showProvince="showProvince"
          :expanded="expandedIds.has(r.id)"
          @open="emit('openViewer', r)"
          @toggleExpand="emit('toggleExpand', r.id)"
        />
      </div>

      <Pagination
        :page="page"
        :totalPages="totalPages"
        :pageNums="pageNums"
        @go="emit('goPage', $event)"
      />
    </template>

  </div>
</template>
