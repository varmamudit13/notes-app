import { db, type Note, type Reminder } from './db';
import { adminGateAccepts } from './auth/admin-gate';
import { entraConfigured, getEntraAuthorizationUrl, initializeEntra, signInWithEntra, signOutFromEntra } from './auth/entra';
import './style.css';

type View = 'notes' | 'reminders';
type AuthState = 'signed-out' | 'admin' | 'entra';
const app = document.querySelector<HTMLDivElement>('#app') ?? document.body.appendChild(document.createElement('div'));
app.id = 'app';
let notes: Note[] = [];
let reminders: Reminder[] = [];
let view: View = 'notes';
let selectedNoteId: string | null = null;
let authState: AuthState = 'signed-out';
let entraUserName = '';
const alerted = new Set<string>();

const icon = (name: string) => {
  const paths: Record<string, string> = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
    arrow: '<path d="M5 12h14m-7-7 7 7-7 7"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    trash: '<path d="M3 6h18m-2 0-1 14H6L5 6m4 0V4h6v2m-5 4v6m4-6v6"/>',
    edit: '<path d="m15 5 4 4M4 20l4-.8L19 8a2.8 2.8 0 0 0-4-4L4 15z"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] ?? ''}</svg>`;
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

function dateLabel(timestamp: number, options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }): string {
  return new Intl.DateTimeFormat(undefined, options).format(timestamp);
}

function initials(title: string): string {
  return title.trim().slice(0, 1).toUpperCase() || 'N';
}

function render(): void {
  if (authState === 'signed-out') {
    renderSignIn();
    return;
  }
  const selected = notes.find((note) => note.id === selectedNoteId);
  const activeCount = reminders.filter((reminder) => reminder.dueAt > Date.now()).length;
  app.innerHTML = `
    <aside class="sidebar">
      <a class="brand" href="#" aria-label="Daybook home"><span class="brand-mark">d.</span><span>daybook<span class="brand-period">.</span></span></a>
      <div class="workspace-label">YOUR WORKSPACE</div>
      <nav class="navigation" aria-label="Main navigation">
        <button class="nav-item ${view === 'notes' ? 'active' : ''}" data-view="notes">${icon('grid')}<span>All notes</span><span class="nav-count">${notes.length}</span></button>
        <button class="nav-item ${view === 'reminders' ? 'active' : ''}" data-view="reminders">${icon('clock')}<span>Reminders</span><span class="nav-count">${activeCount}</span></button>
      </nav>
      <div class="sidebar-bottom">
        <div class="local-badge"><span class="local-dot"></span><span>Stored on this device</span></div>
        <p>This is a UI gate for demo access; your notes remain stored on this device.</p>
        <button class="text-button sign-out-button" data-action="sign-out">Sign out</button>
      </div>
    </aside>
    <main class="main-area">
      <header class="topbar"><div class="breadcrumb">My workspace <span>/</span> <strong>${view === 'notes' ? (selected ? 'Note' : 'All notes') : 'Reminders'}</strong></div><div class="topbar-right"><span class="today-label">${dateLabel(Date.now(), { weekday: 'short', month: 'short', day: 'numeric' })}</span><span class="avatar">${initials(authState === 'admin' ? 'Admin' : entraUserName || 'Entra')}</span></div></header>
      <div class="page-content">
        ${view === 'notes' ? (selected ? renderNoteDetail(selected) : renderNotes()) : renderReminders()}
      </div>
    </main>
    <dialog id="editor-dialog" class="editor-dialog"></dialog>
    <div id="toast-region" class="toast-region" aria-live="assertive" aria-atomic="true"></div>
  `;
  bindEvents();
}

