# Sharik email backend (free)

Email alerts, "Contact us" and "Suggest a source" run on Google Apps Script under the owner's Google account.
Subscribers and messages are kept in a private Google Sheet in the owner's Drive. Nothing here costs money.

## Set up once (about 5 minutes)

1. Open https://script.google.com and create a **New project**. Name it `Sharik backend`.
2. Replace the contents of `Code.gs` with `backend/Code.gs` from this repo.
3. Project Settings (gear) → tick **Show "appsscript.json"** → replace that file with `backend/appsscript.json`.
4. In the editor choose the function `setup` and press **Run**. Allow the permissions it asks for
   (it creates the private sheet, sends email as you, and reads the public events file).
5. **Deploy → New deployment → Web app**. Execute as: *Me*. Who has access: *Anyone*. Press Deploy and copy the URL
   (it ends in `/exec`).
6. Put that URL in `web/src/config.ts` (`BACKEND_URL`) and push. The forms on the site switch on automatically.

## Limits

- A personal Google account can send about 100 emails a day from Apps Script. Each subscriber gets at most one
  reminder email a day, and only on days when something matches, so this covers a prototype comfortably.
- After editing `Code.gs`, use **Deploy → Manage deployments → Edit → New version** so the website URL stays the same.
