<script setup lang="ts">
import { ref, onMounted } from 'vue'
import type { CompanyReport, HistoryItem, SearchResult, CompanyBasicInfo } from './types'
import SearchInput from './components/SearchInput.vue'
import SearchResultsReview from './components/SearchResultsReview.vue'
import CompanyProfile from './components/CompanyProfile.vue'
import RiskTimeline from './components/RiskTimeline.vue'
import CoopAssessment from './components/CoopAssessment.vue'
import ReportExport from './components/ReportExport.vue'

// ─── 状态 ────────────────────────────────────────────────────────────────────
type Phase = 'idle' | 'searching' | 'reviewing' | 'analyzing' | 'done'

const phase = ref<Phase>('idle')
const error = ref('')
const report = ref<CompanyReport | null>(null)
const fromCache = ref(false)
const history = ref<HistoryItem[]>([])
const progressMsg = ref('')
const progressLog = ref<string[]>([])

// 两阶段中间状态
const searchResults = ref<SearchResult[]>([])
const pendingCompanyInfo = ref<CompanyBasicInfo | null>(null)
const pendingCode = ref('')
const pendingName = ref('')

const loading = ref(false)  // 兼容子组件 :loading 绑定

// ─── 历史记录 ─────────────────────────────────────────────────────────────────
async function loadHistory() {
    try {
        const r = await fetch(`${import.meta.env.BASE_URL}api/history`).then((r) => r.json())
        history.value = r.history ?? []
    } catch { /* silent */ }
}

// ─── SSE 辅助 ────────────────────────────────────────────────────────────────
function resetState() {
    error.value = ''
    report.value = null
    progressMsg.value = ''
    progressLog.value = []
    searchResults.value = []
    pendingCompanyInfo.value = null
}

/** 阶段一：搜索（SSE） */
function handleSearch(code: string, name: string) {
    resetState()
    phase.value = 'searching'
    loading.value = true
    pendingCode.value = code
    pendingName.value = name

    const url = `${import.meta.env.BASE_URL}api/company/${code}/search?name=${encodeURIComponent(name)}&stream=1`

    fetch(url)
        .then(async (res) => {
            if (!res.ok || !res.body) {
                const data = await res.json().catch(() => ({ error: '请求失败' }))
                error.value = data.error ?? '请求失败'
                phase.value = 'idle'
                loading.value = false
                return
            }

            const reader = res.body.getReader()
            const decoder = new TextDecoder()
            let buffer = ''

            while (true) {
                const { value, done } = await reader.read()
                if (done) break
                buffer += decoder.decode(value, { stream: true })
                const lines = buffer.split('\n')
                buffer = lines.pop() ?? ''

                for (const line of lines) {
                    if (!line.startsWith('data: ')) continue
                    try {
                        const evt = JSON.parse(line.slice(6)) as {
                            type: 'progress' | 'search_done' | 'error'
                            message?: string
                            results?: SearchResult[]
                            companyInfo?: CompanyBasicInfo
                        }
                        if (evt.type === 'progress') {
                            progressMsg.value = evt.message ?? ''
                            progressLog.value.push(evt.message ?? '')
                        } else if (evt.type === 'search_done') {
                            searchResults.value = evt.results ?? []
                            pendingCompanyInfo.value = evt.companyInfo ?? null
                            phase.value = 'reviewing'
                            loading.value = false
                            progressMsg.value = ''
                        } else if (evt.type === 'error') {
                            error.value = evt.message ?? '搜索失败'
                            phase.value = 'idle'
                            loading.value = false
                            progressMsg.value = ''
                        }
                    } catch { /* ignore */ }
                }
            }
        })
        .catch(() => {
            error.value = '网络错误，请检查服务是否启动'
            phase.value = 'idle'
            loading.value = false
            progressMsg.value = ''
        })
}

