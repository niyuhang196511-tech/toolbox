<script setup lang="ts">
import { ref } from 'vue'
import type { CompanyReport } from '../types'

const props = defineProps<{
    report: CompanyReport
}>()

const exporting = ref(false)

async function exportPdf() {
    exporting.value = true
    try {
        // 获取服务器生成的 HTML 报告
        const resp = await fetch(`${import.meta.env.BASE_URL}api/company/${props.report.creditCode}/html-report`)
        if (!resp.ok) throw new Error('获取报告失败')
        const html = await resp.text()

        // 在新窗口中打开并触发打印（浏览器支持保存为 PDF）
        const printWindow = window.open('', '_blank')
        if (!printWindow) {
            alert('请允许弹出窗口以导出报告')
            return
        }
        printWindow.document.write(html)
        printWindow.document.close()
        printWindow.onload = () => {
            setTimeout(() => {
                printWindow.print()
            }, 500)
        }
    } catch (err) {
        alert('导出失败：' + (err as Error).message)
    } finally {
        exporting.value = false
    }
}

function viewHtmlReport() {
    window.open(
        `${import.meta.env.BASE_URL}api/company/${props.report.creditCode}/html-report`,
        '_blank'
    )
}
</script>

<template>
    <div class="report-export">
        <div class="export-header">
            <div class="report-meta">
                <span>📄 报告已生成</span>
                <span class="meta-detail">更新时间：{{ new Date(report.updatedAt).toLocaleString('zh-CN') }}</span>
                <span class="meta-detail">数据来源：{{ report.searchProvider }}</span>
            </div>
            <div class="export-actions">
                <button class="btn-secondary" @click="viewHtmlReport">
                    🔗 在线查看
                </button>
                <button class="btn-primary" :disabled="exporting" @click="exportPdf">
                    <span v-if="exporting">⏳ 准备中…</span>
                    <span v-else>📥 导出 PDF</span>
                </button>
            </div>
        </div>
        <p class="hint">💡 点击"导出 PDF"后，在浏览器打印对话框中选择"保存为 PDF"即可。</p>
    </div>
</template>

<style scoped>
.report-export {
    background: linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%);
    border: 1px solid #bfdbfe;
    border-radius: 12px;
    padding: 20px 24px;
    margin-bottom: 20px;
}
.export-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
}
.report-meta {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 15px;
    font-weight: 600;
    color: #1e40af;
    flex-wrap: wrap;
}
.meta-detail {
    font-size: 12px;
    font-weight: 400;
    color: #3b82f6;
}
.export-actions {
    display: flex;
    gap: 10px;
}
.btn-primary,
.btn-secondary {
    padding: 10px 20px;
    border-radius: 8px;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    border: none;
    transition: all .15s;
}
.btn-primary {
    background: #1d4ed8;
    color: white;
}
.btn-primary:hover:not(:disabled) {
    background: #1e40af;
}
.btn-primary:disabled {
    background: #93c5fd;
    cursor: not-allowed;
}
.btn-secondary {
    background: white;
    color: #1d4ed8;
    border: 1.5px solid #93c5fd;
}
.btn-secondary:hover {
    background: #dbeafe;
}
.hint {
    font-size: 12px;
    color: #3b82f6;
    margin-top: 10px;
}
</style>
