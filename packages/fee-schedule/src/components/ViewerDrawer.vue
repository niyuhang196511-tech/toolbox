<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue'
import type { Consumable, ViewerContext } from '../types'
import { escHtml, hlText } from '../utils'

const props = defineProps<{
    record: Consumable | null
}>()

const emit = defineEmits<{
    (e: 'close'): void
}>()

/* ── Drawer width with drag-to-resize ── */
const STORAGE_KEY = 'viewer-drawer-width'
const MIN_W = 300
const MAX_W = () => Math.floor(window.innerWidth * 0.95)
const DEFAULT_W = 700

const drawerWidth = ref(DEFAULT_W)
const isResizing = ref(false)

onMounted(() => {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) {
        const n = parseInt(saved, 10)
        if (!isNaN(n) && n >= MIN_W) {
            drawerWidth.value = Math.min(n, MAX_W())
        }
    }
})

function onResizeStart(e: MouseEvent | TouchEvent) {
    e.preventDefault()
    isResizing.value = true
    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'col-resize'
}

function onResizeMove(e: MouseEvent | TouchEvent) {
    if (!isResizing.value) return
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX
    const newWidth = Math.max(
        MIN_W,
        Math.min(MAX_W(), window.innerWidth - clientX)
    )
    drawerWidth.value = newWidth
}

function onResizeEnd() {
    if (!isResizing.value) return
    isResizing.value = false
    document.body.style.userSelect = ''
    document.body.style.cursor = ''
    localStorage.setItem(STORAGE_KEY, String(drawerWidth.value))
}

onMounted(() => {
    document.addEventListener('mousemove', onResizeMove)
    document.addEventListener('mouseup', onResizeEnd)
    document.addEventListener('touchmove', onResizeMove, { passive: false })
    document.addEventListener('touchend', onResizeEnd)
})

onUnmounted(() => {
    document.removeEventListener('mousemove', onResizeMove)
    document.removeEventListener('mouseup', onResizeEnd)
    document.removeEventListener('touchmove', onResizeMove)
    document.removeEventListener('touchend', onResizeEnd)
})

/* ── Viewer content ── */
const loading = ref(false)
const ctx = ref<ViewerContext | null>(null)
const error = ref('')

// 列宽数组，动态生成
const colWidths = ref<number[]>([])
let resizingCol = -1
let startX = 0
let startWidth = 0

function onColResizeStart(e: MouseEvent, colIdx: number) {
    e.preventDefault()
    resizingCol = colIdx
    startX = e.clientX
    startWidth = colWidths.value[colIdx] || 120
    document.body.style.cursor = 'col-resize'
    window.addEventListener('mousemove', onColResizeMove)
    window.addEventListener('mouseup', onColResizeEnd)
}
function onColResizeMove(e: MouseEvent) {
    if (resizingCol < 0) return
    const dx = e.clientX - startX
    const newW = Math.max(40, startWidth + dx)
    colWidths.value[resizingCol] = newW
    updateTableColWidths()
}
function onColResizeEnd() {
    resizingCol = -1
    document.body.style.cursor = ''
    window.removeEventListener('mousemove', onColResizeMove)
    window.removeEventListener('mouseup', onColResizeEnd)
}

function updateTableColWidths() {
    // 直接操作DOM更新col宽度
    const table = document.querySelector(
        '.viewer-table'
    ) as HTMLTableElement | null
    if (!table) return
    const colgroup = table.querySelector('colgroup')
    if (!colgroup) return
    Array.from(colgroup.children).forEach((col, i) => {
        ;(col as HTMLTableColElement).style.width = colWidths.value[i] + 'px'
    })
}

watch(
    () => props.record,
    async (rec) => {
        if (!rec) return
        loading.value = true
        ctx.value = null
        error.value = ''
        try {
            const data = await fetch(`${import.meta.env.BASE_URL}api/view/${rec.id}`).then((r) =>
                r.json()
            )
            ctx.value = data
        } catch (err) {
            error.value = (err as Error).message
        } finally {
            loading.value = false
        }
    }
)

/* ── Keyboard close ── */
function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && props.record) emit('close')
}
onMounted(() => document.addEventListener('keydown', onKeydown))
onUnmounted(() => document.removeEventListener('keydown', onKeydown))

/* ── Render helpers ── */
function renderXlsxTable(
    headers: string[],
    rows: { cells: string[]; isTarget?: boolean }[],
    kws: string[]
): string {
    // 初始化列宽
    if (colWidths.value.length !== headers.length) {
        colWidths.value = headers.map(() => 120)
    }
    // colgroup
    const colgroup = headers
        .map((_, i) => `<col style="width:${colWidths.value[i]}px">`)
        .join('')
    // th with resize handle
    const ths = headers
        .map(
            (h, i) =>
                `<th style="position:relative;user-select:none;">${escHtml(h)}<span class="col-resize-handle" data-col="${i}" style="position:absolute;right:0;top:0;width:8px;height:100%;cursor:col-resize;"></span></th>`
        )
        .join('')
    const trs = rows
        .map((row) => {
            const cls = row.isTarget ? ' class="target-row"' : ''
            const tds = row.cells
                .map((c) => `<td>${hlText(c, kws)}</td>`)
                .join('')
            return `<tr${cls}>${tds}</tr>`
        })
        .join('')
    return `<div class="viewer-table-wrap"><table class="viewer-table"><colgroup>${colgroup}</colgroup><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`
}

