# dsh-next-step-suggest

A DeepSeek Harness plugin that turns the "next step" suggestion at the end of each completed answer into a ready-to-send message in the composer: press Enter to send it, or Esc to dismiss it.

## Compatibility

- Adapted for DSH `0.4.0-rc.2` (`engines.dsh: ^0.4.0-rc.2`) and verified in the desktop app.
- Reads `assistant-step` nodes through the new `ChatSnapshot.order` + `nodes.get(key)` API instead of the removed `ChatSnapshot.legacy`.

## Features

- Extracts the suggestion from a heading such as `## Next steps` / `## 下一步` / `**接下来**`.
- If no heading exists, falls back to a conditional sentence in the last two paragraphs ("If you want…", "如果你想…").
- Fills the composer only when it is empty; never overwrites your draft. Non-empty drafts get an optional "Fill" entry instead.
- **Esc** dismisses the filled suggestion in one keystroke. Edited drafts are never cleared.
- Optional **polish**: rewrites the suggestion into a direct instruction with the current session model (costs tokens, off by default, falls back to the original text on failure).
- **Per-session settings**: keep a global default and override it for a single conversation.
- Zero model calls unless polish is enabled.

## Install

In DSH Desktop: **Plugins → Add plugin → select this directory**, or install the package by name once published.

## Development

```powershell
node --test        # 105 unit and contract tests
node build.mjs     # rebuild client.js from src/
```

## Configuration

Preferences live in `localStorage['dsh.next-step-suggest']`:

```json
{
  "global": { "enabled": true, "mode": "auto", "polish": false, "escDismiss": true },
  "sessions": { "<session-id>": { "polish": true } }
}
```

See `docs/DETAIL.en.md` for every field.
