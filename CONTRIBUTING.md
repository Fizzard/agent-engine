# 贡献指南

感谢你愿意为 Agent Engine 做出贡献！

---

## 如何贡献

### 报告问题

如果你发现了 Bug 或有功能建议：

1. 在 [GitHub Issues](https://github.com/Fizzard/agent-engine/issues) 创建新 Issue
2. 选择合适的标签（bug / feature / question）
3. 详细描述问题或建议
4. 如果是 Bug，提供复现步骤

### 提交代码

1. **Fork 仓库**

```bash
git clone https://github.com/Fizzard/agent-engine.git
cd agent-engine
git remote add fork https://github.com/YOUR_USERNAME/agent-engine.git
```

2. **创建分支**

```bash
git checkout -b feature/your-feature-name
# 或
git checkout -b fix/your-bug-fix
```

3. **开发**

```bash
npm install
npm run dev
```

4. **提交**

```bash
git add .
git commit -m "feat: add your feature description"
git push fork your-branch-name
```

5. **创建 Pull Request**

在 GitHub 上创建 PR，描述你的改动和动机。

---

## 代码规范

### TypeScript

- 使用 TypeScript 严格模式
- 所有函数和类需要有类型标注
- 公共 API 需要 JSDoc 注释

### Git 提交信息

参考 [Conventional Commits](https://www.conventionalcommits.org/)：

```
feat: 新功能
fix: 修复 Bug
docs: 文档更新
style: 代码格式（不影响功能）
refactor: 重构
test: 测试相关
chore: 构建/工具相关
```

示例：
```
feat: add session auto-resume feature
fix: fix executor hang on timeout
docs: update README with new screenshots
```

---

## 开发环境

### 必需

- Node.js >= 18
- npm >= 9

### 运行测试

```bash
# E2E 测试
npm run test

# 或单独运行
node e2e-test.js
node e2e-mcp-test.js
node e2e-sqlite-persistence-test.js
```

### 构建

```bash
# 开发构建
npm run build

# 构建输出在 release/ 目录
```

---

## 模块说明

| 模块 | 路径 | 说明 |
|------|------|------|
| core | packages/agent-engine-core/ | 核心引擎，不可有 Electron 依赖 |
| electron | electron/ | Electron 主进程 |
| ui | src/ | React UI 组件 |

**重要：** packages/agent-engine-core/ 是纯 Node.js 模块，不应引入 Electron 或浏览器 API。

---

## 问题解答

### 提交 PR 后多久会审核？

通常 1-3 天内会有人审核。如果长时间没有响应，可以留言催促。

### 可以提交哪些类型的 PR？

- Bug 修复
- 新功能（建议先开 Issue 讨论）
- 文档改进
- 代码优化/重构

### 如何设置开发环境的 API Key？

在应用内首次引导界面输入，或设置环境变量：

```bash
export LLM_API_KEY=your-api-key
npm run dev
```

---

再次感谢你的贡献！ 🎉
