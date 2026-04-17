import { createProxyMiddleware } from 'http-proxy-middleware'
import type { Application } from 'express'
import type { ToolEntry } from './types.js'
import { info, warn, error } from './logger.js'

/**
 * 为 builtin / local-service 类型工具注册反向代理路由。
 * 代理路径：/tool/:toolId/* → http://localhost:<port>/*
 * @param targetPort 可选，覆盖 tool.config.port（用于 dev 模式传入 devPort）
 */
export function registerToolProxy(
    app: Application,
    tool: ToolEntry,
    targetPort?: number
): void {
    const port = targetPort ?? tool.config.port
    if (!port) {
        warn(`[Proxy] 工具 "${tool.id}" 缺少 port 配置，跳过代理注册`)
        return
    }

    const mountPath = `/tool/${tool.id}`
    const target = `http://localhost:${port}`

    app.use(
        mountPath,
        createProxyMiddleware({
            target,
            changeOrigin: true,
            pathRewrite: { [`^/tool/${tool.id}`]: '' },
            on: {
                // Remove headers that prevent embedding in an iframe (SAMEORIGIN etc.)
                proxyRes: (proxyRes: any) => {
                    try {
                        if (proxyRes && proxyRes.headers) {
                            delete proxyRes.headers['x-frame-options']
                            delete proxyRes.headers['X-Frame-Options']
                            delete proxyRes.headers['content-security-policy']
                            delete proxyRes.headers['Content-Security-Policy']
                            delete proxyRes.headers[
                                'content-security-policy-report-only'
                            ]
                            delete proxyRes.headers['X-Content-Security-Policy']
                        }
                    } catch (e) {
                        // ignore
                    }
                },
                error: (err: any, _req: any, res: any) => {
                    error(
                        `[Proxy] ${tool.id} 代理错误: ${(err as Error).message}`
                    )
                    if (
                        !('headersSent' in res) ||
                        !(res as { headersSent?: boolean }).headersSent
                    ) {
                        ;(res as import('express').Response)
                            .status(502)
                            .json({
                                error: `工具 "${tool.name}" 服务不可达，请确认服务已启动（端口 ${port}）`
                            })
                    }
                }
            }
        })
    )

    info(`[Proxy] ${tool.name} → ${mountPath} → ${target}`)
}
