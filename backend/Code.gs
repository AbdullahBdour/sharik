/**
 * Sharik — free email backend (Google Apps Script, runs on the owner's Google account).
 *
 * What it does
 *   - Email alerts: people subscribe on the website with their majors, cities and how many days before (1, 3 or 7).
 *     They confirm by email (so nobody can subscribe someone else). Every morning sendReminders() emails each
 *     confirmed subscriber the events that start in exactly that many days and match their choices.
 *   - Contact us and "Suggest a source": messages are saved in the sheet and forwarded to the owner's Gmail.
 *
 * Storage: a private Google Sheet in the owner's Drive (created by setup()). Nothing is public.
 * Cost: free. A personal Google account can send about 100 emails a day from Apps Script; each subscriber gets
 * at most one email a day, so that is ~100 subscribers' reminders per day.
 *
 * Setup (once): see backend/README.md — paste this file, run setup(), deploy as a web app, put its URL in web/src/config.ts.
 */

const SITE = "https://sharik.pages.dev/";
const TZ = "Asia/Amman";
const FIELDS = ["tech", "ai", "cyber", "bit", "business", "finance", "marketing", "design", "engineering", "energy", "medicine", "pharmacy", "health", "science", "law", "media", "education", "languages", "social", "agriculture", "sports"];
const CITIES = ["amman", "zarqa", "irbid", "aqaba", "salt", "madaba", "karak", "mafraq", "jerash", "ajloun", "maan", "tafilah", "dead_sea", "online"];
const DAYS = [1, 3, 7];
const SUBS = ["email", "fields", "cities", "days", "lang", "status", "token", "created", "confirmed", "pending"];
const MSGS = ["time", "type", "name", "email", "link", "message"];
const SENT = ["key", "time"];

// ------------------------------------------------------------------ setup

/** Run once from the editor: creates the sheet and the daily 9:00 (Amman) reminder job. */
function setup() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty("SHEET_ID")) {
    const ss = SpreadsheetApp.create("Sharik — subscribers & messages (private)");
    props.setProperty("SHEET_ID", ss.getId());
  }
  table_("subscribers", SUBS);
  table_("messages", MSGS);
  table_("sent", SENT);
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("sendReminders").timeBased().everyDays(1).atHour(9).inTimezone(TZ).create();
  Logger.log("Ready. Sheet: " + SpreadsheetApp.openById(props.getProperty("SHEET_ID")).getUrl());
}

function table_(name, headers) {
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(headers);
    sh.setFrozenRows(1);
    const first = ss.getSheetByName("Sheet1") || ss.getSheetByName("الورقة1");
    if (first && ss.getSheets().length > 1) ss.deleteSheet(first);
  }
  return sh;
}

// ------------------------------------------------------------------ web endpoints

/** The website posts forms here (action = subscribe | contact | suggest). */
function doPost(e) {
  const p = (e && e.parameter) || {};
  try {
    if (p.website) return json_({ ok: true }); // honeypot field: bots fill it, people never see it
    if (!rate_(p)) return json_({ ok: false, error: "rate" });
    if (p.action === "subscribe") return json_(subscribe_(p));
    if (p.action === "contact" || p.action === "suggest") return json_(message_(p));
    return json_({ ok: false, error: "action" });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: "server" });
  }
}

/** Links in emails: ?action=confirm&token=… and ?action=unsubscribe&token=… */
function doGet(e) {
  const p = (e && e.parameter) || {};
  const ar = p.lang !== "en";
  if (p.action === "confirm" || p.action === "unsubscribe") {
    const row = findBy_("token", String(p.token || ""));
    if (!row) return page_(ar ? "الرابط غير صالح أو منتهي." : "This link is invalid or has expired.", ar);
    if (p.action === "confirm") {
      const pending = row.data.pending ? JSON.parse(row.data.pending) : {};
      set_(row, Object.assign({}, pending, { status: "active", confirmed: new Date(), pending: "" }));
      return page_(ar ? "تم تفعيل اشتراكك ✓ ستصلك تذكيرات الفعاليات حسب اختياراتك." : "You're subscribed ✓ You'll get event reminders that match your choices.", ar);
    }
    set_(row, { status: "unsubscribed", pending: "" });
    return page_(ar ? "تم إلغاء اشتراكك. لن تصلك رسائل أخرى من شارك." : "You're unsubscribed. Sharik won't email you again.", ar);
  }
  return page_("Sharik", ar);
}

