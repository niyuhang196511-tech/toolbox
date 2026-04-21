---
name: plan
description: 修复公司搜索功能中的搜索引擎风控拦截问题
---

## Context
公司分析应用目前无法进行搜索，分析代码发现搜索引擎（Google/Bing/Baidu）均触发了风控拦截（如验证码、异常流量提示），导致抓取失败。当前的防自动化策略（主要是修改 `navigator.webdriver`）已不足以绕过目前的风控。需要引入更有效的代理设置或优化浏览器配置。

## Proposed Approach
1. **完善代理配置**: 目前代码中注释掉了代理设置逻辑。鉴于很多商业数据抓取需要代理，应重新启用代理支持，并允许通过系统环境变量动态配置。
2. **优化浏览器配置**: 
    - 引入更完整的浏览器指纹模拟，例如使用真实请求头。
    - 引入更复杂的 User-Agent 轮换机制（可选，视需要而定）。
    - 尝试更自然的模拟操作（如随机滚动、增加更长的随机延迟）。
3. **增加故障诊断**: 目前诊断逻辑被注释或较简单，增加调试级别日志，记录被风控时的完整页面快照（HTML），以便快速定位风控触发点。

## Critical Files
- `packages/company-credit/server/browser.ts`: 实现浏览器启动与搜索逻辑。

## Verification Plan
1. 修改配置：在 `packages/company-credit/server/browser.ts` 的 `getBrowser` 函数中启用代理配置读取，并根据测试环境（如提供一个暂时的代理服务）进行验证。
2. 验证搜索：重新运行搜索任务（例如针对“青岛安枢医疗科技有限公司”的信用搜索），观察日志输出，确保能正常解析搜索引擎结果，不再触发 `BlockedSearchError`。
3. 检查诊断：如果仍然失败，开启 `SEARCH_DIAGNOSTICS=true`，检查生成的 JSON 快照，进一步分析风控拦截机制。
