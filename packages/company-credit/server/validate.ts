/**
 * 统一社会信用代码校验
 *
 * 编码规则（18位）：
 * 第1位：登记管理部门代码
 * 第2位：机构类别代码
 * 第3-8位：登记管理机关行政区划码（6位数字）
 * 第9-17位：主体标识码（9位字母+数字，不含 I/O/S/V/Z）
 * 第18位：校验码
 */

const BASE_CHARS = '0123456789ABCDEFGHJKLMNPQRTUWXY'
const WEIGHTS = [1, 3, 9, 27, 19, 26, 16, 17, 20, 29, 25, 13, 8, 24, 10, 30, 28]

/** 计算校验位 */
function calcCheckDigit(code: string): string {
    let sum = 0
    for (let i = 0; i < 17; i++) {
        const idx = BASE_CHARS.indexOf(code[i])
        if (idx === -1) return ''
        sum += idx * WEIGHTS[i]
    }
    const remainder = 31 - (sum % 31)
    return BASE_CHARS[remainder % 31]
}

export interface ValidationResult {
    valid: boolean
    error?: string
}

export function validateCreditCode(code: string): ValidationResult {
    if (!code) return { valid: false, error: '信用代码不能为空' }

    const trimmed = code.trim().toUpperCase()

    if (trimmed.length !== 18) {
        return { valid: false, error: `信用代码必须为18位，当前为${trimmed.length}位` }
    }

    // 只允许数字和特定大写字母
    if (!/^[0-9A-HJ-NP-RT-UW-Y]{18}$/.test(trimmed)) {
        return { valid: false, error: '信用代码包含非法字符（不允许 I、O、S、V、Z）' }
    }

    const expected = calcCheckDigit(trimmed)
    if (!expected) {
        return { valid: false, error: '校验位计算失败，请检查代码格式' }
    }

    if (trimmed[17] !== expected) {
        return {
            valid: false,
            error: `校验位错误（期望 ${expected}，实际 ${trimmed[17]}）`
        }
    }

    return { valid: true }
}

/** 格式化信用代码（转大写并去除空格） */
export function normalizeCreditCode(code: string): string {
    return code.trim().toUpperCase()
}
