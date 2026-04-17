<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToolsStore } from '../stores/tools'
import type { Tool } from '../types'
import NavSidebar from '../components/NavSidebar.vue'
import ToolFrame from '../components/ToolFrame.vue'

const route = useRoute()
const router = useRouter()
const toolsStore = useToolsStore()

const activeTool = ref<Tool | null>(null)

onMounted(async () => {
    await toolsStore.fetchTools()
    selectFromRoute()
})

watch(() => route.params.toolId, selectFromRoute)

function selectFromRoute() {
    const id = route.params.toolId as string | undefined
    if (id && toolsStore.tools.length) {
        activeTool.value =
            toolsStore.tools.find((t) => t.id === id) ??
            toolsStore.tools[0] ??
            null
    } else if (toolsStore.tools.length) {
        activeTool.value = toolsStore.tools[0]
    }
}

function selectTool(tool: Tool) {
    activeTool.value = tool
    router.replace(`/workspace/${tool.id}`)
}
</script>

<template>
    <div class="workspace">
        <NavSidebar
            :tools="toolsStore.tools"
            :activeTool="activeTool"
            @select="selectTool"
        />

        <div class="workspace-content">
            <div v-if="toolsStore.loading" class="center-msg">加载中…</div>
            <div v-else-if="!activeTool" class="center-msg">
                <div style="font-size: 2.5rem; margin-bottom: 10px">🧰</div>
                <div>请从左侧选择一个工具</div>
            </div>
            <ToolFrame v-else :tool="activeTool" />
        </div>
    </div>
</template>

<style scoped>
.workspace {
    display: flex;
    height: 100vh;
    overflow: hidden;
}
.workspace-content {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
}
.workspace-content > * {
    flex: 1;
    min-height: 0;
}
.center-msg {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 100%;
    color: #94a3b8;
    font-size: 1rem;
}
</style>
