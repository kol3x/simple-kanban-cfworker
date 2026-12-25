import type { BoardState, Color, ColumnState, ItemState, Op, Report } from '../../shared/types';

function tempId(): string {
	return `tmp-${crypto.randomUUID().slice(0, 8)}`;
}

function pad(n: number): string {
	return String(n).padStart(2, '0');
}

/** the browser's calendar date for `ts` — done-dates are stamped against this,
 *  never UTC, so check-ins comparing against `localDate` match up */
export function localDateOf(ts: number): string {
	const d = new Date(ts);
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const localToday = (): string => localDateOf(Date.now());

export class BoardStore {
	state = $state<BoardState>({ colors: [], columns: [], items: [] });
	connected = $state(false);
	needsKey = $state(false);
	loadError = $state<string | null>(null);
	/** id of item currently being dragged */
	dragging = $state<string | null>(null);
	/** where the dragged item would land */
	dropTarget = $state<{ columnId: string; index: number } | null>(null);
	editingId = $state<string | null>(null);
	/** columnId while the "new item" editor is open */
	creatingIn = $state<string | null>(null);
	/** board settings modal open (columns + palette) */
	settingsOpen = $state(false);
	/** latest daily report (server-generated, cached per UTC day) */
	report = $state<Report | null>(null);
	/** latest on-demand check-in (overwritten per local day) */
	checkin = $state<Report | null>(null);
	/** daily report modal open */
	reportOpen = $state(false);
	/** check-in modal open */
	checkinOpen = $state(false);
	/** check-in generation in flight / last failure, for the modal */
	checkinBusy = $state(false);
	checkinError = $state<string | null>(null);
	/** daily report regeneration in flight / last failure, for the modal */
	regenerating = $state(false);
	regenError = $state<string | null>(null);
	/** ids of recently created items — cards with these ids play their entrance animation */
	freshIds = $state<Set<string>>(new Set());
	/** color pre-selected for newly created items ('none' = uncolored) */
	defaultColor = $state<Color>(
		typeof localStorage !== 'undefined' ? (localStorage.getItem('kanban.defaultColor') ?? 'none') : 'none'
	);

	/** pick the default color for new items; falls back to 'none' for unknown ids */
	setDefaultColor(id: Color): void {
		if (id !== 'none' && !this.state.colors.some((c) => c.id === id)) id = 'none';
		this.defaultColor = id;
		try {
			localStorage.setItem('kanban.defaultColor', id);
		} catch {
			// storage unavailable — setting just won't persist
		}
	}

	#ws: WebSocket | null = null;
	#retries = 0;
	#key = '';
	#snapshotWaiters: Array<() => void> = [];
	#freshTimers = new Map<string, ReturnType<typeof setTimeout>>();
	/** first board already loaded — snapshots afterwards may introduce new items worth animating */
	#loaded = false;
	/** locally created items awaiting the server's real id, so their entrance is not replayed */
	#pendingCreates: Array<{ columnId: string; title: string; index: number; ts: number }> = [];

	/** flag a card to play its entrance animation, then clear it once done */
	markFresh(id: string): void {
		this.freshIds.add(id);
		const prev = this.#freshTimers.get(id);
		if (prev) clearTimeout(prev);
		this.#freshTimers.set(
			id,
			setTimeout(() => {
				this.#freshTimers.delete(id);
				this.freshIds.delete(id);
			}, 450)
		);
	}

	/** diff a fresh server snapshot against the previous state and animate newly appeared items */
	#applySnapshot(board: BoardState): void {
		const known = new Set(this.state.items.map((i) => i.id));
		const now = Date.now();
		this.#pendingCreates = this.#pendingCreates.filter((p) => now - p.ts < 5000);
		const pending = [...this.#pendingCreates];
		const matched = new Set<object>();
		this.state = board;
		if (!this.#loaded) {
			this.#loaded = true;
			return;
		}
		for (const it of board.items) {
			if (known.has(it.id)) continue;
			// an item we just created locally still animates under its temp id; the
			// snapshot swaps in the real id — replaying the entrance would look like a glitch
			const pi = pending.findIndex(
				(p) => !matched.has(p) && p.columnId === it.columnId && p.title === it.title && p.index === it.position
			);
			if (pi !== -1) {
				const p = pending[pi];
				if (p) matched.add(p);
				continue;
			}
			this.markFresh(it.id);
		}
		this.#pendingCreates = pending.filter((p) => !matched.has(p));
	}

	itemsIn(columnId: string): ItemState[] {
		return this.state.items
			.filter((i) => i.columnId === columnId)
			.sort((a, b) => a.position - b.position);
	}

	/** the order a column's items are shown in — date-grouped columns sort by
		day (newest first, undated at the bottom), then by position within the day */
	displayItems(columnId: string): ItemState[] {
		const col = this.state.columns.find((c) => c.id === columnId);
		const items = this.itemsIn(columnId);
		if (!col?.dateGrouped) return items;
		const key = (i: ItemState) => i.doneDate ?? '';
		return [...items].sort(
			(a, b) =>
				(key(b) < key(a) ? -1 : key(b) > key(a) ? 1 : 0) || a.position - b.position
		);
	}

	columns(): ColumnState[] {
		return [...this.state.columns].sort((a, b) => a.position - b.position);
	}

	item(id: string): ItemState | undefined {
		return this.state.items.find((i) => i.id === id);
	}

	colorHex(id: string): string | undefined {
		return this.state.colors.find((c) => c.id === id)?.hex;
	}

	colorName(id: string): string {
		return this.state.colors.find((c) => c.id === id)?.name ?? id;
	}

	async init(key: string): Promise<boolean> {
		this.#key = key;
		this.loadError = null;
		let res: Response;
		try {
			res = await fetch('/api/board', { headers: { authorization: `Bearer ${key}` } });
		} catch {
			this.loadError = 'Cannot reach the server — is `npm run dev:backend` running?';
			return false;
		}
		if (res.status === 401) {
			this.needsKey = true;
			return false;
		}
		if (!res.ok) {
			this.loadError = `Server error: ${res.status}`;
			return false;
		}
		this.state = await res.json();
		this.#loaded = true; // initial load: don't animate every existing card
		// stored default color may reference a color that no longer exists
		if (this.defaultColor !== 'none' && !this.colorHex(this.defaultColor)) {
			this.setDefaultColor('none');
		}
		this.needsKey = false;
		this.#connect();
		return true;
	}

	/** store a report and auto-open the modal once per UTC day per device */
	#setReport(report: Report | null): void {
		if (report?.kind === 'checkin') {
			this.checkin = report;
			this.checkinBusy = false;
			this.checkinError = null;
			return;
		}
		this.report = report;
		this.regenerating = false;
		if (!report || this.reportOpen) return;
		if (report.day !== new Date().toISOString().slice(0, 10)) return;
		let seen: string | null = null;
		try {
			seen = localStorage.getItem('kanban.reportSeen');
		} catch {
			// storage unavailable — treat as never seen
		}
		if (seen === report.day) return;
		try {
			localStorage.setItem('kanban.reportSeen', report.day);
		} catch {
			// non-fatal: worst case it slides in again on next reload
		}
		this.reportOpen = true;
	}

	/** ask the board for a fresh mid-day check-in; result arrives via WS */
	async requestCheckin(timeLeft: string | null): Promise<void> {
		this.checkinBusy = true;
		this.checkinError = null;
		try {
			const now = new Date();
			const pad = (n: number) => String(n).padStart(2, '0');
			const res = await fetch('/api/checkin', {
				method: 'POST',
				headers: { authorization: `Bearer ${this.#key}`, 'content-type': 'application/json' },
				body: JSON.stringify({
					localDate: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
					timeLeft
				})
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => null)) as { error?: string } | null;
				this.checkinError = data?.error ?? `Server error: ${res.status}`;
				this.checkinBusy = false;
			}
			// success path: the DO broadcasts the check-in over WS, which clears busy
		} catch {
			this.checkinError = 'Cannot reach the server';
			this.checkinBusy = false;
		}
	}

	/** regenerate today's daily rundown from the current board state; result
	 *  arrives via the WS broadcast, which also clears busy */
	async regenerateReport(): Promise<void> {
		this.regenerating = true;
		this.regenError = null;
		try {
			const res = await fetch('/api/report/regenerate', {
				method: 'POST',
				headers: { authorization: `Bearer ${this.#key}` }
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => null)) as { error?: string } | null;
				this.regenError = data?.error ?? `Server error: ${res.status}`;
				this.regenerating = false;
			}
		} catch {
			this.regenError = 'Cannot reach the server';
			this.regenerating = false;
		}
	}

	#connect(): void {
		const proto = location.protocol === 'https:' ? 'wss' : 'ws';
		const ws = new WebSocket(`${proto}://${location.host}/ws?key=${encodeURIComponent(this.#key)}`);
		this.#ws = ws;
		ws.onopen = () => {
			this.connected = true;
			this.#retries = 0;
		};
		ws.onmessage = (e) => {
			const msg = JSON.parse(e.data) as {
				type: string;
				board?: BoardState;
				report?: Report | null;
			};
			if (msg.type === 'snapshot' && msg.board) {
				this.#applySnapshot(msg.board);
				if (msg.report !== undefined) this.#setReport(msg.report);
				for (const w of this.#snapshotWaiters.splice(0)) w();
			} else if (msg.type === 'report' && msg.report) {
				this.#setReport(msg.report);
			}
		};
		ws.onclose = () => {
			this.connected = false;
			this.#ws = null;
			const delay = Math.min(500 * 2 ** this.#retries++, 8000);
			setTimeout(() => this.#connect(), delay);
		};
		ws.onerror = () => ws.close();
	}

	send(op: Op): void {
		this.#applyLocal(op);
		if (this.#ws?.readyState === WebSocket.OPEN) {
			// ops that stamp done-dates need our calendar so the server's "today"
			// matches ours instead of the server's UTC date
			const wire: Op =
				op.type === 'item.create' || op.type === 'item.move' || op.type === 'column.setDateGrouped'
					? { ...op, tzOffset: new Date().getTimezoneOffset() }
					: op;
			this.#ws.send(JSON.stringify(wire));
		}
	}

	/** send an op and resolve once the server's authoritative snapshot arrived */
	sendAsync(op: Op): Promise<void> {
		return new Promise((resolve, reject) => {
			const timeout = setTimeout(() => reject(new Error('timeout waiting for snapshot')), 10_000);
			this.#snapshotWaiters.push(() => {
				clearTimeout(timeout);
				resolve();
			});
			this.send(op);
		});
	}

	#applyLocal(op: Op): void {
		const s = this.state;
		switch (op.type) {
			case 'color.update': {
				const c = s.colors.find((c) => c.id === op.id);
				if (c) {
					if (op.name !== undefined) c.name = op.name;
					if (op.hex !== undefined) c.hex = op.hex;
				}
				return;
			}
			case 'color.create': {
				s.colors.push({ id: op.id ?? tempId(), name: op.name, hex: op.hex });
				return;
			}
			case 'column.create': {
				s.columns.push({
					id: tempId(),
					title: op.title,
					position: s.columns.length,
					collapsed: false,
					dateGrouped: false
				});
				break;
			}
			case 'column.setDateGrouped': {
				const c = s.columns.find((c) => c.id === op.id);
				if (!c) break;
				c.dateGrouped = op.value;
				if (op.value) {
					// stamp undated items with the day they were last touched
					for (const it of this.itemsIn(op.id)) {
						if (it.doneDate === null) {
							it.doneDate = localDateOf(it.updatedAt);
						}
					}
					this.displayItems(op.id).forEach((it, i) => (it.position = i));
				}
				break;
			}
			case 'column.rename': {
				const c = s.columns.find((c) => c.id === op.id);
				if (c) c.title = op.title;
				break;
			}
			case 'column.toggleCollapse': {
				const c = s.columns.find((c) => c.id === op.id);
				if (c) c.collapsed = !c.collapsed;
				break;
			}
			case 'column.delete': {
				const idx = s.columns.findIndex((c) => c.id === op.id);
				if (idx !== -1) {
					s.columns.splice(idx, 1);
					s.columns.forEach((c, i) => (c.position = i));
				}
				s.items = s.items.filter((i) => i.columnId !== op.id);
				break;
			}
			case 'item.create': {
				const col = s.columns.find((c) => c.id === op.columnId);
				if (!col) break;
				const inCol = this.itemsIn(op.columnId);
				const index = Math.min(op.index ?? inCol.length, inCol.length);
				this.#pendingCreates.push({ columnId: op.columnId, title: op.title, index, ts: Date.now() });
				const item: ItemState = {
					id: tempId(),
					columnId: op.columnId,
					position: index,
					title: op.title,
					description: op.description ?? '',
					deadline: op.deadline ?? null,
					doneDate: col.dateGrouped ? localToday() : null,
					color: op.color ?? 'none',
					createdAt: Date.now(),
					updatedAt: Date.now()
				};
				for (const it of inCol) if (it.position >= index) it.position++;
				s.items.push(item);
				this.markFresh(item.id);
				break;
			}
			case 'item.update': {
				const item = s.items.find((i) => i.id === op.id);
				if (!item) break;
				if (op.title !== undefined) item.title = op.title;
				if (op.description !== undefined) item.description = op.description;
				if (op.deadline !== undefined) item.deadline = op.deadline;
				if (op.color !== undefined) item.color = op.color;
				item.updatedAt = Date.now();
				break;
			}
			case 'item.move': {
				const item = s.items.find((i) => i.id === op.id);
				if (!item) break;
				const targetCol = s.columns.find((c) => c.id === op.toColumnId);
				if (targetCol?.dateGrouped) {
					// the item adopts the day of the group it is dropped into: the
					// card above the insertion point wins (at a boundary that means
					// the group it was dropped at the end of); empty column → today.
					// Dragging between groups is how items get re-dated / backfilled.
					const sameCol = item.columnId === op.toColumnId;
					if (!sameCol) {
						const source = this.itemsIn(item.columnId).filter((i) => i.id !== op.id);
						for (let i = item.position + 1; i < source.length + 1; i++) {
							const it = source.find((x) => x.position === i);
							if (it) it.position--;
						}
					}
					item.columnId = op.toColumnId;
					const target = this.displayItems(op.toColumnId).filter((i) => i.id !== op.id);
					const gi = Math.min(Math.max(op.index, 0), target.length);
					const today = localToday();
					item.doneDate = target[gi - 1]?.doneDate ?? today;
					target.splice(gi, 0, item);
					target.forEach((it, i) => (it.position = i));
					break;
				}
				item.doneDate = null;
				const source = this.itemsIn(item.columnId).filter((i) => i.id !== op.id);
				for (let i = item.position + 1; i < source.length + 1; i++) {
					const it = source.find((x) => x.position === i);
					if (it) it.position--;
				}
				item.columnId = op.toColumnId;
				const target = this.itemsIn(op.toColumnId).filter((i) => i.id !== op.id);
				const index = Math.min(op.index, target.length);
				for (const it of target) if (it.position >= index) it.position++;
				item.position = index;
				break;
			}
			case 'item.delete': {
				const idx = s.items.findIndex((i) => i.id === op.id);
				if (idx !== -1) {
					const removed = s.items[idx];
					s.items.splice(idx, 1);
					if (removed) {
						for (const it of this.itemsIn(removed.columnId)) {
							if (it.position > removed.position) it.position--;
						}
					}
				}
				break;
			}
		}
	}
}

export const store = new BoardStore();