function subscribe_(p) {
  const email = String(p.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) return { ok: false, error: "email" };
  const prefs = {
    fields: list_(p.fields, FIELDS).join(","),
    cities: list_(p.cities, CITIES).join(","),
    days: DAYS.indexOf(Number(p.days)) >= 0 ? Number(p.days) : 3,
    lang: p.lang === "en" ? "en" : "ar",
  };
  const cache = CacheService.getScriptCache();
  const sentKey = "c:" + email;
  const sentCount = Number(cache.get(sentKey) || 0);
  if (sentCount >= 3) return { ok: false, error: "rate" }; // nobody can flood an inbox with confirmation emails
  cache.put(sentKey, String(sentCount + 1), 21600);
  let row = findBy_("email", email);
  const token = row ? row.data.token : Utilities.getUuid();
  if (!row) {
    table_("subscribers", SUBS).appendRow([cell_(email), "", "", 3, prefs.lang, "pending", token, new Date(), "", JSON.stringify(prefs)]);
  } else {
    // Changes wait in `pending` until confirmed from the inbox, so nobody can change someone else's alerts.
    set_(row, { pending: JSON.stringify(prefs), lang: prefs.lang, status: row.data.status === "active" ? "active" : "pending" });
  }
  const link = ScriptApp.getService().getUrl() + "?action=confirm&token=" + token + "&lang=" + prefs.lang;
  const ar = prefs.lang === "ar";
  MailApp.sendEmail({
    to: email,
    subject: ar ? "أكّد اشتراكك في تنبيهات شارك" : "Confirm your Sharik alerts",
    htmlBody: mail_(ar,
      ar ? "خطوة أخيرة" : "One last step",
      (ar ? "اضغط الزر لتأكيد تنبيهات الفعاليات قبل " + prefs.days + " " + (prefs.days === 1 ? "يوم" : "أيام") + " من موعدها." :
        "Press the button to confirm event reminders " + prefs.days + " day" + (prefs.days === 1 ? "" : "s") + " before they start.") +
      button_(link, ar ? "تأكيد الاشتراك" : "Confirm") +
      "<p style='color:#6f685c;font-size:13px'>" + (ar ? "إذا لم تطلب هذا، تجاهل الرسالة." : "If you didn't ask for this, ignore this email.") + "</p>"),
    name: "Sharik شارك",
  });
  return { ok: true };
}

function message_(p) {
  const text = String(p.message || "").trim().slice(0, 3000);
  const link = String(p.link || "").trim().slice(0, 500);
  const email = String(p.email || "").trim().slice(0, 120);
  if (p.action === "suggest" && !/^https?:\/\/\S+\.\S+/.test(link)) return { ok: false, error: "link" };
  if (p.action === "contact" && (text.length < 5 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))) return { ok: false, error: "fields" };
  const name = String(p.name || "").trim().slice(0, 120);
  table_("messages", MSGS).appendRow([new Date(), p.action, cell_(name), cell_(email), cell_(link), cell_(text)]);
  const body = [p.action === "suggest" ? "New source suggestion" : "New message", "Name: " + name, "Email: " + email, link ? "Link: " + link : "", "", text]
    .filter((x) => x !== "").join("\n");
  const mail = { to: owner_(), subject: oneLine_("[Sharik] " + (p.action === "suggest" ? "Source suggestion: " + (link || name) : "Contact: " + name)), body: body, name: "Sharik website" };
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) mail.replyTo = email;
  MailApp.sendEmail(mail);
  return { ok: true };
}

// ------------------------------------------------------------------ daily reminders

/** Runs every morning: for each confirmed subscriber, events starting in exactly `days` days that match their choices. */
function sendReminders() {
  const data = JSON.parse(UrlFetchApp.fetch(SITE + "data/events.json?ts=" + Date.now(), { muteHttpExceptions: false }).getContentText());
  const events = (data.events || []).filter((e) => e.status === "upcoming" || e.status === "postponed");
  const subs = table_("subscribers", SUBS);
  const rows = subs.getDataRange().getValues();
  const sentSheet = table_("sent", SENT);
  const sent = new Set(sentSheet.getDataRange().getValues().map((r) => r[0]));
  const today = day_(new Date());
  for (let i = 1; i < rows.length; i++) {
    const s = obj_(rows[i], SUBS);
    if (s.status !== "active") continue;
    if (MailApp.getRemainingDailyQuota() < 1) break;
    const fields = String(s.fields || "").split(",").filter(String);
    const cities = String(s.cities || "").split(",").filter(String);
    const due = events.filter((e) => /^[a-z0-9]{6,40}$/i.test(String(e.id)) &&
      daysBetween_(today, day_(new Date(e.start))) === Number(s.days || 3) &&
      (!fields.length || e.fields.some((f) => fields.indexOf(f) >= 0)) &&
      (!cities.length || e.online || cities.indexOf(e.city) >= 0) &&
      !sent.has(s.email + "|" + e.id));
    if (!due.length) continue;
    const ar = s.lang !== "en";
    const unsub = ScriptApp.getService().getUrl() + "?action=unsubscribe&token=" + s.token + "&lang=" + (ar ? "ar" : "en");
    const items = due.map((e) =>
      "<div style='border:1px solid #e4ddcf;border-radius:12px;padding:14px 16px;margin:0 0 10px'>" +
      "<div style='font-weight:700;font-size:16px;margin-bottom:4px'>" + esc_(e.title) + "</div>" +
      "<div style='color:#6f685c;font-size:14px'>" + esc_(when_(e, ar)) + " · " + esc_(e.organizer || "") + "</div>" +
      "<a href='" + SITE + "#/e/" + encodeURIComponent(e.id) + "' style='color:#b4452f;font-size:14px'>" + (ar ? "التفاصيل والتسجيل ←" : "Details & registration →") + "</a></div>").join("");
    MailApp.sendEmail({
      to: s.email,
      subject: oneLine_((ar ? "بعد " + s.days + " " + (Number(s.days) === 1 ? "يوم" : "أيام") + ": " : "In " + s.days + " day" + (Number(s.days) === 1 ? "" : "s") + ": ") +
        due[0].title + (due.length > 1 ? (ar ? " و" + (due.length - 1) + " غيرها" : " and " + (due.length - 1) + " more") : "")),
      htmlBody: mail_(ar, ar ? "فعاليات تخصصك قادمة" : "Events in your field are coming up", items +
        "<p style='color:#6f685c;font-size:12px;margin-top:18px'><a href='" + unsub + "' style='color:#6f685c'>" + (ar ? "إلغاء الاشتراك" : "Unsubscribe") + "</a></p>"),
      name: "Sharik شارك",
    });
    due.forEach((e) => sentSheet.appendRow([s.email + "|" + e.id, new Date()]));
  }
}

