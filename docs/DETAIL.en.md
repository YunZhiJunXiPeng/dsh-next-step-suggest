# Next-step suggestions

Turns the "next step" suggestion at the end of each completed answer into a ready-to-send message in the composer: press Enter to send it, or Esc to dismiss it.

## Features

- Recognizes headings such as `## Next steps`, `## 下一步`, `**Next steps**`, `**接下来**`.
- When there is no heading, falls back to a conditional sentence in the last two paragraphs ("If you want…", "If you need…", "如果你想…").
- Auto-fills only when the composer is empty; never overwrites an existing draft. A non-empty draft gets an optional "Fill" entry instead.
- **Esc**: dismiss the filled suggestion with one keystroke; an edited draft is preserved.
- Optional **polish**: rewrites the suggestion into a direct instruction. Off by default, costs tokens, and falls back to the original text on failure or timeout.
- **Actionability filter**: a model first decides whether the candidate is a real next-step action for DSH. Chit-chat like "还有问题告诉我" is silently dropped (nothing filled, no bar). On judge failure the original behaviour is kept. On by default, costs tokens, can be turned off.
- **Manual LLM extraction fallback**: when keyword extraction finds nothing and the user clicks the toolbar icon, a model reads the answer's last paragraph and tries to extract an actionable next step. Off for automatic runs, on by default, costs tokens.
- **Configurable polish model**: use the host's current model (default) or a custom OpenAI-compatible endpoint with your own Base URL, API key and model name, plus a "Test connection" button. For Alibaba Cloud DashScope / MaaS endpoints with Qwen3-series models, the plugin automatically sends `enable_thinking: false` so short requests do not time out while the model is reasoning; other endpoints and models are unaffected.
- **Per-session settings**: a global default plus optional overrides for individual conversations.

## Configuration

Preferences are stored under `localStorage['dsh.next-step-suggest']`:

```json
{
  "global": {
    "enabled": true,
    "mode": "auto",
    "keywords": ["下一步", "Next steps"],
    "maxLength": 1000,
    "patterns": ["如果你想", "If you want"],
    "escDismiss": true,
    "polish": false,
    "judge": true,
    "llmExtract": true,
    "model": { "mode": "host", "baseURL": "", "apiKey": "", "model": "" }
  },
  "sessions": { "<session-id>": { "polish": true } }
}
```

- `enabled`: master switch.
- `mode`: `auto` fills the composer, `hint-only` only shows the suggestion bar.
- `keywords`: heading keywords, case-insensitive; a heading matches when it contains one.
- `maxLength`: suggestion length cap (1–4000), truncated at a sentence boundary.
- `patterns`: conditional triggers used only when no heading exists.
- `escDismiss`: set to `false` to hand Esc back to the host.
- `polish`: set to `true` to rewrite the suggestion before filling.
- `judge`: `true` (default) makes a model check whether the candidate is a real next-step action; non-actions are silently dropped. Judge failures fall back to the original behaviour. Set `false` to disable (costs tokens).
- `llmExtract`: `true` (default) lets a model extract a next step from the last paragraph when keyword extraction finds nothing and the user clicks the toolbar icon. Set `false` to disable (costs tokens).
- `model`: polish model. `mode: "host"` uses the host's current model; `mode: "custom"` uses `baseURL` + `apiKey` + `model` against an OpenAI-compatible `/chat/completions` endpoint. The API key stays local and is masked in the UI.

## Scope

- Global by default. Tick "仅对当前会话生效" in the settings panel to override one conversation.
- Overrides are complete snapshots; the global default keeps applying to every other conversation.

## Compatibility and implementation

- Requires DSH `^0.4.0-rc.2` through the top-level `engines.dsh`. Verified on the 0.4.0-rc.2 desktop app for auto-fill, model judge/polish and Esc dismissal.
- Assistant answers are read from the new `ChatSnapshot.order` / `nodes.get(key)` API. Only settled, non-interrupted `assistant-step` nodes are accepted, using `data.blocks`, `data.turn` and `finalNode.seq`.
