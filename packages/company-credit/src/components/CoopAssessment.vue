<script setup lang="ts">
import type { CoopAssessment } from '../types'

defineProps<{
    assessment: CoopAssessment
}>()

const RISK_CONFIG = {
    low:     { label: '低风险',   color: '#22c55e', bg: '#f0fdf4' },
    medium:  { label: '中等风险', color: '#f59e0b', bg: '#fffbeb' },
    high:    { label: '高风险',   color: '#ef4444', bg: '#fef2f2' },
    unknown: { label: '待评估',   color: '#94a3b8', bg: '#f8fafc' }
}
</script>

<template>
    <div class="coop-assessment">
        <div class="section-title">🤝 合作风险评估</div>

        <div class="assessment-layout">
            <!-- 分数卡 -->
            <div
                class="score-card"
                :style="{ background: RISK_CONFIG[assessment.riskLevel]?.bg ?? '#f8fafc' }"
            >
                <div
                    class="risk-label"
                    :style="{ color: RISK_CONFIG[assessment.riskLevel]?.color ?? '#94a3b8' }"
                >{{ RISK_CONFIG[assessment.riskLevel]?.label ?? '待评估' }}</div>
                <div
                    class="risk-score"
                    :style="{ color: RISK_CONFIG[assessment.riskLevel]?.color ?? '#94a3b8' }"
                >{{ assessment.riskScore }}</div>
                <div class="score-sub">风险指数 (0–100)</div>
                <div class="recommend-label">
                    <span v-if="assessment.recommended" class="rec-yes">✅ 建议合作</span>
                    <span v-else class="rec-no">❌ 不建议合作</span>
                </div>
            </div>

            <!-- 详情 -->
            <div class="assessment-detail">
                <p class="summary">{{ assessment.summary }}</p>

                <div v-if="assessment.riskPoints.length" class="list-block risk">
                    <div class="list-title">⚠️ 风险提示</div>
                    <ul>
                        <li v-for="(p, i) in assessment.riskPoints" :key="i">{{ p }}</li>
                    </ul>
                </div>

                <div v-if="assessment.highlights.length" class="list-block highlight">
                    <div class="list-title">✅ 企业优势</div>
                    <ul>
                        <li v-for="(h, i) in assessment.highlights" :key="i">{{ h }}</li>
                    </ul>
                </div>

                <div v-if="assessment.industryAnalysis" class="industry-block">
                    <div class="list-title">🏭 行业背景</div>
                    <p class="industry-text">{{ assessment.industryAnalysis }}</p>
                </div>

                <div v-if="assessment.complianceNotes && assessment.complianceNotes.length" class="list-block compliance">
                    <div class="list-title">📋 合规说明</div>
                    <ul>
                        <li v-for="(n, i) in assessment.complianceNotes" :key="i">{{ n }}</li>
                    </ul>
                </div>

                <div class="suggestion-box">
                    💡 {{ assessment.suggestion }}
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped>
.coop-assessment {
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
}
.assessment-layout {
    display: grid;
    grid-template-columns: 200px 1fr;
    gap: 24px;
    align-items: start;
}
.score-card {
    border-radius: 12px;
    padding: 24px 16px;
    text-align: center;
}
.risk-label {
    font-size: 18px;
    font-weight: 700;
    margin-bottom: 8px;
}
.risk-score {
    font-size: 52px;
    font-weight: 800;
    line-height: 1;
    margin-bottom: 4px;
}
.score-sub {
    font-size: 11px;
    color: #94a3b8;
    margin-bottom: 16px;
}
.recommend-label {
    font-size: 14px;
}
.rec-yes {
    color: #16a34a;
    font-weight: 700;
}
.rec-no {
    color: #dc2626;
    font-weight: 700;
}
.assessment-detail {
    min-width: 0;
}
.summary {
    font-size: 15px;
    line-height: 1.8;
    color: #334155;
    margin-bottom: 16px;
}
.list-block {
    margin-bottom: 14px;
}
.list-title {
    font-size: 13px;
    font-weight: 600;
    color: #475569;
    margin-bottom: 6px;
}
.list-block ul {
    list-style: none;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
}
.list-block li {
    font-size: 14px;
    padding: 4px 8px;
    border-radius: 6px;
}
.list-block.risk li {
    background: #fef2f2;
    color: #991b1b;
}
.list-block.highlight li {
    background: #f0fdf4;
    color: #166534;
}
.list-block.compliance li {
    background: #eff6ff;
    color: #1e40af;
}
.industry-block {
    margin-bottom: 14px;
}
.industry-text {
    font-size: 14px;
    line-height: 1.7;
    color: #475569;
    margin: 0;
    padding: 8px 10px;
    background: #f8fafc;
    border-radius: 6px;
}
.suggestion-box {
    background: #eff6ff;
    border: 1px solid #bfdbfe;
    border-radius: 8px;
    padding: 14px;
    font-size: 14px;
    color: #1e40af;
    line-height: 1.7;
}
@media (max-width: 640px) {
    .assessment-layout { grid-template-columns: 1fr; }
    .score-card { display: flex; align-items: center; gap: 16px; padding: 16px; }
    .risk-score { font-size: 36px; }
}
</style>
