# شارك · Sharik

**Live: https://sharik.pages.dev**

Sharik gathers professional events in Jordan into one place: hackathons, conferences, workshops, competitions and meetups. It collects them automatically from ministries, universities, tech communities and companies, checks them, and publishes them. The site refreshes every 6 hours without anyone having to update it.

Visitors can filter events by city, organizer, government or non-government, free or paid, event type, date and field. They can also subscribe to calendar feeds and an RSS feed.

An admin dashboard at `/#/admin` (password-protected) shows anonymous traffic: visitors per day, countries, devices, traffic sources, busiest hours, which events people open and register for, searches with no results and demand by major. See `backend/README.md`.

## How it works

- **Website:** React and TypeScript (Vite). The site is Arabic-first.
- **Collector:** Python. It reads calendar feeds and structured data first and uses AI only for announcements and posters.
- **Hosting:** A scheduled GitHub Actions workflow runs the collector and publishes the site. There is no server or database to maintain.

### Keeping the data accurate

1. **Structured data first.** For each event page, the collector tries iCalendar feeds, then schema.org JSON-LD, then event meta tags, then linked `.ics` files. These sources give exact dates without guessing.
2. **AI only where it's needed.** Pages without structured data, such as news posts and posters, are read by an AI model that returns strict JSON. The model reports only what the page states, leaves unknown fields empty, and rejects news about events that have already happened. When structured data gives a date, that date wins over one the AI read.
3. **Accuracy gate.** An event is published only if it has a title, a start date within about the next 13 months, and a location in Jordan or online. AI-read events also need high confidence and the exact text that states the date.
4. **Duplicates are merged.** The same event found on several sites is matched by registration link, page link, or same day, same city and a similar title. It appears once, with every source listed.
5. **Lifecycle.** The site updates changed dates and venues and shows cancellations and postponements. It hides events that disappear from their source and restores them if they come back. Finished events move to an archive.
6. **Polite collection.** Pages that haven't changed aren't re-read. The bot identifies itself, respects `robots.txt`, and waits between requests to the same site. If one source breaks, the run still finishes.

## Security

The site keeps event links only if they are http(s) and enforces a strict Content-Security-Policy (no inline or third-party scripts). Filters taken from the address bar accept only known values. Real-browser tests check for XSS through event data, the address bar, hash links and saved preferences.

## Tech

React · TypeScript · Vite · Python · GitHub Actions · Google Gemini
