// Agent Gmail — lecture (IMAP) et envoi (SMTP) pour l'équipe de ventes Snip.
// Usage:
//   node scripts/gmail.mjs check [count]          → liste les N derniers courriels
//   node scripts/gmail.mjs search <query>         → recherche (ex: "from:uneed")
//   node scripts/gmail.mjs read <uid>             → affiche un courriel complet
//   node scripts/gmail.mjs send <to> <subject> <body-file-or-text>
//   node scripts/gmail.mjs reply <uid> <body-text>
import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";
import { readFileSync, existsSync } from "node:fs";

// Secrets : variables d'environnement SNIP_* en priorité ; fallback COMPTES.md
// pendant la transition (fallback retiré au commit de suppression du fichier).
let GMAIL_USER = process.env.SNIP_GMAIL_USER;
let GMAIL_APP_PASSWORD = process.env.SNIP_GMAIL_APP_PASSWORD;
if ((!GMAIL_USER || !GMAIL_APP_PASSWORD) && existsSync("COMPTES.md")) {
  const cfg = readFileSync("COMPTES.md", "utf8");
  GMAIL_USER ??= cfg.match(/GMAIL_USER=(\S+)/)?.[1];
  GMAIL_APP_PASSWORD ??= cfg.match(/GMAIL_APP_PASSWORD=(\S+)/)?.[1];
}
if (!GMAIL_USER || !GMAIL_APP_PASSWORD) { console.error("Gmail credentials missing (env SNIP_GMAIL_* or COMPTES.md)"); process.exit(1); }

const imap = () => new ImapFlow({
  host: "imap.gmail.com", port: 993, secure: true,
  auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD },
  logger: false,
});
const smtp = nodemailer.createTransport({
  host: "smtp.gmail.com", port: 465, secure: true,
  auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD },
});

const [,, cmd, ...args] = process.argv;

if (cmd === "check") {
  const n = Number(args[0] || 15);
  const c = imap(); await c.connect();
  const lock = await c.getMailboxLock("INBOX");
  try {
    const msgs = [];
    for await (const m of c.fetch({ seq: `${Math.max(1, c.mailbox.exists - n + 1)}:*` }, { envelope: true, uid: true })) {
      msgs.push({ uid: m.uid, date: m.envelope.date, from: m.envelope.from?.[0]?.address, subj: m.envelope.subject });
    }
    msgs.reverse().forEach(m => console.log(`${m.uid}\t${m.date?.toISOString?.().slice(0,16)}\t${m.from}\t${m.subj}`));
  } finally { lock.release(); await c.logout(); }
} else if (cmd === "search") {
  const c = imap(); await c.connect();
  const lock = await c.getMailboxLock("INBOX");
  try {
    const uids = await c.search({ or: [{ subject: args.join(" ") }, { from: args.join(" ") }] });
    for await (const m of c.fetch(uids.slice(-20), { envelope: true, uid: true })) {
      console.log(`${m.uid}\t${m.envelope.date?.toISOString?.().slice(0,16)}\t${m.envelope.from?.[0]?.address}\t${m.envelope.subject}`);
    }
  } finally { lock.release(); await c.logout(); }
} else if (cmd === "read") {
  const c = imap(); await c.connect();
  const lock = await c.getMailboxLock("INBOX");
  try {
    const m = await c.fetchOne(Number(args[0]), { source: true }, { uid: true });
    const { simpleParser } = await import("mailparser");
    const p = await simpleParser(m.source);
    console.log(`From: ${p.from?.text}\nSubject: ${p.subject}\nDate: ${p.date}\n---\n${(p.text || "").slice(0, 4000)}`);
    const links = (p.html || p.text || "").match(/https?:\/\/[^\s"'<>)]+/g);
    if (links?.length) console.log("--- LINKS ---\n" + [...new Set(links)].slice(0, 15).join("\n"));
  } finally { lock.release(); await c.logout(); }
} else if (cmd === "send") {
  const [to, subject, ...rest] = args;
  const body = rest.join(" ");
  const text = existsSync(body) ? readFileSync(body, "utf8") : body;
  const r = await smtp.sendMail({ from: `Snip <${GMAIL_USER}>`, to, subject, text });
  console.log("sent:", r.messageId);
} else if (cmd === "reply") {
  const [uid, ...rest] = args;
  const c = imap(); await c.connect();
  const lock = await c.getMailboxLock("INBOX");
  try {
    const m = await c.fetchOne(Number(uid), { envelope: true }, { uid: true });
    const to = m.envelope.replyTo?.[0]?.address || m.envelope.from?.[0]?.address;
    const subject = m.envelope.subject?.startsWith("Re:") ? m.envelope.subject : `Re: ${m.envelope.subject}`;
    const r = await smtp.sendMail({
      from: `Snip <${GMAIL_USER}>`, to, subject, text: rest.join(" "),
      inReplyTo: m.envelope.messageId, references: m.envelope.messageId,
    });
    console.log(`replied to ${to}:`, r.messageId);
  } finally { lock.release(); await c.logout(); }
} else {
  console.log("Usage: check [n] | search <q> | read <uid> | send <to> <subj> <body> | reply <uid> <body>");
}