/** 阶段二：AI 分析（SSE） */
function handleConfirmAnalysis(filteredResults: SearchResult[]) {
    phase.value = 'analyzing'
    loading.value = true
    progressMsg.value = 'AI 分析中…'
    progressLog.value = []
    error.value = ''

    const url = `${import.meta.env.BASE_URL}api/company/${pendingCode.value}/analyze?name=${encodeURIComponent(pendingName.value)}&stream=1`

    fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ results: filteredResults })
    })
        .then(async (res) => {
            if (!res.ok || !res.body) {
                const data = await res.json().catch(() => ({ error: '分析失败' }))
                error.value = data.error ?? '分析失败'
                phase.value = 'reviewing'
                loading.value = false
                return
            }

            const reader = res.body.getReader()
            const decoder = new TextDecoder()
            let buffer = ''

            while (true) {
                const { value, done } = await reader.read()
                if (done) break
                buffer += decoder.decode(value, { stream: true })
                const lines = buffer.split('\n')
                buffer = lines.pop() ?? ''

                for (const line of lines) {
                    if (!line.startsWith('data: ')) continue
                    try {
                        const evt = JSON.parse(line.slice(6)) as {
                            type: 'progress' | 'done' | 'error' | 'heartbeat'
                            message?: string
                            report?: CompanyReport
                            fromCache?: boolean
                        }
                        if (evt.type === 'heartbeat') continue
                        if (evt.type === 'progress') {
                            progressMsg.value = evt.message ?? ''
                            progressLog.value.push(evt.message ?? '')
                        } else if (evt.type === 'done') {
                            report.value = evt.report ?? null
                            fromCache.value = evt.fromCache ?? false
                            phase.value = 'done'
                            loading.value = false
                            progressMsg.value = ''
                            loadHistory()
                        } else if (evt.type === 'error') {
                            error.value = evt.message ?? '分析失败'
                            phase.value = 'reviewing'
                            loading.value = false
                            progressMsg.value = ''
                        }
                    } catch { /* ignore */ }
                }
            }
        })
        .catch(() => {
            error.value = '网络错误，请检查服务是否启动'
            phase.value = 'reviewing'
            loading.value = false
            progressMsg.value = ''
        })
}

/** 取消审核，回到 idle */
function handleCancelReview() {
    resetState()
    phase.value = 'idle'
    loading.value = false
}

/** 点击历史记录 → 读缓存（原有 GET /api/company/:code 流程） */
function handleSearchFromCache(code: string, name: string) {
    resetState()
    phase.value = 'searching'
    loading.value = true

    const url = `${import.meta.env.BASE_URL}api/company/${code}?name=${encodeURIComponent(name)}&stream=1`
    fetch(url)
        .then(async (res) => {
            if (!res.ok || !res.body) {
                const data = await res.json().catch(() => ({ error: '请求失败' }))
                error.value = data.error ?? '请求失败'
                phase.value = 'idle'
                loading.value = false
                return
            }
            const reader = res.body.getReader()
            const decoder = new TextDecoder()
            let buffer = ''
            while (true) {
                const { value, done } = await reader.read()
                if (done) break
                buffer += decoder.decode(value, { stream: true })
                const lines = buffer.split('\n')
                buffer = lines.pop() ?? ''
                for (const line of lines) {
                    if (!line.startsWith('data: ')) continue
                    try {
                        const evt = JSON.parse(line.slice(6)) as {
                            type: 'progress' | 'done' | 'error' | 'heartbeat'
                            message?: string
                            report?: CompanyReport
                            fromCache?: boolean
                        }
                        if (evt.type === 'heartbeat') continue
                        if (evt.type === 'progress') {
                            progressMsg.value = evt.message ?? ''
                            progressLog.value.push(evt.message ?? '')
                        } else if (evt.type === 'done') {
                            report.value = evt.report ?? null
                            fromCache.value = evt.fromCache ?? false
                            phase.value = 'done'
                            loading.value = false
                            progressMsg.value = ''
                        } else if (evt.type === 'error') {
                            error.value = evt.message ?? '查询失败'
                            phase.value = 'idle'
                            loading.value = false
                            progressMsg.value = ''
                        }
                    } catch { /* ignore */ }
                }
            }
        })
        .catch(() => {
            error.value = '网络错误，请检查服务是否启动'
            phase.value = 'idle'
            loading.value = false
        })
}

function handleRefresh() {
    if (!report.value) return
    const name = report.value.companyInfo?.name ?? pendingName.value
    pendingCode.value = report.value.creditCode
    pendingName.value = name
    handleSearch(report.value.creditCode, name)
}

async function handleDelete(code: string) {
    if (!confirm(`确定删除该企业的缓存报告吗？`)) return
    try {
        await fetch(`${import.meta.env.BASE_URL}api/company/${code}`, { method: 'DELETE' })
        if (report.value?.creditCode === code) {
            resetState()
            phase.value = 'idle'
        }
        await loadHistory()
    } catch {
        error.value = '删除失败，请重试'
    }
}

onMounted(loadHistory)
</script>

