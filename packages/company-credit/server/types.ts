/** 企业报告相关类型定义 */

export interface CompanyBasicInfo {
    /** 企业全称 */
    name: string
    /** 统一社会信用代码 */
    creditCode: string
    /** 法定代表人 */
    legalPerson?: string
    /** 注册资本 */
    registeredCapital?: string
    /** 成立日期 */
    establishDate?: string
    /** 经营状态（存续/注销/吊销等） */
    status?: string
    /** 注册地址 */
    address?: string
    /** 经营范围 */
    businessScope?: string
    /** 行业分类 */
    industry?: string
    /** 联系电话 */
    phone?: string
    /** 邮箱 */
    email?: string
    /** 官网地址 */
    website?: string
    /** 主要股东/实控人 */
    shareholders?: string
    /** 分支机构 */
    branches?: string
}

export type EventType = 'positive' | 'negative' | 'neutral'

export interface RiskEvent {
    /** 事件日期（YYYY-MM-DD 或 YYYY-MM） */
    date: string
    /** 事件类型 */
    type: EventType
    /** 事件标题 */
    title: string
    /** 事件详细描述 */
    detail: string
    /** 信息来源 */
    source?: string
}

export type RiskLevel = 'low' | 'medium' | 'high' | 'unknown'

export interface CoopAssessment {
    /** 综合风险等级 */
    riskLevel: RiskLevel
    /** 风险分数 0-100（越高风险越大） */
    riskScore: number
    /** 是否建议合作 */
    recommended: boolean
    /** 评估摘要 */
    summary: string
    /** 风险提示列表 */
    riskPoints: string[]
    /** 优势亮点列表 */
    highlights: string[]
    /** 合作建议 */
    suggestion: string
    /** 行业背景分析 */
    industryAnalysis?: string
    /** 合规注意事项 */
    complianceNotes?: string[]
}

export interface SearchRecord {
    date: string
    query: string
    resultSummary?: string
}

export interface CompanyReport {
    id?: number
    creditCode: string
    companyInfo: CompanyBasicInfo
    events: RiskEvent[]
    assessment: CoopAssessment
    searchProvider: string
    /** 搜索到的真实网页引用数量（0 表示无真实引用，结果可能不准确） */
    citationCount?: number
    /** 搜索记录列表 */
    searchRecords?: SearchRecord[]
    createdAt: string
    updatedAt: string
}

export interface SearchStatus {
    status: 'idle' | 'searching' | 'done' | 'error'
    message?: string
    progress?: string
}
