---
name: Theme color variable format
description: Compatibility requirement for Solo's CSS color variables and consumers.
---

Store semantic color custom properties as complete CSS colors (for example, `hsl(...)`) and map Tailwind theme colors directly to those variables.

**Why:** Existing charts and inline styles read shared colors directly with `var(--chart-1)`, `var(--card)`, and similar references. Raw HSL channels are invalid in those contexts.

**How to apply:** When changing the app's color-token format, preserve direct `var(--token)` usage in chart SVG attributes and inline styles; do not switch to raw HSL channels unless all direct consumers are updated.