<template>
    <div class="app">
        <!-- 顶部标题栏 -->
        <header class="app-header">
            <div class="header-inner">
                <div class="brand">
                    <span class="brand-icon">🏢</span>
                    <div>
                        <h1 class="brand-title">企业信用智能查询</h1>
                        <p class="brand-sub">同时输入企业名称和统一社会信用代码，AI 交叉验证后检索公司信息、风险事件并生成合作评估报告</p>
                    </div>
                </div>
            </div>
        </header>

        <div class="layout">
            <!-- 侧边历史记录 -->
            <aside class="sidebar" v-if="history.length">
                <div class="sidebar-title">📋 查询历史</div>
                <div
                    v-for="item in history"
                    :key="item.creditCode"
                    class="history-item"
                >
                    <div class="history-main" @click="handleSearchFromCache(item.creditCode, item.companyName)">
                        <div class="history-name">{{ item.companyName }}</div>
                        <div class="history-code">{{ item.creditCode }}</div>
                        <div class="history-time">{{ new Date(item.updatedAt).toLocaleDateString('zh-CN') }}</div>
                    </div>
                    <button class="history-delete" title="删除" @click.stop="handleDelete(item.creditCode)">🗑</button>
                </div>
            </aside>

            <!-- 主内容区 -->
            <main class="main-content">
                <!-- 搜索框（searching/analyzing 时禁用） -->
                <SearchInput
                    :loading="phase === 'searching' || phase === 'analyzing'"
                    @search="handleSearch"
                />

                <!-- 阶段：搜索中 / 分析中 → 进度条 -->
                <div v-if="phase === 'searching' || phase === 'analyzing'" class="loading-card">
                    <div class="loading-header">
                        <div class="spinner"></div>
                        <span class="progress-current">{{ progressMsg || (phase === 'searching' ? '搜索中…' : 'AI 分析中…') }}</span>
                    </div>
                    <div v-if="progressLog.length > 1" class="progress-log">
                        <div
                            v-for="(msg, idx) in progressLog.slice(0, -1)"
                            :key="idx"
                            class="progress-log-item"
                        >✓ {{ msg }}</div>
                    </div>
                </div>

                <!-- 阶段：审核搜索结果 -->
                <SearchResultsReview
                    v-else-if="phase === 'reviewing' && pendingCompanyInfo"
                    :results="searchResults"
                    :company-info="pendingCompanyInfo"
                    @confirm="handleConfirmAnalysis"
                    @cancel="handleCancelReview"
                />

                <!-- 错误提示 -->
                <div v-else-if="error" class="error-card">
                    ⚠️ {{ error }}
                </div>

                <!-- 阶段：结果展示 -->
                <template v-else-if="phase === 'done' && report">
                    <!-- 缓存提示 + 操作按钮 -->
                    <div class="cache-notice" :class="fromCache ? 'cached' : 'fresh'">
                        <span>{{ fromCache ? '📦 来自缓存' : '🌐 实时搜索结果' }}</span>
                        <div class="notice-actions">
                            <button class="refresh-btn" :disabled="loading" @click="handleRefresh">🔄 重新搜索</button>
                            <button class="delete-btn" :disabled="loading" @click="handleDelete(report.creditCode)">🗑 删除报告</button>
                        </div>
                    </div>

                    <ReportExport :report="report" />

                    <div v-if="!fromCache && (report.citationCount ?? 0) === 0" class="citation-warning">
                        ⚠️ <strong>数据可靠性提示：</strong>本次未能从真实网页获取引用，以下内容可能来自 AI 训练数据，<strong>请以官方渠道核实</strong>：
                        <a href="https://www.gsxt.gov.cn" target="_blank" rel="noopener">国家企业信用信息公示系统</a>
                        /
                        <a href="https://wenshu.court.gov.cn" target="_blank" rel="noopener">中国裁判文书网</a>
                    </div>
                    <div v-else-if="!fromCache && report.citationCount" class="citation-ok">
                        ✅ 已从 {{ report.citationCount }} 个真实网页引用中提取数据
                    </div>

                    <CompanyProfile :info="report.companyInfo" />
                    <CoopAssessment :assessment="report.assessment" />
                    <RiskTimeline :events="report.events" />
                </template>

                <!-- 空状态 -->
                <div v-else-if="phase === 'idle'" class="empty-state">
                    <div class="empty-icon">🔍</div>
                    <p>输入统一社会信用代码开始查询</p>
                    <p class="empty-sub">系统将自动检索企业基本信息、风险记录，并生成 AI 合作评估报告</p>
                </div>
            </main>
        </div>
    </div>
</template>


<style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
    font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif;
    background: #f1f5f9;
    color: #1e293b;
}
</style>

<style scoped>
.app { min-height: 100vh; display: flex; flex-direction: column; }

