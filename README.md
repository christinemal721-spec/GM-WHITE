# GM WHITE

English | [简体中文](README.zh-CN.md)

WHITE on Gemini. A pure, local-first chat page for the Gemini API, forked from DS WHITE (itself based on DeepSeek's open-source chat-demo). No backend: the browser talks to `generativelanguage.googleapis.com` directly.

## Use

1. Get an API key from [Google AI Studio](https://aistudio.google.com/apikey).
2. Open the site, paste the key in Settings. The model list is fetched automatically (default: the newest stable Flash).
3. In regions where Google is not reachable, a proxy is required.

## What's different from DS WHITE

- Gemini native `streamGenerateContent` (SSE) via a small adapter in `src/services/api/client.ts`; the rest of the app is unchanged.
- Deep thinking → `thinkingConfig`; smart search → `google_search` (sources listed at the end of the answer); link reading → `url_context`.
- Attachments are kept in the browser (IndexedDB) and sent inline; nothing is uploaded to a file service.
- Model picker in Settings. Voice input / read-aloud are hidden (no Gemini equivalent wired in yet).
- Gemini-style light / dark palette (`src/app/gemini.css`).
- Separate storage keys (`gm-white:*`, IndexedDB `gm-white`) so it can live on the same origin as DS WHITE without conflict.

## Data

API key and settings: localStorage. Conversations and attachments: IndexedDB. Nothing leaves your browser except requests to the Gemini API.

## Develop

```sh
pnpm install
pnpm dev     # http://localhost:8090
pnpm build   # → dist/
```

## License

[MIT](LICENSE). Based on DeepSeek chat-demo (MIT).
