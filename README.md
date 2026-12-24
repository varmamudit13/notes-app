# Daybook

A lightweight, browser-based space for notes and reminders. Everything is stored locally in IndexedDB on this device; there are no accounts, sync, or backend services.

## Run locally

```sh
npm install
npm run dev
```

Use `npm run build` to create a production build and `npm test` to run the storage integration test.

## Notes and reminders

Create and search notes from **All notes**. Open a note to edit or delete it, or add a reminder linked to that note. Reminders can also be created independently, and their optional note association is shown in the reminder list. Deleting a note keeps its reminders and turns them into standalone reminders.

Reminder times use your local timezone. While the app is open it checks for due reminders and displays an in-app alert; choose **Enable notifications** on the reminders view to also request browser notifications. In-app alerts work even if browser notification permission is denied. Alerts are not delivered while the browser is closed or the device is offline.