.app-header {
    background: linear-gradient(135deg, #1e40af 0%, #1d4ed8 100%);
    color: white;
    padding: 0;
}
.header-inner {
    max-width: 1200px;
    margin: 0 auto;
    padding: 20px 24px;
}
.brand {
    display: flex;
    align-items: center;
    gap: 16px;
}
.brand-icon { font-size: 40px; }
.brand-title { font-size: 22px; font-weight: 700; }
.brand-sub { font-size: 13px; opacity: .8; margin-top: 4px; }

.layout {
    display: flex;
    gap: 24px;
    max-width: 1200px;
    margin: 24px auto;
    padding: 0 24px;
    width: 100%;
    align-items: flex-start;
}

.sidebar {
    width: 220px;
    flex-shrink: 0;
    background: white;
    border-radius: 12px;
    padding: 16px;
    box-shadow: 0 1px 3px rgba(0,0,0,.08);
}
.sidebar-title {
    font-size: 13px;
    font-weight: 700;
    color: #64748b;
    margin-bottom: 12px;
    text-transform: uppercase;
    letter-spacing: .5px;
}
.history-item {
    display: flex;
    align-items: flex-start;
    gap: 4px;
    padding: 8px 6px;
    border-radius: 8px;
    margin-bottom: 4px;
    transition: background .15s;
}
.history-item:hover { background: #f1f5f9; }
.history-main {
    flex: 1;
    min-width: 0;
    cursor: pointer;
}
.history-name {
    font-size: 13px;
    font-weight: 600;
    color: #1e293b;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.history-code {
    font-size: 11px;
    color: #94a3b8;
    font-family: "Courier New", monospace;
    margin-top: 2px;
}
.history-time {
    font-size: 11px;
    color: #cbd5e1;
}

.main-content { flex: 1; min-width: 0; }

.loading-card {
    background: white;
    border-radius: 12px;
    padding: 20px 24px;
    box-shadow: 0 1px 3px rgba(0,0,0,.08);
}
.loading-header {
    display: flex;
    align-items: center;
    gap: 12px;
    color: #1d4ed8;
    font-size: 15px;
    font-weight: 600;
}
.progress-current {
    flex: 1;
}
.progress-log {
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid #f1f5f9;
    display: flex;
    flex-direction: column;
    gap: 6px;
}
.progress-log-item {
    font-size: 12px;
    color: #64748b;
    padding-left: 4px;
}
.spinner {
    width: 20px;
    height: 20px;
    border: 3px solid #e2e8f0;
    border-top-color: #3b82f6;
    border-radius: 50%;
    animation: spin .7s linear infinite;
    flex-shrink: 0;
}
@keyframes spin { to { transform: rotate(360deg); } }

.error-card {
    background: #fef2f2;
    border: 1px solid #fecaca;
    border-radius: 12px;
    padding: 16px 20px;
    color: #991b1b;
    font-size: 14px;
}

.cache-notice {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 16px;
    border-radius: 8px;
    margin-bottom: 16px;
    font-size: 13px;
    font-weight: 600;
}
.cache-notice.cached {
    background: #fefce8;
    color: #854d0e;
}
.cache-notice.fresh {
    background: #f0fdf4;
    color: #166534;
}
.notice-actions {
    display: flex;
    gap: 8px;
}
.refresh-btn {
    font-size: 13px;
    background: white;
    border: 1px solid currentColor;
    border-radius: 6px;
    padding: 4px 12px;
    cursor: pointer;
    color: inherit;
    transition: opacity .15s;
}
.refresh-btn:hover:not(:disabled) { opacity: .7; }
.refresh-btn:disabled { cursor: not-allowed; opacity: .5; }

.delete-btn {
    font-size: 13px;
    background: white;
    border: 1px solid #fca5a5;
    border-radius: 6px;
    padding: 4px 12px;
    cursor: pointer;
    color: #dc2626;
    transition: opacity .15s;
}
.delete-btn:hover:not(:disabled) { background: #fef2f2; }
.delete-btn:disabled { cursor: not-allowed; opacity: .5; }

.history-delete {
    flex-shrink: 0;
    background: none;
    border: none;
    cursor: pointer;
    font-size: 14px;
    padding: 2px 4px;
    border-radius: 4px;
    opacity: 0;
    transition: opacity .15s;
    color: #94a3b8;
}
.history-item:hover .history-delete { opacity: 1; }
.history-delete:hover { color: #dc2626; }

.empty-state {
    text-align: center;
    padding: 80px 24px;
    color: #94a3b8;
}
.empty-icon {
    font-size: 64px;
    margin-bottom: 16px;
}
.empty-state p {
    font-size: 16px;
    color: #64748b;
    margin-bottom: 8px;
}
.empty-sub {
    font-size: 13px !important;
    color: #94a3b8 !important;
}

.citation-warning {
    background: #fff7ed;
    border: 1px solid #fed7aa;
    border-radius: 8px;
    padding: 12px 16px;
    font-size: 13px;
    color: #9a3412;
    margin-bottom: 16px;
    line-height: 1.6;
}
.citation-warning a { color: #1d4ed8; text-decoration: underline; }

.citation-ok {
    background: #f0fdf4;
    border: 1px solid #bbf7d0;
    border-radius: 8px;
    padding: 10px 16px;
    font-size: 13px;
    color: #166534;
    margin-bottom: 16px;
}

@media (max-width: 768px) {
    .layout { flex-direction: column; padding: 0 16px; gap: 16px; }
    .sidebar { width: 100%; }
}
</style>
