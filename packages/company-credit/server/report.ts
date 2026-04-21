import type { CompanyReport } from './types.js'

const RISK_LEVEL_LABEL: Record<string, string> = {
    low: '低风险',
    medium: '中等风险',
    high: '高风险',
    unknown: '待评估'
}

const RISK_LEVEL_COLOR: Record<string, string> = {
    low: '#22c55e',
    medium: '#f59e0b',
    high: '#ef4444',
    unknown: '#94a3b8'
}

const EVENT_TYPE_LABEL: Record<string, string> = {
    positive: '正面',
    negative: '负面',
    neutral: '中性'
}

const EVENT_TYPE_COLOR: Record<string, string> = {
    positive: '#22c55e',
    negative: '#ef4444',
    neutral: '#64748b'
}

export function generateHtmlReport(report: CompanyReport): string {
    const { companyInfo: info, events, assessment } = report
    const riskColor = RISK_LEVEL_COLOR[assessment.riskLevel] ?? '#94a3b8'
    const riskLabel = RISK_LEVEL_LABEL[assessment.riskLevel] ?? '待评估'
    const generatedAt = new Date().toLocaleString('zh-CN', {
        timeZone: 'Asia/Shanghai'
    })

    const sortedEvents = [...events].sort((a, b) => {
        if (!a.date) return 1
        if (!b.date) return -1
        return b.date.localeCompare(a.date)
    })

    const eventsHtml = sortedEvents.length
        ? sortedEvents
              .map(
                  (e) => `
            <div class="event-item">
                <div class="event-meta">
                    <span class="event-date">${e.date ?? '日期不详'}</span>
                    <span class="event-type" style="background:${EVENT_TYPE_COLOR[e.type] ?? '#94a3b8'}">
                        ${EVENT_TYPE_LABEL[e.type] ?? e.type}
                    </span>
                    ${e.source ? `<span class="event-source">来源：${e.source}</span>` : ''}
                </div>
                <div class="event-title">${e.title}</div>
                <div class="event-detail">${e.detail}</div>
            </div>`
              )
              .join('')
        : '<p class="no-data">未检索到相关事件记录</p>'

    const riskPointsHtml = assessment.riskPoints.length
        ? assessment.riskPoints.map((p) => `<li>⚠️ ${p}</li>`).join('')
        : '<li>暂无明确风险点</li>'

    const highlightsHtml = assessment.highlights.length
        ? assessment.highlights.map((h) => `<li>✅ ${h}</li>`).join('')
        : '<li>暂无明确优势信息</li>'

    const searchRecordsHtml =
        Array.isArray(report.searchRecords) && report.searchRecords.length
            ? `
            <div class="list-section">
                <h4>🔍 搜索记录</h4>
                <ul>
                    ${report.searchRecords
                        .map(
                            (r: any) => `
                        <li style="font-size:12px; margin-bottom:4px;">
                            <span style="color:#64748b;">[${r.date || ''}]</span>
                            <strong>${r.query || r.title || '无摘要'}</strong>: ${r.resultSummary || r.snippet || ''}
                        </li>
                    `
                        )
                        .join('')}
                </ul>
            </div>
        `
            : ''

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>企业信用报告 — ${info.name}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif;
         background: #f8fafc; color: #1e293b; line-height: 1.6; }
  .page { max-width: 900px; margin: 0 auto; padding: 32px 24px; }
  .report-header { background: linear-gradient(135deg, #1e40af 0%, #1d4ed8 100%);
                   color: white; border-radius: 12px; padding: 32px; margin-bottom: 24px; }
  .report-header h1 { font-size: 24px; margin-bottom: 8px; }
  .report-header .subtitle { opacity: .8; font-size: 14px; }
  .section { background: white; border-radius: 12px; padding: 24px; margin-bottom: 20px;
             box-shadow: 0 1px 3px rgba(0,0,0,.08); }
  .section-title { font-size: 16px; font-weight: 700; color: #1e40af;
                   border-left: 4px solid #1d4ed8; padding-left: 12px; margin-bottom: 16px; }
  .info-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
  .info-item { padding: 12px; background: #f8fafc; border-radius: 8px; }
  .info-label { font-size: 12px; color: #64748b; margin-bottom: 4px; }
  .info-value { font-size: 14px; font-weight: 500; }
  .risk-badge { display: inline-flex; align-items: center; gap: 8px;
                padding: 8px 20px; border-radius: 999px; color: white;
                font-size: 18px; font-weight: 700; margin-bottom: 16px;
                background: ${riskColor}; }
  .risk-score { font-size: 48px; font-weight: 800; color: ${riskColor}; margin-bottom: 8px; }
  .score-label { font-size: 12px; color: #64748b; }
  .assessment-grid { display: grid; grid-template-columns: 1fr 2fr; gap: 24px; align-items: start; }
  .score-box { text-align: center; padding: 24px; background: #f8fafc; border-radius: 12px; }
  .summary { font-size: 15px; line-height: 1.8; color: #334155; margin-bottom: 16px; }
  .list-section { margin-top: 12px; }
  .list-section h4 { font-size: 13px; font-weight: 600; margin-bottom: 8px; color: #475569; }
  .list-section ul { list-style: none; padding: 0; }
  .list-section li { padding: 4px 0; font-size: 14px; }
  .suggestion-box { background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px;
                    padding: 16px; margin-top: 16px; font-size: 14px; color: #1e40af; }
  .event-item { border-bottom: 1px solid #f1f5f9; padding: 16px 0; }
  .event-item:last-child { border-bottom: none; }
  .event-meta { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; flex-wrap: wrap; }
  .event-date { font-size: 13px; color: #64748b; font-weight: 500; }
  .event-type { font-size: 11px; color: white; padding: 2px 8px; border-radius: 999px; }
  .event-source { font-size: 11px; color: #94a3b8; }
  .event-title { font-weight: 600; font-size: 15px; margin-bottom: 4px; }
  .event-detail { font-size: 13px; color: #475569; }
  .no-data { color: #94a3b8; font-size: 14px; text-align: center; padding: 24px; }
  .footer { text-align: center; font-size: 12px; color: #94a3b8; padding: 16px; }
  .recommended-yes { color: #16a34a; font-weight: 700; }
  .recommended-no { color: #dc2626; font-weight: 700; }
  @media print { body { background: white; } .page { padding: 0; } }
</style>
</head>
<body>
<div class="page" id="report-content">

  <!-- 封面头部 -->
  <div class="report-header">
    <h1>📋 企业信用调查报告</h1>
    <div class="subtitle">${info.name}　|　统一社会信用代码：${info.creditCode}</div>
    <div class="subtitle" style="margin-top:8px">报告生成时间：${generatedAt}　|　数据来源：${report.searchProvider}</div>
  </div>

  <!-- 基本信息 -->
  <div class="section">
    <div class="section-title">企业基本信息</div>
    <div class="info-grid">
      <div class="info-item"><div class="info-label">企业全称</div><div class="info-value">${info.name}</div></div>
      <div class="info-item"><div class="info-label">统一社会信用代码</div><div class="info-value">${info.creditCode}</div></div>
      <div class="info-item"><div class="info-label">法定代表人</div><div class="info-value">${info.legalPerson ?? '—'}</div></div>
      <div class="info-item"><div class="info-label">注册资本</div><div class="info-value">${info.registeredCapital ?? '—'}</div></div>
      <div class="info-item"><div class="info-label">成立日期</div><div class="info-value">${info.establishDate ?? '—'}</div></div>
      <div class="info-item"><div class="info-label">经营状态</div><div class="info-value">${info.status ?? '—'}</div></div>
      <div class="info-item" style="grid-column: span 2"><div class="info-label">注册地址</div><div class="info-value">${info.address ?? '—'}</div></div>
      ${info.industry ? `<div class="info-item"><div class="info-label">所属行业</div><div class="info-value">${info.industry}</div></div>` : ''}
      ${info.businessScope ? `<div class="info-item" style="grid-column: span 2"><div class="info-label">经营范围</div><div class="info-value">${info.businessScope}</div></div>` : ''}
    </div>
  </div>

  <!-- 合作评估 -->
  <div class="section">
    <div class="section-title">合作风险评估</div>
    <div class="assessment-grid">
      <div class="score-box">
        <div class="risk-badge">${riskLabel}</div>
        <div class="risk-score">${assessment.riskScore}</div>
        <div class="score-label">风险指数 (0-100)</div>
        <div style="margin-top:12px; font-size:15px">
          合作建议：
          ${
              assessment.recommended
                  ? '<span class="recommended-yes">✅ 建议合作</span>'
                  : '<span class="recommended-no">❌ 不建议合作</span>'
          }
        </div>
      </div>
      <div>
        <p class="summary">${assessment.summary}</p>
        <div class="list-section">
          <h4>⚠️ 风险提示</h4>
          <ul>${riskPointsHtml}</ul>
        </div>
        <div class="list-section" style="margin-top:12px">
          <h4>✅ 企业优势</h4>
          <ul>${highlightsHtml}</ul>
        </div>
        ${searchRecordsHtml}
        <div class="suggestion-box">💡 ${assessment.suggestion}</div>
      </div>
    </div>
  </div>

  <!-- 事件时间线 -->
  <div class="section">
    <div class="section-title">优劣事件时间线（共 ${events.length} 条）</div>
    ${eventsHtml}
  </div>

  <div class="footer">
    本报告由 AI 自动生成，仅供参考，不构成法律意见。请结合国家企业信用信息公示系统等官方渠道核实。
  </div>
</div>
</body>
</html>`
}
