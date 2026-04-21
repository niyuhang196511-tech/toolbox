import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
    plugins: [vue()],
    base: './',
    server: {
        host: '0.0.0.0',
        port: 5175,
        proxy: {
            '/api': {
                target: 'http://localhost:3002',
                changeOrigin: true,
                timeout: 0,
                proxyTimeout: 0
            }
        }
    },
    build: {
        outDir: 'dist',
        emptyOutDir: true
    }
})
