<script setup lang="ts">
import { ref } from 'vue'

defineProps<{ loading: boolean }>()

const emit = defineEmits<{
    search: [code: string, name: string]
}>()

const inputCode = ref('')
const inputName = ref('')

function onSearch() {
    const code = inputCode.value.trim().toUpperCase()
    if (!code) return
    emit('search', code, inputName.value.trim())
}

function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter') onSearch()
}

const EXAMPLES = [
    { code: '91110000710923234X', name: '中国石油天然气股份有限公司' },
    { code: '91310000132109672X', name: '上海汽车集团股份有限公司' },
    { code: '91440300MA5G27J217', name: '' }
]
</script>

<template>
    <div class="search-input-wrap">
        <div class="search-grid">
            <!-- 公司名称 -->
            <div class="field-group">
                <label class="field-label">企业名称 <span class="required">*</span></label>
                <div class="input-box">
                    <span class="input-icon">🏢</span>
                    <input
                        v-model="inputName"
                        type="text"
                        placeholder="企业全称，如：XX科技有限公司"
                        class="input-field"
                        :disabled="loading"
                        @keydown="onKeydown"
                    />
                </div>
            </div>

            <!-- 信用代码 -->
            <div class="field-group">
                <label class="field-label">统一社会信用代码 <span class="required">*</span></label>
                <div class="input-box">
                    <span class="input-icon">🔢</span>
                    <input
                        v-model="inputCode"
                        type="text"
                        maxlength="18"
                        placeholder="18位统一社会信用代码"
                        class="input-field code-font"
                        :disabled="loading"
                        @keydown="onKeydown"
                        @input="inputCode = ($event.target as HTMLInputElement).value.toUpperCase()"
                    />
                    <span v-if="inputCode" class="char-count" :class="inputCode.length === 18 ? 'ok' : 'warn'">
                        {{ inputCode.length }}/18
                    </span>
                </div>
            </div>
        </div>

        <!-- 查询按钮 -->
        <button class="search-btn" :disabled="loading || inputCode.trim().length !== 18 || !inputName.trim()" @click="onSearch">
            <span v-if="loading">🔄 查询中…</span>
            <span v-else>🔍 查询企业信息</span>
        </button>

        <!-- 示例 -->
        <div class="examples">
            <span class="examples-label">快速填入示例：</span>
            <button
                v-for="ex in EXAMPLES"
                :key="ex.code"
                class="example-tag"
                :disabled="loading"
                @click="inputCode = ex.code; inputName = ex.name; onSearch()"
            >{{ ex.name || ex.code }}</button>
        </div>
    </div>
</template>

<style scoped>
.search-input-wrap {
    background: white;
    border-radius: 12px;
    padding: 20px;
    box-shadow: 0 1px 3px rgba(0,0,0,.08);
    margin-bottom: 24px;
}

.search-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
    margin-bottom: 16px;
}

@media (max-width: 640px) {
    .search-grid { grid-template-columns: 1fr; }
}

.field-label {
    display: block;
    font-size: 13px;
    font-weight: 600;
    color: #374151;
    margin-bottom: 6px;
}
.optional { font-weight: 400; color: #9ca3af; font-size: 12px; }
.required { color: #ef4444; }

.input-box {
    display: flex;
    align-items: center;
    border: 1.5px solid #e2e8f0;
    border-radius: 8px;
    padding: 8px 10px;
    gap: 8px;
    transition: border-color .2s, box-shadow .2s;
    background: #fafafa;
}
.input-box:focus-within {
    border-color: #3b82f6;
    box-shadow: 0 0 0 3px rgba(59,130,246,.1);
    background: white;
}
.input-icon { font-size: 16px; flex-shrink: 0; }

.input-field {
    flex: 1;
    border: none;
    outline: none;
    font-size: 14px;
    background: transparent;
    color: #1e293b;
    min-width: 0;
}
.input-field::placeholder { color: #94a3b8; }
.code-font { font-family: "Courier New", monospace; letter-spacing: 1px; }

.char-count {
    font-size: 11px;
    font-family: monospace;
    flex-shrink: 0;
    font-weight: 600;
}
.char-count.ok { color: #16a34a; }
.char-count.warn { color: #f59e0b; }

.search-btn {
    width: 100%;
    background: #1d4ed8;
    color: white;
    border: none;
    border-radius: 8px;
    padding: 12px;
    font-size: 15px;
    font-weight: 600;
    cursor: pointer;
    transition: background .15s;
    margin-bottom: 14px;
}
.search-btn:hover:not(:disabled) { background: #1e40af; }
.search-btn:disabled { background: #93c5fd; cursor: not-allowed; }

.examples {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
}
.examples-label { font-size: 12px; color: #94a3b8; }
.example-tag {
    font-size: 12px;
    background: #f1f5f9;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    padding: 3px 10px;
    cursor: pointer;
    color: #475569;
    font-family: inherit;
    transition: background .15s;
}
.example-tag:hover:not(:disabled) {
    background: #dbeafe;
    border-color: #93c5fd;
    color: #1d4ed8;
}
.example-tag:disabled { cursor: not-allowed; opacity: .5; }
</style>

