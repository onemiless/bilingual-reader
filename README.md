# 双语阅读 · Bilingual Reader

macOS 上的 Safari 和 Chrome 网页双语翻译。点击页面内的「翻译」后，译文显示在原文下方。默认自动识别原文并译为简体中文，支持选区翻译和切换语言。

## 安装

1. 在 Mac 上安装 Node.js 24，使用 Node.js 官方安装包或 Homebrew。用 Xcode 打开 `SafariBilingual.xcodeproj`，为应用和扩展选择自己的开发团队，构建并运行 SafariBilingual。两个浏览器共用这个本机应用，翻译时请保持应用运行。
2. **Safari**：在应用里点「打开 Safari 扩展设置」，启用「双语阅读」并允许访问目标网站。
3. **Chrome**：打开 `chrome://extensions`，启用开发者模式，点击「加载已解压的扩展程序」，选择仓库里的 `Extension/Resources` 文件夹。刷新已有网页。

## 供应商

- **OpenAI API**（默认）：在本机应用保存已关联赠送额度的 API 组织的项目密钥。赠送额度用完后可能使用购买余额，详见[官方额度说明](https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions)。
- **ChatGPT**：在本机应用中点「使用 ChatGPT 登录」，按官方授权页面提示允许使用订阅额度。
- **DeepSeek**：在本机应用中填写并保存 DeepSeek API Key，通过 DeepSeek API 账户计费。
- 在网页点「供应商与模型」选择服务。浏览器扩展将待译文字交给本机应用，本机应用再向所选供应商发出请求。密钥及登录凭据保存在用户的 Mac 上。

## 源码和验证

`Extension/Resources` 是两端共享的 Manifest V3 扩展，`App` 是 macOS 应用和本机翻译服务。已安装 Python Playwright 和 Chromium 时，可运行 `python3 test-page.py` 检查页面交互。

ChatGPT 登录使用 OpenAI 的 [Sign in with ChatGPT DevKit](https://github.com/openai/sign-in-with-chatgpt-devkit/tree/0a36fefeb913055c8c7a1a29b63d82b96b2e841a)。随附 SDK 及其依赖的授权见 [SDK 非商业许可](App/SDK/LICENSE) 和 [第三方声明](App/SDK/THIRD_PARTY_NOTICES.md)。
