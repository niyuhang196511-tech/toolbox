import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
    // run from packages/portal with --config frontend/vite.config.ts
    // set root to frontend so vite looks for frontend/index.html
    root: 'frontend',
    plugins: [vue()],
    build: {
        outDir: '../dist',
        emptyOutDir: true
    },
    server: {
        host: '0.0.0.0',
        port: 5173,
        proxy: {
            '/api': { target: 'http://localhost:3000', changeOrigin: true },
            '/tool': { target: 'http://localhost:3000', changeOrigin: true }
        }
    }
})
