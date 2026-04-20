<script setup lang="ts">
import { ref, computed } from 'vue'
import type { SearchResult, CompanyBasicInfo } from '../types'

const props = defineProps<{
    results: SearchResult[]
    companyInfo: CompanyBasicInfo
}>()

const emit = defineEmits<{
    confirm: [results: SearchResult[]]
    cancel: []
}>()

// 本地可变副本（用于删除操作）
const localResults = ref<SearchResult[]>(props.results.map((r, i) => ({ ...r, _id: i } as SearchResult & { _id: number })))

// 按 category 分组
const grouped = computed(() => {
    const map = new Map<string, (SearchResult & { _id: number })[]>()
    for (const r of localResults.value as (SearchResult & { _id: number })[]) {
        const cat = r.category ?? '其他'
        if (!map.has(cat)) map.set(cat, [])
        map.get(cat)!.push(r)
    }
    return map
})

// 折叠状态（默认全展开）
const collapsed = ref<Set<string>>(new Set())
function toggleCategory(cat: string) {
    if (collapsed.value.has(cat)) collapsed.value.delete(cat)
    else collapsed.value.add(cat)
}

function removeResult(id: number) {
    const idx = (localResults.value as (SearchResult & { _id: number })[]).findIndex((r) => r._id === id)
    if (idx !== -1) localResults.value.splice(idx, 1)
}

function clearCategory(cat: string) {
    localResults.value = (localResults.value as (SearchResult & { _id: number })[]).filter((r) => (r.category ?? '其他') !== cat)
}

function restoreAll() {
    localResults.value = props.results.map((r, i) => ({ ...r, _id: i })) as (SearchResult & { _id: number })[]
}

function handleConfirm() {
    // 去掉内部 _id 字段
    const clean = localResults.value.map(({ _id: _ignore, ...r }: SearchResult & { _id: number }) => r)
    emit('confirm', clean)
}

const sourceLabel: Record<string, string> = {
    baidu: '百度',
    bing: '必应',
    aiqicha: '爱企查',
    google: '谷歌'
}

const sourceColor: Record<string, string> = {
    baidu: '#e74c3c',
    bing: '#0078d4',
    aiqicha: '#e67e22',
    google: '#34a853'
}

function getSourceLabel(source?: string) {
    if (!source) return '未知'
    return sourceLabel[source] ?? source
}

function getSourceColor(source?: string) {
    if (!source) return '#94a3b8'
    return sourceColor[source] ?? '#64748b'
}

// 截断摘要
function truncate(text: string, max = 120) {
    if (!text) return ''
    return text.length > max ? text.slice(0, max) + '…' : text
}
</script>

<template>
    <div class="review-wrap">
        <!-- 头部信息 -->
        <div class="review-header">
            <div class="review-title-row">
                <div class="review-title">
                    <span class="review-icon">🔎</span>
                    搜索结果审核
                </div>
                <div class="review-meta">
                    <span class="meta-company">{{ companyInfo.name }}</span>
                    <span class="meta-code">{{ companyInfo.creditCode }}</span>
                </div>
            </div>
            <p class="review-desc">
                以下是搜索到的 <strong>{{ props.results.length }}</strong> 条原始结果，共
                <strong>{{ grouped.size }}</strong> 个类别。请删除与该企业无关的条目，然后点击「开始 AI 分析」。
            </p>
            <div class="review-toolbar">
                <span class="selected-count">
                    已保留 <strong>{{ localResults.length }}</strong> / {{ props.results.length }} 条
                </span>
                <button class="restore-btn" @click="restoreAll">↺ 恢复全部</button>
            </div>
        </div>

        <!-- 分类列表 -->
        <div class="category-list">
            <div
                v-for="[cat, items] in grouped"
                :key="cat"
                class="category-block"
            >
                <!-- 分类标题行 -->
                <div class="category-header" @click="toggleCategory(cat)">
                    <span class="category-toggle">{{ collapsed.has(cat) ? '▶' : '▼' }}</span>
                    <span class="category-name">{{ cat }}</span>
                    <span class="category-count">{{ items.length }} 条</span>
                    <button
                        class="clear-cat-btn"
                        @click.stop="clearCategory(cat)"
                        :disabled="items.length === 0"
                        title="清空此分类"
                    >全删</button>
                </div>

                <!-- 结果列表 -->
                <div v-if="!collapsed.has(cat)" class="result-list">
                    <div
                        v-for="r in items"
                        :key="(r as SearchResult & { _id: number })._id"
                        class="result-item"
                    >
                        <div class="result-main">
                            <div class="result-top">
                                <!-- 来源引擎徽章 -->
                                <span
                                    class="source-badge"
                                    :style="{ background: getSourceColor(r.source) }"
                                >{{ getSourceLabel(r.source) }}</span>
                                <!-- 标题（可点击） -->
                                <a
                                    v-if="r.url"
                                    :href="r.url"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    class="result-title"
                                >{{ r.title }}</a>
                                <span v-else class="result-title no-link">{{ r.title }}</span>
                            </div>
                            <!-- 摘要 -->
                            <p v-if="r.snippet" class="result-snippet">{{ truncate(r.snippet) }}</p>
                            <!-- URL -->
                            <p v-if="r.url" class="result-url">{{ r.url }}</p>
                        </div>
                        <!-- 删除按钮 -->
                        <button
                            class="remove-btn"
                            title="删除此条"
                            @click="removeResult((r as SearchResult & { _id: number })._id)"
                        >×</button>
                    </div>

                    <div v-if="items.length === 0" class="empty-cat">此类已清空</div>
                </div>
            </div>
        </div>

        <!-- 底部操作栏 -->
        <div class="review-footer">
            <button class="cancel-btn" @click="emit('cancel')">← 取消，重新搜索</button>
            <button
                class="confirm-btn"
                :disabled="localResults.length === 0"
                @click="handleConfirm"
            >
                🤖 开始 AI 分析（{{ localResults.length }} 条数据）
            </button>
        </div>
    </div>
