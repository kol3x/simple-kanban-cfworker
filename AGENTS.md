<!-- repo-memory:begin (generated from .memory/repo.md — do not edit; updated: 2026-12-25T14:14:51.513Z) -->
Rule: commit code first, memory follows — the post-commit hook generates the memory commits.

# Repository Memory

## Project
Single-user, multi-device kanban board on Cloudflare: plain Svelte 5 + Vite SPA (SvelteKit deliberately rejected) + one Worker with a SQLite-backed Durable Object using the Hibernation WebSocket API for live sync. Built for exactly one board. API-key auth (Workers secret; query-param key only on WS handshake). Daily AI report + on-demand check-in via OpenRouter (model `z-ai/glm-5.3`).

## Structure
- `src/worker.ts`: timing-safe auth, HTTP routes, WS upgrade, static assets, cron scheduled handler.
- `src/board-room.ts`: the DO — SQLite tables, op validation, authoritative full-snapshot broadcast after each op (accepted tradeoff at this scale; switch to deltas if it grows).
- `src/shared/`: types + strict validator, report/check-in prompt builders; `serializeBoard` truncates date-grouped "done" columns to the 20 most recent tasks, done lines include their done date.
- `src/app/`: SPA — key gate, optimistic updates reconciled by snapshots, auto-reconnect.

## Feature state
- Columns collapse to vertical rotated titles with a count badge (cap 20); edge-to-edge layout with 1px hairlines; no app header — Settings and Live/Reconnecting status live in the board/column right-click menu; "Show more" pagination past 20 items.
- Cards: background tinted via 25% color-mix of item color (the dial for tint strength); light warm gray (#d8d5cd) cards on dark chrome; WCAG AA verified. Editor opens read-only, click to edit; Esc closes only when unchanged, else in-app unsaved-changes dialog (no browser alerts); right-click Delete; "Done" button moves the task to today's group.
- Drag & drop: live insertion preview (no drop-line), native ghost suppressed, collapsed bars accept drops; drop adopts the day of the card above the insertion point (very top / empty / folded bar → Today).
- Date-grouped columns ("Group by day" in Settings): day headers, newest first; `doneDate` stamped on the client's local calendar via validated `tzOffset` carried on ops; `TZ_OFFSET` env var (minutes, UTC−local; UTC+4 = −240) is the fallback when no client offset — effective next deploy.
- Daily report: cron `0 7 * * 2-6` (Quartz numbering: 2-6 = Mon–Fri; `scheduled()` uses JS getUTCDay() — different numbering, past source of confusion), cached per resolved day, once-per-day auto-show per device (localStorage), reopenable and Regenerate-able (`POST /api/report/regenerate` with force flag; button in modal). Prompt includes a "Today is <date>." line. Check-in: separate modal via board right-click menu, no persistence, lives only in the open tab, stale-after-midnight handled.
- Animations: card entrance + dialog pop transitions, `prefers-reduced-motion` respected. Column collapse animations and sticker columns were built and fully reverted at user request — don't re-propose.

## Workflow & conventions
- Dev: `npm run dev` (Vite proxies /api and /ws) alongside a separately running `wrangler dev`.
- Strict TypeScript + svelte-check; keep typecheck/build/tests green each step (57 tests in workerd as of last count; one pre-existing a11y warning; test helper has a known broadcast-race worked around in tests).
- No screenshots — verification is DOM/geometry-based.
- User wants gradual, logical, independently buildable commits (bisectable history). Standing rule: the assistant never pushes — the user pushes. Work goes on feature/fix branches → PR → main; main tracks origin/main and auto-deploys via Cloudflare git-integration.
- `.memory/` artifacts are gitignored (explicit never-commit note) and must stay untracked.
- Lockfile must install under npm 10.9.2 (CI build image rejects npm-11 lockfiles).
- `workers_dev: false` (custom route required or worker is unreachable), previews disabled, observability enabled; secrets (board API key, OpenRouter key) only as Workers/env secrets.
- Open item: commit author identity visible in public history (flagged in audit, unaddressed). Merged local branches are safe to delete.

## Recent sessions
- Regenerate-report + TZ_OFFSET work committed on new branch `report-regenerate-tz` (off main): `ce1ddf7` "Add manual report regeneration and TZ_OFFSET-configurable report day" (11 files, +151/−29), all 57 tests passing. Nothing pushed; branch not yet PR'd/merged — not safe to delete.
- Session ended with a further commit request; state beyond `ce1ddf7` was not recorded.
<!-- repo-memory:end -->
