<script lang="ts">
	import { fade } from 'svelte/transition';
	import { store } from './store.svelte';
	import { pop, reducedMotion } from './motion';

	let timeLeft = $state('');

	function close() {
		store.checkinOpen = false;
	}

	function checkin() {
		void store.requestCheckin(timeLeft.trim() || null);
	}

	function todayLocal(): string {
		const d = new Date();
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
	}

	/** check-ins from a previous local day are stale (tab can stay open overnight) */
	const stale = $derived(store.checkin !== null && store.checkin.day !== todayLocal());

	interface Segment {
		text: string;
		bold: boolean;
	}

	/** the only markdown the check-in supports: **bold**. Anything else renders as-is. */
	function renderBold(content: string): Segment[] {
		const parts: Segment[] = [];
		let i = 0;
		for (const m of content.matchAll(/\*\*(.+?)\*\*/gs)) {
			const idx = m.index!;
			if (idx > i) parts.push({ text: content.slice(i, idx), bold: false });
			parts.push({ text: m[1]!, bold: true });
			i = idx + m[0].length;
		}
		if (i < content.length) parts.push({ text: content.slice(i), bold: false });
		return parts;
	}
</script>

<svelte:window onkeydown={(e) => store.checkinOpen && e.key === 'Escape' && close()} />

{#if store.checkinOpen}
	<div
		class="overlay"
		role="presentation"
		transition:fade={{ duration: reducedMotion() ? 0 : 150 }}
		onclick={(e) => e.target === e.currentTarget && close()}
	>
		<div class="editor report-editor" role="dialog" aria-label="Check in" transition:pop>
			<div class="report-meta">Check in</div>
			{#if store.checkin && !stale}
				<div class="report-content">
					{#each renderBold(store.checkin.content) as seg}
						{#if seg.bold}<strong>{seg.text}</strong>{:else}{seg.text}{/if}
					{/each}
				</div>
			{:else if !store.checkinError}
				<div class="report-content report-empty">
					No check-in today yet — ask the board where your day stands.
				</div>
			{/if}
			{#if store.checkinError}
				<div class="report-content report-empty">{store.checkinError}</div>
			{/if}
			<div class="checkin-row">
				<input
					type="text"
					placeholder="time left, e.g. 90m (optional)"
					bind:value={timeLeft}
					onkeydown={(e) => e.key === 'Enter' && !store.checkinBusy && checkin()}
				/>
				<button class="btn" onclick={checkin} disabled={store.checkinBusy}>
					{store.checkinBusy ? 'Checking…' : 'Check in'}
				</button>
			</div>
			<div class="editor-actions">
				<span class="spacer"></span>
				<button class="btn ghost" onclick={close}>Close</button>
			</div>
		</div>
	</div>
{/if}
