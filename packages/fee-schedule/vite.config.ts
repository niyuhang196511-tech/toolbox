import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// Use relative base path so the app works both when accessed directly
// (http://localhost:3001/) and when proxied by the Portal
// (http://portal/tool/fee-schedule/). Absolute paths like '/assets/...'
// would break in one of the two contexts.
export default defineConfig(({ command, mode }) => {
    return {
        base: './',
        plugins: [vue()],
        build: {
            outDir: 'dist',
            emptyOutDir: true
        },
        server: {
            host: '0.0.0.0',
            port: 5174,
            proxy: {
                '/api': {
                    target: 'http://localhost:3001',
                    changeOrigin: true
                },
                '/files': {
                    target: 'http://localhost:3001',
                    changeOrigin: true
                }
            }
        }
    }
})
