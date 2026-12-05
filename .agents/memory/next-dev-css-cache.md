---
name: Next.js preview CSS cache
description: Replit Next.js preview can keep serving stale compiled design tokens from the ignored `.next` cache.
---

When the Replit preview continues showing old colors even though `src/app/globals.css` and the current commit contain the new tokens, clear the ignored `.next` directory and restart the `Start application` workflow. A workflow restart alone may preserve stale generated CSS.

**Why:** The dev server rebuilt the page while its compiled layout stylesheet still contained an older token palette; removing generated `.next` output caused the CSS to rebuild from source.

**How to apply:** Compare the source token values with `.next/static/css/app/layout.css` before editing color classes. If they differ, clear the generated cache and restart first; do not change correct source tokens to compensate for stale output.