const bodyHtml = ref('')

watch(ctx, (c) => {
    if (!c) {
        bodyHtml.value = ''
        return
    }
    const kws = c.keywords || []
    if (c.type === 'xlsx' && c.rows) {
        bodyHtml.value = renderXlsxTable(c.headers || [], c.rows, kws)
        // scroll target row into view after next render tick
        setTimeout(() => {
            // 绑定列resize事件
            const table = document.querySelector(
                '.viewer-table'
            ) as HTMLTableElement | null
            if (table) {
                table.querySelectorAll('.col-resize-handle').forEach((el) => {
                    el.removeEventListener(
                        'mousedown',
                        handleColResizeStartProxy
                    )
                    el.addEventListener('mousedown', handleColResizeStartProxy)
                })
            }
            // 更新col宽度
            updateTableColWidths()
            // 滚动目标行
            const tr = document.querySelector(
                '.viewer-body .target-row'
            ) as HTMLElement | null
            tr?.scrollIntoView({ block: 'center', behavior: 'smooth' })
        }, 80)
    } else if (c.textContext) {
        bodyHtml.value = `<div class="viewer-text">${hlText(c.textContext, kws)}</div>`
    } else {
        bodyHtml.value = `<div style="color:var(--text-muted);padding:20px 0">暂无文档内容</div>`
    }
})

// 事件代理函数，供DOM事件调用
function handleColResizeStartProxy(e: Event) {
    const target = e.target as HTMLElement
    const colIdx = Number(target.dataset.col)
    if (!isNaN(colIdx)) {
        onColResizeStart(e as MouseEvent, colIdx)
    }
}
</script>

<template>
    <!-- Backdrop -->
    <div
        class="viewer-backdrop"
        :class="{ open: !!record }"
        @click="emit('close')"
    ></div>

    <!-- Drawer -->
    <div
        class="viewer-drawer"
        :class="{ open: !!record }"
        :style="{ width: drawerWidth + 'px' }"
    >
        <!-- Drag handle -->
        <div
            class="viewer-resize-handle"
            @mousedown="onResizeStart"
            @touchstart.prevent="onResizeStart"
            :class="{ resizing: isResizing }"
            title="拖拽调整宽度"
        ></div>

        <!-- Header -->
        <div class="viewer-header">
            <div class="viewer-title">
                {{ record?.name || record?.source_file || '文档查看器' }}
            </div>
            <button class="viewer-close" @click="emit('close')" title="关闭">
                ✕
            </button>
        </div>

        <!-- Meta -->
        <div class="viewer-meta" v-if="record">
            <span><span class="vm-label">省份</span>{{ record.province }}</span>
            <span
                ><span class="vm-label">文件</span
                >{{ record.source_file }}</span
            >
            <span
                ><span class="vm-label">行号</span
                >{{ record.source_row ?? '—' }}</span
            >
            <span v-if="record.code"
                ><span class="vm-label">编码</span>{{ record.code }}</span
            >
        </div>

        <!-- Body -->
        <div class="viewer-body">
            <div class="viewer-loading" v-if="loading">
                <div class="viewer-spinner"></div>
                <span>加载中...</span>
            </div>
            <div v-else-if="error" style="color: #dc2626; padding: 20px 0">
                加载失败: {{ error }}
            </div>
            <div v-else v-html="bodyHtml"></div>
        </div>

        <!-- Footer -->
        <div class="viewer-footer" v-if="ctx?.fileUrl">
            <a
                class="dl-btn"
                :href="ctx.fileUrl"
                :download="record?.source_file || ''"
                >⬇ 下载原文件</a
            >
        </div>
    </div>
</template>

<style scoped>
.viewer-resize-handle {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 5px;
    cursor: col-resize;
    z-index: 10;
    transition: background var(--trans);
}
.viewer-resize-handle:hover,
.viewer-resize-handle.resizing {
    background: rgba(37, 99, 235, 0.35);
}
/* Widen the hit area without visually changing it */
.viewer-resize-handle::before {
    content: '';
    position: absolute;
    inset: 0 -4px;
}
</style>
<style scoped>
.col-resize-handle {
    background: transparent;
    position: absolute;
    right: 0;
    top: 0;
    width: 8px;
    height: 100%;
    cursor: col-resize;
    z-index: 2;
}
.col-resize-handle:hover {
    background: rgba(37, 99, 235, 0.18);
}
</style>
