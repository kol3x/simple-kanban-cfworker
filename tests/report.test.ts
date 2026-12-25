import { describe, expect, it } from 'vitest';
import { buildReportPrompt, serializeBoard } from '../src/shared/report';
import type { BoardState, ColumnState, ItemState } from '../src/shared/types';

function item(partial: Partial<ItemState> & Pick<ItemState, 'id' | 'columnId' | 'position'>): ItemState {
	return {
		title: partial.id,
		description: '',
		deadline: null,
		doneDate: null,
		color: 'none',
		createdAt: 0,
		updatedAt: 0,
		...partial
	};
}

function column(partial: Partial<ColumnState> & Pick<ColumnState, 'id' | 'position'>): ColumnState {
	return {
		title: partial.id,
		collapsed: false,
		dateGrouped: false,
		...partial
	};
}

function board(columns: ColumnState[], items: ItemState[]): BoardState {
	return { colors: [], columns, items };
}

describe('serializeBoard', () => {
	it('truncates a date-grouped column to the MOST RECENT tasks', () => {
		// grouped columns are newest-first: position 0 = most recent
		const items = Array.from({ length: 25 }, (_, i) =>
			item({
				id: `t${i}`,
				columnId: 'done',
				position: i,
				title: `task ${i}`,
				doneDate: `2025-01-${String(25 - i).padStart(2, '0')}`
			})
		);
		const b = board([column({ id: 'done', position: 0, dateGrouped: true })], items);
		const text = serializeBoard(b);

		expect(text).toContain('(last 20 of 25');
		// recent end (positions 0..19) present, old end (positions 20..24) gone
		expect(text).toContain('task 0');
		expect(text).toContain('task 19');
		expect(text).not.toContain('task 20');
		expect(text).not.toContain('task 24');
		// order is preserved: the newest task appears before the older ones
		expect(text.indexOf('task 0')).toBeLessThan(text.indexOf('task 19'));
	});

	it('does not truncate a short date-grouped column', () => {
		const items = [item({ id: 'a', columnId: 'done', position: 0, title: 'Only one' })];
		const b = board([column({ id: 'done', position: 0, dateGrouped: true })], items);
		const text = serializeBoard(b);
		expect(text).not.toContain('of ');
		expect(text).toContain('- Only one');
	});

	it('includes done dates on date-grouped lines so the model can date completions', () => {
		const items = [
			item({
				id: 'a',
				columnId: 'done',
				position: 0,
				title: 'Fresh',
				doneDate: '2025-06-01'
			}),
			item({
				id: 'b',
				columnId: 'done',
				position: 1,
				title: 'With deadline too',
				deadline: '2025-05-01',
				doneDate: '2025-04-01'
			})
		];
		const b = board([column({ id: 'done', position: 0, dateGrouped: true })], items);
		const text = serializeBoard(b);
		expect(text).toContain('- Fresh (done 2025-06-01)');
		expect(text).toContain('- With deadline too (deadline 2025-05-01, done 2025-04-01)');
	});

	it('omits done dates for non-grouped columns', () => {
		const items = [item({ id: 'a', columnId: 'todo', position: 0, title: 'Pending' })];
		const b = board([column({ id: 'todo', position: 0 })], items);
		expect(serializeBoard(b)).toContain('- Pending');
		expect(serializeBoard(b)).not.toContain('done ');
	});
});

describe('buildReportPrompt', () => {
	it('anchors the model to today when a date is given', () => {
		const b = board([column({ id: 'todo', position: 0 })], [item({ id: 'a', columnId: 'todo', position: 0 })]);
		const text = buildReportPrompt(b, { today: '2025-12-14' });
		expect(text).toContain('Today is 2025-12-14.');
		expect(text).toContain('Here is the current state of my kanban board:');
	});

	it('works without a date context (no Today line)', () => {
		const b = board([column({ id: 'todo', position: 0 })], []);
		const text = buildReportPrompt(b);
		expect(text).not.toContain('Today is');
		expect(text).toContain('Here is the current state of my kanban board:');
	});
});
