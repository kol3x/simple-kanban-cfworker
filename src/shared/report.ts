import type { BoardState } from './types';

export const REPORT_SYSTEM_INSTRUCTION =
	'Your client values succinct and direct outputs without extra formatting, warnings, and politeness.';

export const REPORT_POINTS = [
	"A brief rundown of what I'm working on",
	'Advice on what task I should start working on first and why'
];

/** Max tasks serialized from an ever-growing (date-grouped) column. */
const DONE_COLUMN_LIMIT = 20;

/** Flatten the board into plain text the model can read. Date-grouped columns
 *  (the "done" log) are truncated to the most recent DONE_COLUMN_LIMIT tasks —
 *  they grow without bound and old entries just pollute the model's context.
 *  Grouped columns store position in newest-first order, so ascending position
 *  = newest first and the head of the list is the recent end. */
export function serializeBoard(board: BoardState): string {
	const columns = [...board.columns].sort((a, b) => a.position - b.position);
	const out: string[] = [];
	for (const col of columns) {
		let items = board.items
			.filter((i) => i.columnId === col.id)
			.sort((a, b) => a.position - b.position);
		const total = items.length;
		if (col.dateGrouped && total > DONE_COLUMN_LIMIT) {
			items = items.slice(0, DONE_COLUMN_LIMIT);
			out.push(`## ${col.title} (last ${DONE_COLUMN_LIMIT} of ${total}, most recent first)`);
		} else {
			out.push(`## ${col.title}`);
		}
		if (items.length === 0) {
			out.push('(empty)');
			continue;
		}
		for (const it of items) {
			const bits: string[] = [];
			if (it.deadline) bits.push(`deadline ${it.deadline}`);
			// done dates only exist on the date-grouped log; the model needs them
			// to tell "finished this morning" from "finished weeks ago"
			if (col.dateGrouped && it.doneDate) bits.push(`done ${it.doneDate}`);
			out.push(bits.length ? `- ${it.title} (${bits.join(', ')})` : `- ${it.title}`);
			const desc = it.description.trim();
			if (desc) out.push(desc);
		}
	}
	return out.join('\n');
}

export function buildReportPrompt(board: BoardState): string {
	return [
		'Here is the current state of my kanban board:',
		'',
		serializeBoard(board),
		'',
		'Write my daily rundown. Address the following points in order, one after another:',
		...REPORT_POINTS.map((p, i) => `${i + 1}. ${p}`)
	].join('\n');
}
