<script setup lang="ts">
import type { RiskEvent } from '../types'

defineProps<{
    events: RiskEvent[]
}>()

const TYPE_CONFIG = {
    positive: { label: '正面', color: '#22c55e', bg: '#f0fdf4', border: '#bbf7d0' },
    negative: { label: '负面', color: '#ef4444', bg: '#fef2f2', border: '#fecaca' },
    neutral:  { label: '中性', color: '#64748b', bg: '#f8fafc', border: '#e2e8f0' }
}
</script>

<template>
    <div class="risk-timeline">
        <div class="section-title">
            <span>📅 优劣事件时间线</span>
            <span class="count-badge">{{ events.length }} 条</span>
        </div>

        <div v-if="events.length === 0" class="empty">
            未检索到相关事件记录
        </div>

        <div v-else class="timeline">
            <div
                v-for="(event, idx) in events"
                :key="idx"
                class="timeline-item"
                :style="{
                    background: TYPE_CONFIG[event.type]?.bg ?? '#f8fafc',
                    borderColor: TYPE_CONFIG[event.type]?.border ?? '#e2e8f0'
                }"
            >
                <div class="item-header">
                    <div class="item-date">{{ event.date ?? '日期不详' }}</div>
                    <span
                        class="type-badge"
                        :style="{ background: TYPE_CONFIG[event.type]?.color ?? '#94a3b8' }"
                    >{{ TYPE_CONFIG[event.type]?.label ?? event.type }}</span>
                    <span v-if="event.source" class="item-source">{{ event.source }}</span>
                </div>
                <div class="item-title">{{ event.title }}</div>
                <div class="item-detail">{{ event.detail }}</div>
            </div>
        </div>
    </div>
</template>

<style scoped>
.risk-timeline {
    background: white;
    border-radius: 12px;
    padding: 24px;
    margin-bottom: 20px;
    box-shadow: 0 1px 3px rgba(0,0,0,.08);
}
.section-title {
    font-size: 16px;
    font-weight: 700;
    color: #1e40af;
    border-left: 4px solid #1d4ed8;
    padding-left: 12px;
    margin-bottom: 20px;
    display: flex;
    align-items: center;
    gap: 8px;
}
.count-badge {
    font-size: 12px;
    background: #dbeafe;
    color: #1d4ed8;
    padding: 2px 8px;
    border-radius: 999px;
    font-weight: 600;
}
.empty {
    text-align: center;
    color: #94a3b8;
    padding: 32px;
    font-size: 14px;
}
.timeline {
    display: flex;
    flex-direction: column;
    gap: 12px;
}
.timeline-item {
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    padding: 16px;
}
.item-header {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
    flex-wrap: wrap;
}
.item-date {
    font-size: 13px;
    font-weight: 600;
    color: #64748b;
}
.type-badge {
    font-size: 11px;
    color: white;
    padding: 2px 8px;
    border-radius: 999px;
}
.item-source {
    font-size: 11px;
    color: #94a3b8;
    margin-left: auto;
}
.item-title {
    font-weight: 600;
    font-size: 15px;
    color: #1e293b;
    margin-bottom: 6px;
}
.item-detail {
    font-size: 13px;
    color: #475569;
    line-height: 1.6;
}
</style>
