# GM WHITE

[English](README.md) | 简体中文

WHITE 的 Gemini 版。纯净、本地优先的 Gemini API 聊天页，由 DS WHITE（基于 DeepSeek 开源 chat-demo）改造而来。无后端，浏览器直接请求 `generativelanguage.googleapis.com`。

## 使用

1. 在 [Google AI Studio](https://aistudio.google.com/apikey) 获取 API Key。
2. 打开网页，在设置中填入 Key，模型列表会自动获取（默认选最新的稳定版 Flash）。
3. 国内网络需开启代理。

## 与 DS WHITE 的区别

- 通过 `src/services/api/client.ts` 中的适配层接入 Gemini 原生 `streamGenerateContent`（SSE），其余界面与逻辑不变。
- 深度思考 → `thinkingConfig`；智能搜索 → `google_search`（来源列在回答末尾）；链接阅读 → `url_context`。
- 附件保存在浏览器本地（IndexedDB），随消息内联发送，不上传到文件服务。
- 设置中可切换模型；语音输入和朗读暂时隐藏。
- Gemini 风格的浅色 / 深色配色（`src/app/gemini.css`）。
- 独立的存储键（`gm-white:*`、IndexedDB `gm-white`），与 DS WHITE 部署在同一个 github.io 下也互不干扰。

## 数据

API Key 与设置存于 localStorage，对话与附件存于 IndexedDB。除了发往 Gemini API 的请求，数据不会离开浏览器。

## 开发

```sh
pnpm install
pnpm dev     # http://localhost:8090
pnpm build   # 输出到 dist/
```

## 许可证

[MIT](LICENSE)。基于 DeepSeek chat-demo（MIT）。
