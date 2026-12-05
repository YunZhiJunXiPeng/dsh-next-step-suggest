# Next-step suggestions

Turns the "next step" suggestion at the end of each completed answer into a ready-to-send message in the composer: press Enter to send it, or Esc to dismiss it.

## Features

- Recognizes headings such as `## Next steps`, `## 下一步`, `**Next steps**`, `**接下来**`.
- When there is no heading, falls back to a conditional sentence in the last two paragraphs ("If you want…", "If you need…", "如果你想…").
- Auto-fills only when the composer is empty; never overwrites an existing draft. A non-empty draft gets an optional "Fill" entry instead.
- **Esc**: dismiss the filled suggestion with one keystroke; an edited draft is preserved.
- Optional **polish**: rewrites the suggestion into a direct instruction through the current session model. Off by default, costs tokens, and falls back to the original text on failure or timeout.
- **Per-session settings**: a global default plus optional overrides for individual conversations.
- No model calls unless polish is enabled.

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
    "polish": false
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
- `polish`: set to `true` to rewrite the suggestion with the current session model before filling.

## Scope

- Global by default. Tick "仅对当前会话生效" in the settings panel to override one conversation.
- Overrides are complete snapshots; the global default keeps applying to every other conversation.
