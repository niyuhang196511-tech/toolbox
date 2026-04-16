<script setup lang="ts">
import { ref, computed } from 'vue';
import type { Consumable } from '../types';
import { hashColor, escHtml } from '../utils';

const props = defineProps<{
  record: Consumable;
  kwList: string[];
  showProvince: boolean;
  expanded: boolean;
}>();

const emit = defineEmits<{
  (e: 'open'): void;
  (e: 'toggleExpand'): void;
}>();

function hl(text: string): string {
  if (!text) return '';
  let t = escHtml(text);
  for (const kw of props.kwList) {
    if (!kw) continue;
    const r = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    t = t.replace(new RegExp(r, 'gi'), m => `<mark class="hl">${m}</mark>`);
  }
  return t;
}

const accentColor = computed(() => hashColor(props.record.province || ''));

function displayCode(): string {
  if (props.record.code) return props.record.code;
  const m = (props.record.raw_text || '').match(/\b([A-Z]\d{10,})\b/);
  return m ? m[1] : '';
}

function displayPrice(): string {
  if (props.record.price) return String(props.record.price);
  const m = (props.record.raw_text || '').match(/(\d[\d,]*(?:\.\d+)?)\s*(?:[甲乙]类)?(?:\s|$)/g);
  if (!m) return '';
  const nums = m.map(s => s.replace(/[^\d.]/g, '')).filter(s => s.length >= 2 && !isNaN(Number(s)));
  return nums.length ? nums[nums.length - 1] : '';
}

function displayClass(): string {
  const haystack = (props.record.category || '') + ' ' + (props.record.raw_text || '');
  const m = haystack.match(/[甲乙]类/);
  return m ? m[0] : '';
}

function formatPrice(p: string): string {
  if (!p) return '';
  const n = parseFloat(p.replace(/,/g, ''));
  if (isNaN(n)) return p;
  return n.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

const showRaw = computed(() => !props.record.name && props.record.raw_text?.length > 0);
const price = computed(() => displayPrice());
const code = computed(() => displayCode());
const cls = computed(() => displayClass());
</script>

<template>
  <div class="card" @click.stop="emit('open')">
    <div class="card-accent" :style="{ background: accentColor }"></div>
    <div class="card-body">

      <div class="card-hd">
        <div class="card-code-badge" v-if="code">
          <span class="code-pre">编码</span>{{ code }}
        </div>
        <div class="card-name" v-if="record.name" v-html="hl(record.name)"></div>
        <div class="card-prov-badge" v-if="showProvince">{{ record.province }}</div>
      </div>

      <div class="card-fields">
        <div class="price-badge" v-if="price">
          <span class="cny">限价 ¥</span>{{ formatPrice(price) }}
        </div>
        <div class="field-item" v-if="record.category">
          <span class="field-label fl-cat">耗材分类</span>
          <span class="field-val" v-html="hl(record.category)"></span>
        </div>
        <div class="field-item" v-if="cls">
          <span class="field-label fl-cls">{{ cls }}</span>
        </div>
        <div class="field-item" v-if="record.spec">
          <span class="field-label fl-spec">规格型号</span>
          <span class="field-val">{{ record.spec }}</span>
        </div>
        <div class="field-item" v-if="record.unit">
          <span class="field-label fl-unit">计价单位</span>
          <span class="field-val">{{ record.unit }}</span>
        </div>
        <div class="field-item" v-if="record.notes">
          <span class="field-label fl-note">备注</span>
          <span class="field-val">{{ record.notes }}</span>
        </div>
        <div class="field-item" style="margin-left:auto">
          <span class="field-label fl-src">来源</span>
          <span class="field-val" style="font-size:.7rem;color:var(--text-muted)">{{ record.source_file }}</span>
        </div>
      </div>

      <div
        v-if="showRaw"
        class="card-raw"
        :class="{ expanded }"
        @click.stop="emit('toggleExpand')"
        title="点击展开/收起原始数据"
      >
        <span class="raw-label">原始数据</span><span v-html="hl(record.raw_text)"></span>
      </div>

    </div>
  </div>
</template>