function renderSignIn(): void {
  app.innerHTML = `<main class="sign-in-shell"><section class="sign-in-card"><div class="brand sign-in-brand"><span class="brand-mark">d.</span><span>daybook<span class="brand-period">.</span></span></div><h1>Sign in</h1><p>Use your Microsoft work or school account, or the demo admin login.</p><form id="sign-in-form" class="sign-in-form"><label><span>Username</span><input name="username" autocomplete="username" placeholder="admin" required></label><label><span>Password</span><input name="password" type="password" autocomplete="current-password" placeholder="Enter your password" required></label><div class="sign-in-actions"><button class="primary-button" type="submit">Sign in</button><a class="secondary-button" href="${getEntraAuthorizationUrl()}" data-action="entra-sign-in">${entraConfigured ? 'Sign in with Microsoft' : 'Sign in with Microsoft (configure first)'}</a></div></form><p class="auth-disclaimer">This demo gate only controls app access; notes remain stored on this device and are not protected by sign-in.</p></section></main><div id="toast-region" class="toast-region" aria-live="assertive" aria-atomic="true"></div>`;
  app.querySelector<HTMLFormElement>('#sign-in-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    if (adminGateAccepts({ username: String(form.get('username') ?? ''), password: String(form.get('password') ?? '') })) {
      authState = 'admin';
      toast('Signed in as admin.');
      render();
      return;
    }
    toast('Invalid username or password.');
  });
  app.querySelector<HTMLAnchorElement>('[data-action="entra-sign-in"]')?.addEventListener('click', async (event) => {
    event.preventDefault();
    try {
      await signInWithEntra();
    } catch (error) {
      showError(error);
    }
  });
}

function renderNotes(): string {
  const sorted = [...notes].sort((a, b) => b.updatedAt - a.updatedAt);
  return `<div class="page-heading"><div><div class="eyebrow">A PLACE FOR YOUR THOUGHTS</div><h1>Your notes<span class="heading-dot">.</span></h1><p class="page-subtitle">Keep the little things, and the big ones too.</p></div><button class="primary-button" data-action="new-note">${icon('plus')}<span>New note</span></button></div>
    <div class="notes-toolbar"><span class="section-caption">RECENT NOTES <span class="caption-count">${notes.length}</span></span><label class="search-box">${icon('search')}<input id="note-search" type="search" placeholder="Search your notes" aria-label="Search your notes"></label></div>
    <div class="notes-grid" id="notes-grid">${sorted.length ? sorted.map(noteCard).join('') : `<div class="empty-state"><div class="empty-icon">${icon('edit')}</div><h2>A fresh page</h2><p>Your ideas deserve a place to land. Create your first note and get started.</p><button class="primary-button" data-action="new-note">${icon('plus')}<span>Create a note</span></button></div>`}</div>`;
}

function noteCard(note: Note): string {
  const reminderCount = reminders.filter((reminder) => reminder.noteId === note.id).length;
  const preview = note.content.trim().slice(0, 145) || 'A blank page, ready for your thoughts…';
  return `<article class="note-card" data-note-card="${escapeHtml(note.id)}"><button class="card-open" data-action="open-note" data-id="${escapeHtml(note.id)}" aria-label="Open ${escapeHtml(note.title || 'Untitled note')}"><div class="note-card-top"><span class="note-date">${dateLabel(note.updatedAt)}</span><span class="card-arrow">${icon('arrow')}</span></div><h2>${escapeHtml(note.title || 'Untitled note')}</h2><p class="note-preview">${escapeHtml(preview)}</p><span class="note-card-footer">${reminderCount ? `${icon('bell')} ${reminderCount} ${reminderCount === 1 ? 'reminder' : 'reminders'}` : 'NOTE'}</span></button></article>`;
}

function renderNoteDetail(note: Note): string {
  const linked = reminders.filter((reminder) => reminder.noteId === note.id).sort((a, b) => a.dueAt - b.dueAt);
  return `<div class="detail-back-row"><button class="text-button" data-action="back-notes">${icon('back')} All notes</button></div>
    <article class="note-detail"><div class="detail-meta"><span class="eyebrow">NOTE</span><span>Updated ${dateLabel(note.updatedAt, { month: 'long', day: 'numeric', year: 'numeric' })}</span></div><h1>${escapeHtml(note.title || 'Untitled note')}</h1><div class="detail-content">${escapeHtml(note.content) || '<span class="muted-copy">No content yet.</span>'}</div><div class="detail-actions"><button class="secondary-button" data-action="edit-note" data-id="${escapeHtml(note.id)}">${icon('edit')} Edit note</button><button class="secondary-button" data-action="new-reminder" data-note-id="${escapeHtml(note.id)}">${icon('plus')} Add reminder</button><button class="icon-button danger" data-action="delete-note" data-id="${escapeHtml(note.id)}" aria-label="Delete note">${icon('trash')}</button></div>
      <section class="linked-reminders"><div class="section-title-row"><div><div class="eyebrow">CONNECTED</div><h2>Reminders</h2></div><span class="caption-count">${linked.length}</span></div>${linked.length ? `<div class="linked-list">${linked.map((reminder) => `<button class="linked-reminder" data-action="edit-reminder" data-id="${escapeHtml(reminder.id)}"><span class="linked-bell">${icon('bell')}</span><span><strong>${escapeHtml(reminder.title)}</strong><small>${dateLabel(reminder.dueAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</small></span><span class="card-arrow">${icon('arrow')}</span></button>`).join('')}</div>` : '<p class="empty-inline">No reminders connected to this note yet.</p>'}</section>
    </article>`;
}

