<script setup lang="ts">
import type { Tool } from '../types';

const props = defineProps<{ tool: Tool }>();
</script>

<template>
  <div class="frame-wrap">
    <!-- redirect 类型 -->
    <template v-if="tool.type === 'redirect'">
      <div class="redirect-hint">
        <div class="hint-icon">{{ tool.icon }}</div>
        <div class="hint-name">{{ tool.name }}</div>
        <p>此工具将在新标签页中打开。</p>
        <a :href="tool.iframeUrl || tool.config.url" target="_blank" rel="noopener" class="open-btn">
          打开 {{ tool.name }} ↗
        </a>
      </div>
    </template>

    <!-- plugin 类型：占位 -->
    <template v-else-if="tool.type === 'plugin'">
      <div class="redirect-hint">
        <div class="hint-icon">🔌</div>
        <div class="hint-name">{{ tool.name }}</div>
        <p>插件类型工具正在加载…</p>
      </div>
    </template>

    <!-- builtin / local-service / iframe：直接用服务端计算的 iframeUrl -->
    <template v-else-if="tool.iframeUrl">
      <iframe
        :src="tool.iframeUrl"
        :title="tool.name"
        class="tool-iframe"
        allow="fullscreen"
      />
    </template>

    <!-- 无 URL 时的降级提示 -->
    <template v-else>
      <div class="redirect-hint">
        <div class="hint-icon">⚠️</div>
        <div class="hint-name">{{ tool.name }}</div>
        <p>无法获取工具地址，请检查工具配置。</p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.frame-wrap {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.tool-iframe {
  flex: 1;
  width: 100%;
  border: none;
  display: block;
}
.redirect-hint {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  flex: 1; gap: 12px; color: #64748b;
}
.hint-icon { font-size: 3rem; }
.hint-name { font-size: 1.2rem; font-weight: 600; color: #1e293b; }
.open-btn {
  margin-top: 8px; padding: 10px 24px; background: #4f46e5; color: #fff;
  border-radius: 8px; text-decoration: none; font-weight: 500;
  transition: background .15s;
}
.open-btn:hover { background: #4338ca; }
</style>

