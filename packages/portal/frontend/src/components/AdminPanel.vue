<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useToolsStore } from '../stores/tools'
import type { Tool } from '../types'

const toolsStore = useToolsStore()
const showForm = ref(false)
const editingTool = ref<Tool | null>(null)
const formError = ref('')
const formLoading = ref(false)

const blankForm = (): Omit<Tool, 'source'> => ({
    id: '',
    name: '',
    description: '',
    icon: '🔧',
    category: '通用',
    type: 'iframe',
    config: {},
    roles: ['user', 'admin'],
    enabled: true,
    order: 99
})
const form = ref(blankForm())

onMounted(() => toolsStore.fetchTools(true))

function openCreate() {
    editingTool.value = null
    form.value = blankForm()
    formError.value = ''
    showForm.value = true
}

function openEdit(tool: Tool) {
    editingTool.value = tool
    form.value = {
        id: tool.id,
        name: tool.name,
        description: tool.description,
        icon: tool.icon,
        category: tool.category,
        type: tool.type,
        config: { ...tool.config },
        roles: [...tool.roles],
        enabled: tool.enabled,
        order: tool.order
    }
    formError.value = ''
    showForm.value = true
}

async function saveForm() {
    formLoading.value = true
    formError.value = ''
    try {
        if (editingTool.value) {
            await toolsStore.updateTool(editingTool.value.id, form.value)
        } else {
            await toolsStore.createTool(form.value)
        }
        showForm.value = false
    } catch (e) {
        formError.value = (e as Error).message
    } finally {
        formLoading.value = false
    }
}

async function deleteTool(tool: Tool) {
    if (!confirm(`确定要删除工具「${tool.name}」吗？`)) return
    try {
        await toolsStore.deleteTool(tool.id)
    } catch (e) {
        alert((e as Error).message)
    }
}

async function toggleEnabled(tool: Tool) {
    await toolsStore.updateTool(tool.id, { enabled: !tool.enabled })
}
</script>

