export type ToolType = 'builtin' | 'iframe' | 'redirect' | 'local-service' | 'plugin';

export interface ToolConfig {
  /** builtin / local-service: 生产环境服务端口 */
  port?: number;
  /** builtin / local-service: 开发模式 Vite dev server 端口（可选，默认同 port） */
  devPort?: number;
  /** builtin / local-service: 可选启动命令 */
  startCmd?: string;
  /** iframe / redirect: 目标 URL */
  url?: string;
  /** plugin: Module Federation 入口 URL */
  remoteEntry?: string;
  /** plugin: 模块名 */
  moduleName?: string;
}

export interface ToolEntry {
  id: string;
  name: string;
  description: string;
  icon: string;
  category: string;
  type: ToolType;
  config: ToolConfig;
  /** 允许访问的角色，空数组=所有人 */
  roles: string[];
  enabled: boolean;
  order: number;
  /** 来源：'default'=配置文件  'db'=数据库动态创建 */
  source?: 'default' | 'db';
  /** 服务端计算的 iframe/embed URL，前端直接使用，无需判断端口 */
  iframeUrl?: string;
}
