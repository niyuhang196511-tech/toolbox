<script setup lang="ts">
import type { CompanyBasicInfo } from '../types'

defineProps<{
    info: CompanyBasicInfo
}>()

const STATUS_COLOR: Record<string, string> = {
    '存续': '#22c55e',
    '注销': '#94a3b8',
    '吊销': '#ef4444',
    '迁出': '#f59e0b',
    '未知': '#94a3b8'
}
</script>

<template>
    <div class="company-profile">
        <div class="profile-header">
            <div class="company-avatar">🏢</div>
            <div class="company-title">
                <h2 class="company-name">{{ info.name }}</h2>
                <div class="company-code">统一社会信用代码：{{ info.creditCode }}</div>
                <span
                    v-if="info.status"
                    class="status-badge"
                    :style="{ background: STATUS_COLOR[info.status] ?? '#94a3b8' }"
                >{{ info.status }}</span>
            </div>
        </div>

        <div class="info-grid">
            <div v-if="info.legalPerson" class="info-item">
                <div class="info-label">法定代表人</div>
                <div class="info-value">{{ info.legalPerson }}</div>
            </div>
            <div v-if="info.registeredCapital" class="info-item">
                <div class="info-label">注册资本</div>
                <div class="info-value">{{ info.registeredCapital }}</div>
            </div>
            <div v-if="info.establishDate" class="info-item">
                <div class="info-label">成立日期</div>
                <div class="info-value">{{ info.establishDate }}</div>
            </div>
            <div v-if="info.industry" class="info-item">
                <div class="info-label">所属行业</div>
                <div class="info-value">{{ info.industry }}</div>
            </div>
            <div v-if="info.phone" class="info-item">
                <div class="info-label">联系电话</div>
                <div class="info-value">{{ info.phone }}</div>
            </div>
            <div v-if="info.email" class="info-item">
                <div class="info-label">邮箱</div>
                <div class="info-value">{{ info.email }}</div>
            </div>
            <div v-if="info.website" class="info-item">
                <div class="info-label">官网</div>
                <div class="info-value">
                    <a :href="info.website" target="_blank" rel="noopener" class="website-link">{{ info.website }}</a>
                </div>
            </div>
            <div v-if="info.shareholders" class="info-item">
                <div class="info-label">主要股东/实控人</div>
                <div class="info-value">{{ info.shareholders }}</div>
            </div>
            <div v-if="info.branches" class="info-item">
                <div class="info-label">分支机构</div>
                <div class="info-value">{{ info.branches }}</div>
            </div>
            <div v-if="info.address" class="info-item full-width">
                <div class="info-label">注册地址</div>
                <div class="info-value">{{ info.address }}</div>
            </div>
            <div v-if="info.businessScope" class="info-item full-width">
                <div class="info-label">经营范围</div>
                <div class="info-value scope-text">{{ info.businessScope }}</div>
            </div>
        </div>
    </div>
</template>

<style scoped>
.company-profile {
    background: white;
    border-radius: 12px;
    padding: 24px;
    margin-bottom: 20px;
    box-shadow: 0 1px 3px rgba(0,0,0,.08);
}
.profile-header {
    display: flex;
    align-items: flex-start;
    gap: 16px;
    margin-bottom: 20px;
}
.company-avatar {
    font-size: 48px;
    line-height: 1;
    flex-shrink: 0;
}
.company-title {
    flex: 1;
    min-width: 0;
}
.company-name {
    font-size: 22px;
    font-weight: 700;
    color: #1e293b;
    margin-bottom: 6px;
    word-break: break-all;
}
.company-code {
    font-size: 13px;
    color: #64748b;
    font-family: "Courier New", monospace;
    margin-bottom: 8px;
}
.status-badge {
    display: inline-block;
    color: white;
    font-size: 12px;
    padding: 2px 10px;
    border-radius: 999px;
    font-weight: 600;
}
.info-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;
}
.info-item {
    padding: 12px;
    background: #f8fafc;
    border-radius: 8px;
}
.info-item.full-width {
    grid-column: span 2;
}
.info-label {
    font-size: 12px;
    color: #64748b;
    margin-bottom: 4px;
}
.info-value {
    font-size: 14px;
    font-weight: 500;
    color: #1e293b;
}
.website-link {
    color: #2563eb;
    text-decoration: none;
    word-break: break-all;
}
.website-link:hover { text-decoration: underline; }
@media (max-width: 600px) {
    .info-grid { grid-template-columns: 1fr; }
    .info-item.full-width { grid-column: span 1; }
}
</style>
