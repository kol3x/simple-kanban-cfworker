---
updated: 2026-12-25T14:14:51.513Z
sessions: 1:8fef2785:0.01
sessions_cost_usd: 0.14
history: 13:0.12999999999999998
history_sessions: pi:01a20a0e-da19-757e-ae7d-5a6f2a16b717:079dd12f9b6a:0.01, pi:01a20a77-abdf-731b-8317-4c578214462e:38fd466b55c3:0.01, pi:01a20aa0-0cd3-731b-8317-4c592c52b8e0:fd74048b90be:0.01, pi:01a20aaf-37cb-731b-8317-4c5a5fab3172:6da9d8b46ace:0.01, pi:01a20ad7-6ab1-731b-8317-4c5d722c5615:f8006512830d:0.01, pi:01a20d4b-5c35-731b-8317-4c5efdb9704a:226b6f76a3bb:0.01, pi:01a21c3a-6ac2-73e9-a2e2-62b8bac10d2e:c3810649e933:0.01, pi:01a236a0-65b7-702f-8d69-7b2a27b8f981:534b491a7654:0.01, pi:01a24012-af1b-702f-8d69-7b2fc36f2cd5:bbee2e35860d:0.01, pi:01a24045-cd07-702f-8d69-7b31353026ac:13ca58bfb3ac:0.01, pi:01a25aa9-3a55-7099-86e8-b9a20bf6a09d:afc7141e1cf9:0.01, pi:01a26453-075b-720a-82ab-0a6bc6aa3b32:f30f44833127:0.01, pi:01a27388-4a50-72a4-b500-5e94a8d8dd50:e1281ea22598:0.01
---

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