</template>

<style scoped>
.review-wrap {
    background: white;
    border-radius: 12px;
    box-shadow: 0 1px 3px rgba(0,0,0,.08);
    overflow: hidden;
    margin-bottom: 24px;
}

/* ─── 头部 ─── */
.review-header {
    padding: 20px 24px 16px;
    border-bottom: 1px solid #f1f5f9;
    background: #f8faff;
}
.review-title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 8px;
}
.review-title {
    font-size: 17px;
    font-weight: 700;
    color: #1e293b;
    display: flex;
    align-items: center;
    gap: 8px;
}
.review-icon { font-size: 20px; }
.review-meta {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
}
.meta-company {
    font-size: 13px;
    font-weight: 600;
    color: #1d4ed8;
}
.meta-code {
    font-size: 11px;
    color: #94a3b8;
    font-family: monospace;
}
.review-desc {
    font-size: 13px;
    color: #64748b;
    line-height: 1.6;
    margin-bottom: 10px;
}
.review-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
}
.selected-count {
    font-size: 13px;
    color: #475569;
}
.selected-count strong { color: #1d4ed8; }
.restore-btn {
    font-size: 12px;
    background: none;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    padding: 4px 10px;
    cursor: pointer;
    color: #64748b;
    transition: all .15s;
}
.restore-btn:hover { background: #f1f5f9; color: #1e293b; }

/* ─── 分类 ─── */
.category-list {
    max-height: 62vh;
    overflow-y: auto;
}
.category-block {
    border-bottom: 1px solid #f1f5f9;
}
.category-header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 20px;
    cursor: pointer;
    background: #f8fafc;
    user-select: none;
    transition: background .1s;
}
.category-header:hover { background: #f1f5f9; }
.category-toggle { font-size: 10px; color: #94a3b8; width: 12px; }
.category-name { font-size: 13px; font-weight: 700; color: #374151; flex: 1; }
.category-count {
    font-size: 12px;
    background: #e2e8f0;
    color: #475569;
    border-radius: 10px;
    padding: 1px 8px;
    font-weight: 600;
}
.clear-cat-btn {
    font-size: 11px;
    background: none;
    border: 1px solid #fca5a5;
    color: #dc2626;
    border-radius: 4px;
    padding: 2px 8px;
    cursor: pointer;
    transition: background .1s;
}
.clear-cat-btn:hover:not(:disabled) { background: #fef2f2; }
.clear-cat-btn:disabled { opacity: .4; cursor: not-allowed; }

/* ─── 结果条目 ─── */
.result-list { padding: 4px 0 8px; }
.result-item {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 8px 20px;
    border-bottom: 1px solid #f8fafc;
    transition: background .1s;
}
.result-item:hover { background: #fafbff; }
.result-main { flex: 1; min-width: 0; }
.result-top {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 4px;
}
.source-badge {
    font-size: 10px;
    color: white;
    border-radius: 3px;
    padding: 1px 6px;
    font-weight: 600;
    flex-shrink: 0;
}
.result-title {
    font-size: 13px;
    font-weight: 600;
    color: #1d4ed8;
    text-decoration: none;
    line-height: 1.4;
    word-break: break-word;
}
.result-title:hover { text-decoration: underline; }
.result-title.no-link { color: #1e293b; cursor: default; }
.result-snippet {
    font-size: 12px;
    color: #64748b;
    line-height: 1.5;
    margin: 0 0 2px;
}
.result-url {
    font-size: 11px;
    color: #94a3b8;
    word-break: break-all;
    font-family: monospace;
}
.remove-btn {
    flex-shrink: 0;
    width: 22px;
    height: 22px;
    border: none;
    background: #f1f5f9;
    color: #94a3b8;
    border-radius: 4px;
    cursor: pointer;
    font-size: 16px;
    line-height: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: all .1s;
    margin-top: 2px;
}
.remove-btn:hover { background: #fef2f2; color: #dc2626; }

.empty-cat {
    padding: 8px 20px;
    font-size: 12px;
    color: #cbd5e1;
    font-style: italic;
}

/* ─── 底部 ─── */
.review-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 24px;
    border-top: 2px solid #f1f5f9;
    background: #fafbff;
}
.cancel-btn {
    font-size: 13px;
    background: none;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 8px 16px;
    cursor: pointer;
    color: #64748b;
    transition: all .15s;
}
.cancel-btn:hover { background: #f1f5f9; color: #1e293b; }
.confirm-btn {
    font-size: 14px;
    font-weight: 700;
    background: #1d4ed8;
    color: white;
    border: none;
    border-radius: 8px;
    padding: 10px 24px;
    cursor: pointer;
    transition: background .15s;
}
.confirm-btn:hover:not(:disabled) { background: #1e40af; }
.confirm-btn:disabled { background: #93c5fd; cursor: not-allowed; }

@media (max-width: 640px) {
    .review-title-row { flex-direction: column; align-items: flex-start; }
    .review-meta { align-items: flex-start; }
    .review-footer { flex-direction: column; gap: 12px; }
    .confirm-btn, .cancel-btn { width: 100%; text-align: center; }
}
</style>
