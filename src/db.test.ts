import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from './db';

beforeAll(() => {
  Object.defineProperty(globalThis, 'window', { configurable: true, value: globalThis });
});

describe('local notes and reminder storage', () => {
  it('persists records and preserves linked reminders as standalone when a note is removed', async () => {
    const now = Date.now();
    await db.saveNote({ id: 'note-1', title: 'Trip ideas', content: 'Take the train', createdAt: now, updatedAt: now });
    await db.saveReminder({ id: 'reminder-1', title: 'Book tickets', dueAt: now + 3600000, noteId: 'note-1', createdAt: now });
    await db.saveReminder({ id: 'reminder-2', title: 'Water the plants', dueAt: now + 7200000, noteId: null, createdAt: now });

    expect(await db.getNotes()).toMatchObject([{ id: 'note-1', title: 'Trip ideas' }]);
    expect(await db.getReminders()).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'reminder-1', noteId: 'note-1' }),
      expect.objectContaining({ id: 'reminder-2', noteId: null }),
    ]));

    await db.deleteNote('note-1');

    expect(await db.getNotes()).toEqual([]);
    expect(await db.getReminders()).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'reminder-1', title: 'Book tickets', noteId: null }),
      expect.objectContaining({ id: 'reminder-2', noteId: null }),
    ]));
  });
});
