# 双语阅读 · Bilingual Reader

macOS 上的 Safari 和 Chrome 网页双语翻译。在浏览器顶部「双语阅读」插件弹窗点击「翻译」后，译文显示在原文下方。默认自动识别原文并译为简体中文，支持选区翻译和切换语言。

## 安装

1. **Safari**：用 Xcode 打开 `SafariBilingual.xcodeproj`，为两个目标选择自己的开发团队，构建并安装应用。在 Safari 的扩展设置启用「双语阅读」，允许访问目标网页和所选供应商。
2. **Chrome**：在 `chrome://extensions` 启用开发者模式，点「加载已解压的扩展程序」，选择 `Extension/Resources`，刷新网页。

## 供应商

- **OpenAI API、DeepSeek**：打开插件弹窗的「供应商与模型 → API 密钥」，在扩展设置页输入个人项目密钥。Safari 使用 macOS 钥匙串按浏览器配置保存密钥，Chrome 使用扩展自己的 IndexedDB。设置页只显示保存状态。Safari 首次使用新版时会迁移当前扩展仍可访问的旧记录；若旧版 Mac 应用保存过密钥，可以在扩展设置页选择对应的 `.enc` 文件导入。扩展后台直接访问所选供应商，可退出 Mac 应用。OpenAI 赠送额度用完后可能使用付费余额。
- **ChatGPT 订阅登录**：在 Mac 上安装 Node.js 24，打开双语阅读应用并使用 ChatGPT 登录。这种模式通过本机服务完成授权和翻译，使用期间需保持应用运行。

## 源码和验证

`Extension/Resources` 是两端共享的 Manifest V3 扩展，`App` 是 macOS 应用和本机翻译服务。已安装 Python Playwright 和 Chromium 时，可运行 `python3 test-page.py` 检查页面交互。

ChatGPT 登录使用 OpenAI 的 [Sign in with ChatGPT DevKit](https://github.com/openai/sign-in-with-chatgpt-devkit/tree/0a36fefeb913055c8c7a1a29b63d82b96b2e841a)。随附 SDK 及其依赖的授权见 [SDK 非商业许可](App/SDK/LICENSE) 和 [第三方声明](App/SDK/THIRD_PARTY_NOTICES.md)。
