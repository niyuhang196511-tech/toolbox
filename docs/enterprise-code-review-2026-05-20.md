# 企业级深度代码审查报告（toolbox）

审查日期：2026-05-20
范围：`packages/company-credit`、`packages/portal`、`packages/fee-schedule`
结论：当前仓库并非典型“销售/企业/产品”CRM，而是工具门户 + 企业信用分析 + 医保耗材检索。`sales`、`product` 业务域未发现落地代码，仅 `company` 能力较完整。

## 1) 项目整体评分（10分制）
- 架构评分：6.8
- 前端质量评分：7.1
- Node 后端质量评分：6.5
- 业务逻辑评分：6.2（`company`较好，`sales/product`缺失）
- 安全评分：5.9
- 性能评分：6.3
- 可维护性评分：6.7

## 2) 高风险问题（摘录）

### HR-01：管理接口缺少鉴权与RBAC
- 位置：`packages/portal/server/index.ts` `/api/tools/*`
- 描述：创建/更新/删除工具接口直接暴露，注释写明“无需身份验证”，任何可访问该服务的用户都可改路由代理目标。
- 风险等级：P0 / Critical
- 影响范围：全局配置、内网横向移动、恶意代理跳转
- 修复建议：接入统一认证中间件（JWT + role claim），对写操作要求 `admin`；增加审计日志。
- 示例代码：
```ts
app.post('/api/tools', requireAuth, requireRole('admin'), validate(createToolSchema), handler)
```

### HR-02：公司分析主流程塞在单文件，职责耦合重
- 位置：`packages/company-credit/server/index.ts`
- 描述：搜索、分析、SSE、缓存、持久化、路由处理集中于单文件，变更风险高且难做单元测试。
- 风险等级：P1 / High
- 影响范围：缺陷定位慢、多人协作冲突、回归风险高
- 修复建议：拆分 `routes/controllers/services/repositories`，并抽离 `flowOrchestrator`。

### HR-03：前端主组件过大且状态机隐式化
- 位置：`packages/company-credit/src/App.vue`
- 描述：`App.vue` 同时承担流程状态、SSE消费、超时控制、错误恢复、历史刷新，超过单组件责任边界。
- 风险等级：P1 / High
- 影响范围：交互边界Bug、维护成本上升
- 修复建议：拆分 `useCompanySearchFlow`、`useAnalyzeFlow`、`useHistory` composables，并引入显式状态机（xstate 或自定义 reducer）。

### HR-04：缺少统一参数校验层与错误模型
- 位置：`packages/portal/server/index.ts`、`packages/company-credit/server/index.ts`
- 描述：参数校验大量内联，返回结构不统一（`{error}`、SSE error event、HTTP code混合）。
- 风险等级：P1 / High
- 影响范围：前后端契约不稳定、调用方兼容复杂
- 修复建议：接入 `zod`/`valibot` + 统一 `AppError` + error middleware。

### HR-05：数据层索引策略薄弱
- 位置：`packages/company-credit/server/db.ts`
- 描述：`company_reports` 仅依赖 `credit_code` 唯一约束，`updated_at`排序高频却无显式索引；后续数据量上来会变慢。
- 风险等级：P1 / High
- 影响范围：列表查询、刷新速度
- 修复建议：新增 `idx_company_reports_updated_at`，并引入归档策略。

## 3) 重构优先级
- P0（立即）
  - 为 `portal` 的工具管理写接口增加鉴权 + 角色权限。
  - 限制代理目标白名单，避免工具配置被利用做开放转发。
- P1（重要）
  - 拆分 `company-credit` 后端单文件流程，建立 Controller/Service/Repo 分层。
  - 前端 `App.vue` 流程解耦为 composables + 明确状态机。
  - 统一 API 错误模型、参数校验和日志字段。
- P2（长期）
  - 增加 e2e/契约测试；引入慢查询观测与性能预算。
  - 补齐 `sales/product` 业务域（目前缺失）。

## 4) 最终优化方案（建议落地）

### 推荐目录结构
```txt
packages/company-credit/
  server/
    app.ts
    routes/
      company.routes.ts
    controllers/
      company.controller.ts
    services/
      company-search.service.ts
      company-analyze.service.ts
      report.service.ts
    repositories/
      company-report.repo.ts
    middleware/
      auth.ts
      error.ts
      validate.ts
    schemas/
      company.schema.ts
```

### 推荐前端模块拆分
- `composables/useCompanySearchFlow.ts`
- `composables/useAnalyzeFlow.ts`
- `composables/useSseChannel.ts`
- `views/CompanyCreditView.vue`（页面容器）
- `components/*` 仅负责展示与事件上抛。

### 推荐 Node 分层结构
- Route：定义协议与中间件挂载
- Controller：参数解析与响应映射
- Service：业务编排（可测试）
- Repository：SQL.js 访问、实体映射

### 推荐 API 规范
- 路径：`/api/v1/company/{creditCode}/search`
- 统一响应：`{ code, message, data, requestId }`
- 统一错误：`{ code: "VALIDATION_ERROR"|"UNAUTHORIZED"|... }`
- SSE 事件：`progress|done|error|heartbeat` 固定 schema。

### 推荐数据库优化
- 新增索引：`updated_at`、必要时 `company_name` 前缀索引（若迁移到 SQLite/PG）。
- 报告内容 JSON 字段可拆“摘要列 + 明细JSON”提高筛选性能。

### 推荐工程化方案
- ESLint：禁止 `any`（仅白名单例外）；CI阻断。
- TSConfig：启用 `noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`。
- Vite：按工具包拆 chunk，分析 bundle（rollup-plugin-visualizer）。
- 测试：
  - 前端：关键流程 e2e（SSE超时/重试）
  - 后端：schema 校验单测 + 服务编排单测 + API 合约测试
- Git：采用 Conventional Commits + PR checklist（安全/性能/回归）。

## 5) sales / company / product 业务结论
- `company`：有完整“搜索→分析→报告”流程，但合同、上传、权限并非该包核心。
- `sales`：未发现可审计代码（建议先提供模块路径后做二次审计）。
- `product`：未发现可审计代码（建议先提供模块路径后做二次审计）。