function renderReminders(): string {
  const sorted = [...reminders].sort((a, b) => a.dueAt - b.dueAt);
  const overdue = sorted.filter((reminder) => reminder.dueAt < Date.now());
  const upcoming = sorted.filter((reminder) => reminder.dueAt >= Date.now());
  return `<div class="page-heading"><div><div class="eyebrow">MAKE SPACE FOR WHAT'S NEXT</div><h1>Reminders<span class="heading-dot">.</span></h1><p class="page-subtitle">A gentle nudge, right when you need it.</p></div><button class="primary-button" data-action="new-reminder">${icon('plus')}<span>New reminder</span></button></div>
    <section class="reminder-intro"><div class="intro-icon">${icon('bell')}</div><div class="intro-copy"><strong>Stay in the moment.</strong><span>Your reminders will alert you while Daybook is open.</span></div><button class="notification-button" data-action="enable-notifications">${icon('bell')} ${notificationLabel()}</button></section>
    ${overdue.length ? `<section class="reminder-section"><div class="list-heading"><h2>Needs your attention</h2><span class="overdue-count">${overdue.length} overdue</span></div><div class="reminder-list">${overdue.map((reminder) => reminderRow(reminder, true)).join('')}</div></section>` : ''}
    <section class="reminder-section"><div class="list-heading"><h2>Coming up</h2><span class="caption-count">${upcoming.length}</span></div>${upcoming.length ? `<div class="reminder-list">${upcoming.map((reminder) => reminderRow(reminder, false)).join('')}</div>` : `<div class="reminder-empty"><div class="empty-icon">${icon('clock')}</div><h2>Nothing on the horizon</h2><p>${overdue.length ? 'You’re all caught up on upcoming reminders.' : 'Add a reminder so the important things don’t slip by.'}</p><button class="secondary-button" data-action="new-reminder">${icon('plus')} Create a reminder</button></div>`}</section>`;
}

function notificationLabel(): string {
  if (!('Notification' in window)) return 'In-app alerts on';
  if (Notification.permission === 'granted') return 'Notifications on';
  if (Notification.permission === 'denied') return 'Browser alerts blocked';
  return 'Enable notifications';
}

