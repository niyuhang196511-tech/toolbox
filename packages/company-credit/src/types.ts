export type EventType = 'positive' | 'negative' | 'neutral'
export type RiskLevel = 'low' | 'medium' | 'high' | 'unknown'

/** 单条搜索结果（与后端 SearchResult 对齐） */
export interface SearchResult {
    title: string
    url: string
    snippet: string
    category?: string
    source?: string
}

export interface CompanyBasicInfo {
    name: string
    creditCode: string
    legalPerson?: string
    registeredCapital?: string
    establishDate?: string
    status?: string
    address?: string
    businessScope?: string
    industry?: string
    phone?: string
    email?: string
    website?: string
    shareholders?: string
    branches?: string
}

export interface RiskEvent {
    date?: string | null
    type: EventType
    title: string
    detail: string
    source?: string | null
}

export interface CoopAssessment {
    riskLevel: RiskLevel
    riskScore: number
    recommended: boolean
    summary: string
    riskPoints: string[]
    highlights: string[]
    suggestion: string
    industryAnalysis?: string
    complianceNotes?: string[]
}

export interface CompanyReport {
    id?: number
    creditCode: string
    companyInfo: CompanyBasicInfo
    events: RiskEvent[]
    assessment: CoopAssessment
    searchProvider: string
    /** 真实网页引用数量（0 表示无真实来源） */
    citationCount?: number
    createdAt: string
    updatedAt: string
}

export interface HistoryItem {
    creditCode: string
    companyName: string
    updatedAt: string
}
