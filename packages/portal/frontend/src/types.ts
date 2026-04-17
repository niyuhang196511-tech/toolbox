export type ToolType = 'builtin' | 'iframe' | 'redirect' | 'local-service' | 'plugin';

export interface ToolConfig {
  port?: number;
  /** 开发模式 Vite dev server 端口（未设时回退到 port） */
  devPort?: number;
  startCmd?: string;
  url?: string;
  remoteEntry?: string;
  moduleName?: string;
}

export interface Tool {
  id: string;
  name: string;
  description: string;
  icon: string;
  category: string;
  type: ToolType;
  config: ToolConfig;
  roles: string[];
  enabled: boolean;
  order: number;
  source?: 'default' | 'db';
  /** 服务端计算好的 iframe URL，直接使用 */
  iframeUrl?: string;
}