function reminderRow(reminder: Reminder, isOverdue: boolean): string {
  const note = notes.find((item) => item.id === reminder.noteId);
  const dueLabel = dateLabel(reminder.dueAt, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  return `<article class="reminder-row ${isOverdue ? 'is-overdue' : ''}"><div class="reminder-symbol">${icon(isOverdue ? 'clock' : 'bell')}</div><div class="reminder-main"><h3>${escapeHtml(reminder.title)}</h3><div class="reminder-subline"><span class="due-label ${isOverdue ? 'overdue-text' : ''}">${isOverdue ? 'Overdue · ' : ''}${dueLabel}</span><span class="reminder-separator">·</span>${note ? `<button class="note-link" data-action="open-note" data-id="${escapeHtml(note.id)}">${escapeHtml(note.title || 'Untitled note')}</button>` : '<span class="standalone-label">Standalone</span>'}</div></div><div class="reminder-actions"><button class="icon-button" data-action="edit-reminder" data-id="${escapeHtml(reminder.id)}" aria-label="Edit reminder">${icon('edit')}</button><button class="icon-button danger" data-action="delete-reminder" data-id="${escapeHtml(reminder.id)}" aria-label="Delete reminder">${icon('trash')}</button></div></article>`;
}

function bindEvents(): void {
  app.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((button) => button.addEventListener('click', () => {
    view = button.dataset.view as View;
    selectedNoteId = null;
    render();
  }));
  app.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((button) => button.addEventListener('click', () => handleAction(button)));
  const search = document.querySelector<HTMLInputElement>('#note-search');
  search?.addEventListener('input', () => {
    const query = search.value.trim().toLocaleLowerCase();
    document.querySelectorAll<HTMLElement>('[data-note-card]').forEach((card) => {
      const note = notes.find((item) => item.id === card.dataset.noteCard);
      card.hidden = !note || !`${note.title} ${note.content}`.toLocaleLowerCase().includes(query);
    });
  });
}

function signInAsAdmin(): void {
  authState = 'admin';
  render();
}

function signOut(): void {
  const wasEntra = authState === 'entra';
  authState = 'signed-out';
  entraUserName = '';
  selectedNoteId = null;
  render();
  toast('Signed out.');
  if (wasEntra) {
    void signOutFromEntra().catch(showError);
  }
}

Object.assign(window, {
  __authTest: {
    signInAsAdmin,
    signOut,
  },
});

function handleAction(button: HTMLButtonElement): void {
  const { action, id, noteId } = button.dataset;
  if (action === 'sign-out') {
    signOut();
    return;
  }
  if (action === 'new-note') openNoteEditor();
  if (action === 'edit-note') openNoteEditor(notes.find((note) => note.id === id));
  if (action === 'open-note') {
    selectedNoteId = id ?? null;
    view = 'notes';
    render();
  }
  if (action === 'back-notes') { selectedNoteId = null; render(); }
  if (action === 'new-reminder') openReminderEditor(undefined, noteId ?? null);
  if (action === 'edit-reminder') openReminderEditor(reminders.find((reminder) => reminder.id === id));
  if (action === 'delete-note' && id) void removeNote(id);
  if (action === 'delete-reminder' && id) void removeReminder(id);
  if (action === 'enable-notifications') void enableNotifications();
}

function openNoteEditor(note?: Note): void {
  const dialog = document.querySelector<HTMLDialogElement>('#editor-dialog')!;
  dialog.innerHTML = `<form method="dialog" class="editor-form" id="note-form"><div class="dialog-head"><div><div class="eyebrow">${note ? 'MAKE IT YOURS' : 'CAPTURE A THOUGHT'}</div><h2>${note ? 'Edit note' : 'New note'}</h2></div><button class="dialog-close" value="cancel" aria-label="Close">×</button></div><label class="field-label" for="note-title">Title</label><input id="note-title" name="title" class="text-field" maxlength="120" placeholder="Give your note a name" value="${escapeHtml(note?.title ?? '')}" autofocus><label class="field-label" for="note-content">Your thoughts</label><textarea id="note-content" name="content" class="text-field content-field" placeholder="Start writing…">${escapeHtml(note?.content ?? '')}</textarea><div class="dialog-footer"><span class="privacy-note">${icon('check')} Saved privately on this device</span><button class="primary-button" type="submit">${note ? 'Save changes' : 'Create note'} ${icon('arrow')}</button></div></form>`;
  dialog.querySelector<HTMLFormElement>('#note-form')!.addEventListener('submit', (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const title = String(form.get('title') ?? '').trim();
    const now = Date.now();
    void db.saveNote({ id: note?.id ?? crypto.randomUUID(), title: title || 'Untitled note', content: String(form.get('content') ?? '').trim(), createdAt: note?.createdAt ?? now, updatedAt: now }).then(refresh).then(() => dialog.close()).catch(showError);
  });
  dialog.showModal();
  dialog.querySelector<HTMLInputElement>('#note-title')?.focus();
}

function localDateTime(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (number: number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function openReminderEditor(reminder?: Reminder, initialNoteId: string | null = null): void {
  const dialog = document.querySelector<HTMLDialogElement>('#editor-dialog')!;
  const linkedNoteId = reminder?.noteId ?? initialNoteId ?? '';
  const noteOptions = notes.map((note) => `<option value="${escapeHtml(note.id)}" ${linkedNoteId === note.id ? 'selected' : ''}>${escapeHtml(note.title || 'Untitled note')}</option>`).join('');
  const dueAt = reminder?.dueAt ?? Date.now() + 60 * 60 * 1000;
  dialog.innerHTML = `<form method="dialog" class="editor-form" id="reminder-form"><div class="dialog-head"><div><div class="eyebrow">A LITTLE NUDGE</div><h2>${reminder ? 'Edit reminder' : 'New reminder'}</h2></div><button class="dialog-close" value="cancel" aria-label="Close">×</button></div><label class="field-label" for="reminder-title">What should you remember?</label><input id="reminder-title" name="title" class="text-field" maxlength="140" placeholder="e.g. Call the dentist" value="${escapeHtml(reminder?.title ?? '')}" required autofocus><label class="field-label" for="reminder-due">Date & time</label><input id="reminder-due" name="dueAt" class="text-field" type="datetime-local" value="${localDateTime(dueAt)}" required><label class="field-label" for="reminder-note">Connect to a note <span class="optional-label">OPTIONAL</span></label><select id="reminder-note" name="noteId" class="text-field select-field"><option value="">No note — standalone reminder</option>${noteOptions}</select><div class="dialog-footer"><span class="privacy-note">${icon('check')} Time shown in your local timezone</span><button class="primary-button" type="submit">${reminder ? 'Save changes' : 'Create reminder'} ${icon('arrow')}</button></div></form>`;
  dialog.querySelector<HTMLFormElement>('#reminder-form')!.addEventListener('submit', (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const title = String(form.get('title') ?? '').trim();
    const dueAt = new Date(String(form.get('dueAt'))).getTime();
    if (!title || !Number.isFinite(dueAt)) return;
    void db.saveReminder({ id: reminder?.id ?? crypto.randomUUID(), title, dueAt, noteId: String(form.get('noteId') || '') || null, createdAt: reminder?.createdAt ?? Date.now() }).then(refresh).then(() => dialog.close()).catch(showError);
  });
  dialog.showModal();
  dialog.querySelector<HTMLInputElement>('#reminder-title')?.focus();
}

async function removeNote(id: string): Promise<void> {
  const note = notes.find((item) => item.id === id);
  if (!note || !window.confirm(`Delete “${note.title}”? Linked reminders will be kept as standalone.`)) return;
  try {
    await db.deleteNote(id);
    if (selectedNoteId === id) selectedNoteId = null;
    await refresh();
    toast('Note deleted. Its reminders are now standalone.');
  } catch (error) { showError(error); }
}

async function removeReminder(id: string): Promise<void> {
  const reminder = reminders.find((item) => item.id === id);
  if (!reminder || !window.confirm(`Delete reminder “${reminder.title}”?`)) return;
  try { await db.deleteReminder(id); await refresh(); toast('Reminder deleted.'); }
  catch (error) { showError(error); }
}

async function enableNotifications(): Promise<void> {
  if (!('Notification' in window)) { toast('Browser notifications aren’t available here. In-app alerts will still work.'); return; }
  if (Notification.permission === 'denied') { toast('Browser notifications are blocked. In-app alerts will still work.'); return; }
  try {
    const permission = await Notification.requestPermission();
    render();
    toast(permission === 'granted' ? 'Browser notifications are enabled.' : 'In-app alerts will keep working if permission is off.');
  } catch { toast('Could not enable browser notifications. In-app alerts will still work.'); }
}

function toast(message: string): void {
  const region = document.querySelector<HTMLDivElement>('#toast-region');
  if (!region) return;
  const item = document.createElement('div');
  item.className = 'toast';
  item.innerHTML = `${icon('bell')}<span>${escapeHtml(message)}</span>`;
  region.append(item);
  window.setTimeout(() => item.remove(), 6000);
}

function showError(error: unknown): void {
  console.error(error);
  toast(error instanceof Error ? error.message : 'Something went wrong. Please try again.');
}

async function refresh(): Promise<void> {
  [notes, reminders] = await Promise.all([db.getNotes(), db.getReminders()]);
  render();
}

function checkDueReminders(): void {
  const due = reminders.filter((reminder) => reminder.dueAt <= Date.now() && !alerted.has(reminder.id));
  for (const reminder of due) {
    alerted.add(reminder.id);
    toast(`Reminder due: ${reminder.title}`);
    if ('Notification' in window && Notification.permission === 'granted') {
      try { new Notification('Daybook reminder', { body: reminder.title, tag: reminder.id }); } catch { /* In-app alert remains available. */ }
    }
  }
}

void initializeEntra().then((account) => {
  if (account) {
    authState = 'entra';
    entraUserName = account.name ?? account.username;
  }
  return refresh();
}).catch(async (error: unknown) => {
  authState = 'signed-out';
  await refresh();
  showError(error);
}).then(() => {
  window.setInterval(checkDueReminders, 1000);
});
