export interface Note {
  id: string;
  title: string;
  content: string;
  createdAt: number;
  updatedAt: number;
}

export interface Reminder {
  id: string;
  title: string;
  dueAt: number;
  noteId: string | null;
  createdAt: number;
  notified?: boolean;
}

const DATABASE = 'daybook-local';
const VERSION = 1;
let connection: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  if (!('indexedDB' in window)) return Promise.reject(new Error('This browser does not support local storage.'));
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE, VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains('notes')) database.createObjectStore('notes', { keyPath: 'id' });
        if (!database.objectStoreNames.contains('reminders')) database.createObjectStore('reminders', { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Could not open local storage.'));
    });
  }
  return connection;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('The request failed.'));
  });
}

async function storeRequest<T>(store: string, mode: IDBTransactionMode, action: (objectStore: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase();
  const transaction = database.transaction(store, mode);
  return requestResult(action(transaction.objectStore(store)));
}

export const db = {
  getNotes: () => storeRequest<Note[]>('notes', 'readonly', (store) => store.getAll()),
  getReminders: () => storeRequest<Reminder[]>('reminders', 'readonly', (store) => store.getAll()),
  saveNote: (note: Note) => storeRequest<IDBValidKey>('notes', 'readwrite', (store) => store.put(note)),
  saveReminder: (reminder: Reminder) => storeRequest<IDBValidKey>('reminders', 'readwrite', (store) => store.put(reminder)),
  deleteReminder: (id: string) => storeRequest<undefined>('reminders', 'readwrite', (store) => store.delete(id)),
  deleteNote: async (id: string) => {
    const database = await openDatabase();
    const transaction = database.transaction(['notes', 'reminders'], 'readwrite');
    transaction.objectStore('notes').delete(id);
    const reminders = await requestResult(transaction.objectStore('reminders').getAll() as IDBRequest<Reminder[]>);
    for (const reminder of reminders) {
      if (reminder.noteId === id) transaction.objectStore('reminders').put({ ...reminder, noteId: null });
    }
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('Could not delete note.'));
      transaction.onabort = () => reject(transaction.error ?? new Error('Could not delete note.'));
    });
  },
};