// ------------------------------------------------------------------ helpers

/** A value typed by a visitor, made safe for a sheet cell: text that starts like a formula (=, +, -, @) is kept as text. */
function cell_(v) {
  const s = String(v == null ? "" : v);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function oneLine_(s) { return String(s).replace(/[\r\n]+/g, " ").slice(0, 200); }

function owner_() { return Session.getEffectiveUser().getEmail(); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function list_(v, allowed) { return String(v || "").split(",").map((x) => x.trim()).filter((x) => allowed.indexOf(x) >= 0); }
function obj_(row, headers) { const o = {}; headers.forEach((h, i) => (o[h] = row[i])); return o; }
function esc_(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function day_(d) { return Utilities.formatDate(d, TZ, "yyyy-MM-dd"); }
function daysBetween_(a, b) { return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000); }
function when_(e, ar) {
  const d = new Date(e.start);
  const date = Utilities.formatDate(d, TZ, "yyyy/MM/dd");
  return e.all_day ? date : date + " " + Utilities.formatDate(d, TZ, "HH:mm") + (ar ? "" : " (Amman)");
}

function findBy_(col, value) {
  if (!value) return null;
  const sh = table_("subscribers", SUBS);
  const rows = sh.getDataRange().getValues();
  const c = SUBS.indexOf(col);
  for (let i = 1; i < rows.length; i++) if (String(rows[i][c]) === value) return { sheet: sh, index: i + 1, data: obj_(rows[i], SUBS) };
  return null;
}

function set_(row, patch) {
  Object.keys(patch).forEach((k) => {
    const c = SUBS.indexOf(k);
    if (c >= 0) row.sheet.getRange(row.index, c + 1).setValue(patch[k]);
  });
}

/** At most one form per email every 2 minutes, and 200 forms an hour overall. */
function rate_(p) {
  const cache = CacheService.getScriptCache();
  const who = "r:" + String(p.email || p.link || "anon").toLowerCase().slice(0, 100);
  if (cache.get(who)) return false;
  const hour = "h:" + Utilities.formatDate(new Date(), TZ, "yyyyMMddHH");
  const n = Number(cache.get(hour) || 0);
  if (n >= 200) return false;
  cache.put(who, "1", 120);
  cache.put(hour, String(n + 1), 3700);
  return true;
}

function button_(href, label) {
  return "<p style='margin:22px 0'><a href='" + href + "' style='background:#1c1a16;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:600'>" + label + "</a></p>";
}

function mail_(ar, title, inner) {
  return "<div dir='" + (ar ? "rtl" : "ltr") + "' style='font-family:Tahoma,Arial,sans-serif;background:#f3eee4;padding:24px'>" +
    "<div style='max-width:560px;margin:auto;background:#fffdf9;border-radius:16px;padding:24px 22px;color:#1c1a16'>" +
    "<div style='font-weight:800;font-size:22px;margin-bottom:6px'>شارك <span style='color:#b4452f'>Sharik</span></div>" +
    "<h1 style='font-size:19px;margin:6px 0 16px'>" + title + "</h1>" + inner + "</div></div>";
}

function page_(text, ar) {
  return HtmlService.createHtmlOutput(
    "<div dir='" + (ar ? "rtl" : "ltr") + "' style='font-family:Tahoma,Arial,sans-serif;max-width:520px;margin:12vh auto;padding:0 20px;text-align:center;color:#1c1a16'>" +
    "<div style='font-weight:800;font-size:28px'>شارك <span style='color:#b4452f'>Sharik</span></div>" +
    "<p style='font-size:18px;line-height:1.7'>" + esc_(text) + "</p>" +
    "<p><a href='" + SITE + "' style='color:#b4452f'>" + (ar ? "العودة إلى شارك" : "Back to Sharik") + "</a></p></div>")
    .setTitle("Sharik").addMetaTag("viewport", "width=device-width, initial-scale=1");
}