<template>
    <div class="admin-panel">
        <div class="panel-header">
            <h3>🛠 工具管理</h3>
            <button class="btn-primary" @click="openCreate">+ 添加工具</button>
        </div>

        <div v-if="toolsStore.loading" class="loading">加载中…</div>
        <div v-else-if="toolsStore.error" class="error">
            {{ toolsStore.error }}
        </div>

        <table v-else class="admin-table">
            <thead>
                <tr>
                    <th>图标</th>
                    <th>名称</th>
                    <th>类型</th>
                    <th>分类</th>
                    <th>来源</th>
                    <th>状态</th>
                    <th>操作</th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="tool in toolsStore.tools" :key="tool.id">
                    <td>{{ tool.icon }}</td>
                    <td>{{ tool.name }}</td>
                    <td>
                        <span class="tag">{{ tool.type }}</span>
                    </td>
                    <td>{{ tool.category }}</td>
                    <td>
                        <span class="tag" :class="tool.source">{{
                            tool.source ?? 'db'
                        }}</span>
                    </td>
                    <td>
                        <button
                            class="toggle"
                            :class="tool.enabled ? 'on' : 'off'"
                            @click="toggleEnabled(tool)"
                        >
                            {{ tool.enabled ? '启用' : '禁用' }}
                        </button>
                    </td>
                    <td class="actions">
                        <button @click="openEdit(tool)">编辑</button>
                        <button
                            v-if="tool.source !== 'default'"
                            class="danger"
                            @click="deleteTool(tool)"
                        >
                            删除
                        </button>
                    </td>
                </tr>
            </tbody>
        </table>

        <!-- 编辑/新增表单 -->
        <div
            v-if="showForm"
            class="form-backdrop"
            @click.self="showForm = false"
        >
            <div class="form-dialog">
                <h4>{{ editingTool ? '编辑工具' : '添加工具' }}</h4>

                <div class="fields">
                    <label
                        >ID
                        <input
                            v-model="form.id"
                            :disabled="!!editingTool"
                            placeholder="唯一标识（小写字母+横线）"
                    /></label>
                    <label
                        >名称 <input v-model="form.name" placeholder="显示名称"
                    /></label>
                    <label
                        >图标
                        <input v-model="form.icon" placeholder="emoji 或图标"
                    /></label>
                    <label
                        >分类
                        <input
                            v-model="form.category"
                            placeholder="如：医疗数据"
                    /></label>
                    <label
                        >描述 <textarea v-model="form.description" rows="2" />
                    </label>
                    <label
                        >类型
                        <select v-model="form.type">
                            <option value="builtin">builtin（内置包）</option>
                            <option value="iframe">
                                iframe（嵌入外部URL）
                            </option>
                            <option value="redirect">
                                redirect（新标签跳转）
                            </option>
                            <option value="local-service">
                                local-service（本地服务）
                            </option>
                            <option value="plugin">plugin（远程插件）</option>
                        </select>
                    </label>
                    <template
                        v-if="['builtin', 'local-service'].includes(form.type)"
                    >
                        <label
                            >端口
                            <input
                                v-model.number="form.config.port"
                                type="number"
                                placeholder="如：3001"
                        /></label>
                    </template>
                    <template v-if="['iframe', 'redirect'].includes(form.type)">
                        <label
                            >URL
                            <input
                                v-model="form.config.url"
                                placeholder="https://..."
                        /></label>
                    </template>
                    <label
                        >排序 <input v-model.number="form.order" type="number"
                    /></label>
                </div>

                <div v-if="formError" class="error">{{ formError }}</div>

                <div class="form-actions">
                    <button @click="showForm = false">取消</button>
                    <button
                        class="btn-primary save"
                        :disabled="formLoading"
                        @click="saveForm"
                    >
                        {{ formLoading ? '保存中…' : '保存' }}
                    </button>
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped>
.admin-panel {
    padding: 24px;
}
.panel-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 16px;
}
.panel-header h3 {
    font-size: 1.1rem;
}
.btn-primary {
    padding: 8px 16px;
    background: #4f46e5;
    color: #fff;
    border: none;
    border-radius: 8px;
    cursor: pointer;
    font-size: 0.9rem;
}
.btn-primary:hover:not(:disabled) {
    background: #4338ca;
    color: #fff;
}
.loading,
.error {
    color: #64748b;
    padding: 16px;
    text-align: center;
}
.error {
    color: #ef4444;
}
.admin-table {
    width: 100%;
    border-collapse: collapse;
    background: #fff;
    border-radius: 12px;
    overflow: hidden;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.06);
}
th {
    text-align: left;
    padding: 10px 14px;
    background: #f8fafc;
    font-size: 0.78rem;
    color: #64748b;
    border-bottom: 1px solid #e2e8f0;
}
td {
    padding: 10px 14px;
    border-bottom: 1px solid #f1f5f9;
    font-size: 0.88rem;
}
.tag {
    font-size: 0.72rem;
    padding: 2px 8px;
    border-radius: 99px;
    background: #eef2ff;
    color: #4338ca;
}
.tag.default {
    background: #f0fdf4;
    color: #166534;
}
.toggle {
    font-size: 0.75rem;
    padding: 3px 10px;
    border-radius: 99px;
    border: none;
    cursor: pointer;
}
.toggle.on {
    background: #dcfce7;
    color: #166534;
}
.toggle.off {
    background: #fee2e2;
    color: #991b1b;
}
.actions {
    display: flex;
    gap: 6px;
}
.actions button:hover {
    background: #f1f5f9;
    color: #334155;
}
.actions button.danger:hover {
    background: #fee2e2;
    color: #991b1b;
    border-color: #fecaca;
}
.actions button {
    padding: 4px 10px;
    border-radius: 6px;
    border: 1px solid #e2e8f0;
    background: #f8fafc;
    cursor: pointer;
    font-size: 0.82rem;
}
.actions button.danger {
    color: #ef4444;
    border-color: #fecaca;
}
.form-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.4);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 200;
}
.form-dialog {
    background: #fff;
    border-radius: 16px;
    padding: 28px;
    width: 480px;
    max-height: 90vh;
    overflow-y: auto;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.2);
}
.form-dialog h4 {
    font-size: 1rem;
    font-weight: 600;
    margin-bottom: 16px;
}
.fields {
    display: flex;
    flex-direction: column;
    gap: 10px;
}
.fields label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 0.82rem;
    color: #475569;
    font-weight: 500;
}
.fields input,
.fields select,
.fields textarea {
    padding: 8px 10px;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    font-size: 0.9rem;
    outline: none;
    width: 100%;
}
.fields input:focus,
.fields select:focus {
    border-color: #6366f1;
}
.form-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 16px;
}

.form-actions .save {
    color: #000;
}

.form-actions button {
    padding: 8px 16px;
    border-radius: 8px;
    border: 1px solid #e2e8f0;
    background: #f8fafc;
    cursor: pointer;
}
</style>
