# Daybook

A lightweight, browser-based space for notes and reminders. Notes and reminders are stored locally in IndexedDB on this device; there is no sync or backend service. Sign-in can use Microsoft Entra, or the demo-only admin gate.

## Run locally

```sh
npm install
npm run dev
```

Use `npm run build` to create a production build and `npm test` to run the tests.

## Sign-in

Register a Microsoft Entra application and add the app's URL as a **Single-page application (SPA)** redirect URI (for local Vite, `http://localhost:5173/`). Create a `.env.local` file in the project root with the registered application (client) ID and tenant ID:

```dotenv
VITE_ENTRA_CLIENT_ID=your-application-client-id
VITE_ENTRA_TENANT_ID=your-directory-tenant-id
```

Restart Vite after changing environment variables. Entra uses MSAL's browser-based OpenID Connect authorization-code flow; Microsoft verifies the account. No client secret belongs in this browser app. Configure the production origin as a SPA redirect URI too. If the Entra variables are absent, Microsoft sign-in remains unavailable and does not grant access.

The `admin` / `admin` login is a demo-only UI gate, not a security boundary. Notes and reminders remain in device-local storage and are not protected by either sign-in option.

## Notes and reminders

Create and search notes from **All notes**. Open a note to edit or delete it, or add a reminder linked to that note. Reminders can also be created independently, and their optional note association is shown in the reminder list. Deleting a note keeps its reminders and turns them into standalone reminders.

Reminder times use your local timezone. While the app is open it checks for due reminders and displays an in-app alert; choose **Enable notifications** on the reminders view to also request browser notifications. In-app alerts work even if browser notification permission is denied. Alerts are not delivered while the browser is closed or the device is offline.
