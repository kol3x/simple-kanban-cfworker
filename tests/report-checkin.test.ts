import { describe, expect, it } from 'vitest';
import { buildCheckinPrompt } from '../src/shared/report';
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

describe('buildCheckinPrompt', () => {
	it('lists tasks completed on the caller\'s local date', () => {
		const items = [
			item({ id: 'a', columnId: 'done', position: 0, title: 'Done today', doneDate: '2025-06-02' }),
			item({ id: 'b', columnId: 'done', position: 1, title: 'Done yesterday', doneDate: '2025-06-01' })
		];
		const b: BoardState = {
			colors: [],
			columns: [column({ id: 'done', position: 0, dateGrouped: true })],
			items
		};
		const text = buildCheckinPrompt(b, { localDate: '2025-06-02' });
		expect(text).toContain('Tasks I completed today: Done today');
		// yesterday's task stays on the board but must not appear in the
		// completed-today line
		expect(text).toMatch(/Tasks I completed today: Done today\n/);
	});

	it('says so when nothing was completed today', () => {
		const text = buildCheckinPrompt({ colors: [], columns: [], items: [] }, { localDate: '2025-06-02' });
		expect(text).toContain('Nothing is marked as done today yet.');
	});
});
