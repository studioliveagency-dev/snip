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

const GMAIL_USER = process.env.SNIP_GMAIL_USER;
const GMAIL_APP_PASSWORD = process.env.SNIP_GMAIL_APP_PASSWORD;
if (!GMAIL_USER || !GMAIL_APP_PASSWORD) { console.error("Gmail credentials missing: set SNIP_GMAIL_USER / SNIP_GMAIL_APP_PASSWORD"); process.exit(1); }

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
} else if (cmd === "organize") {
  // Classe les N derniers courriels dans des dossiers Gmail (labels IMAP).
  // Usage: organize [n=300] [apply]   — sans "apply", dry-run (affiche le plan)
  const n = Number(args[0] || 300);
  const apply = args.includes("apply");
  const RULES = [
    ["Clients", /^(makerkit\.dev|creativedesignsguru\.com|shipped\.club|saascifacts\.com|usejam\.com|workos\.com|propelauth\.com|clerk\.com|supabase\.com|resend\.com|trigger\.tools)$|benoitconteurelectrique@gmail\.com/i],
    ["Programmes/Fazier", /(^|\.)fazier\.com$/i],
    ["Programmes/dev.to", /(^|\.)(dev\.to|forem\.com)$/i],
    ["Programmes/AlternativeTo", /(^|\.)alternativeto\.net$/i],
    ["Programmes/ToolFinder", /(^|\.)toolfinder\.com$/i],
    ["Programmes/Uneed", /(^|\.)uneed\.best$/i],
    ["Programmes/ProductHunt", /(^|\.)producthunt\.com$/i],
    ["Programmes/HackerNews", /(^|\.)ycombinator\.com$/i],
    ["Programmes/IndieHackers", /(^|\.)indiehackers\.com$/i],
    ["Programmes/BetaList", /(^|\.)betalist\.com$/i],
    ["Programmes/LaunchPact", /(^|\.)launchpact\.io$/i],
    ["Programmes/NxgnTools", /(^|\.)nxgntools\.com$/i],
    ["Programmes/OpenAlternative", /(^|\.)openalternative\.co$/i],
    ["Programmes/StartupBuffer", /(^|\.)startupbuffer\.com$/i],
    ["Programmes/LaunchingNext", /(^|\.)launchingnext\.com$/i],
    ["Programmes/TinyLaunch", /(^|\.)tinylaunch\.com$/i],
    ["Programmes/Seeto", /(^|\.)seeto\.ai$/i],
    ["Programmes/LoungeAI", /(^|\.)lounge\.ai$/i],
    ["Alertes", /(^|\.)(netcraft\.com)$/i],
    ["Rapports", /^studioliveagency@gmail\.com$/i],
    ["Anciens-Projets/BigoLive", /(^|\.)(kartelmusik\.com|textnow\.me|go-text\.me|mail\.textnow\.com)$/i],
    ["Anciens-Projets/BigoLive", /nancy\.provencher@(yahoo\.fr|icloud\.com)$/i],
    ["Anciens-Projets/BigoLive", /@hotmail\.com$/i],
    ["Anciens-Projets/BigoLive", /(^|\.)calendly\.com$/i],
    ["Anciens-Projets/Shopify", /(^|\.)(shopify\.com|woocommerce\.com|wordpress\.com)$/i],
    ["Anciens-Projets/Canva", /(^|\.)canva\.com$/i],
    ["Anciens-Projets/Amper", /(^|\.)ampermusic\.com$/i],
    ["Anciens-Projets/BigoLive", /(^|\.)bigo\.(sg|tv)$/i],
    ["Anciens-Projets/Fiverr", /(^|\.)fiverr\.com$/i],
    ["Anciens-Projets/Outils", /(^|\.)(aiva\.ai|synthesia\.io|instatext\.io|lightricks\.com|grammarly\.com|onlyfans\.com)$/i],
    ["Perso", /^(christophe\.gc87@gmail\.com|noreply@(account|mail)\.google\.com)$/i],
    ["GitHub", /(^|\.)github\.com$/i],
    ["Stripe", /(^|\.)stripe\.com$/i],
    ["Cloudflare", /(^|\.)(cloudflare\.com|workers\.dev)$/i],
    ["Newsletters", /(^|\.)(alibaba\.com|lyftmail\.com|trip\.com|daz3d\.com|emergent\.sh|asus\.com|tiktok\.com|kick\.com|pixlr\.com|canadapost-postescanada\.ca|doordash\.com|beehiiv\.com|openai\.com|slack\.com|medium\.com|substack\.com|mailchimp\.com|sendgrid\.net|linkedin\.com|twitter\.com|x\.com|facebook\.com|instagram\.com|youtube\.com|google\.com|ebay\.ca|ebay\.com|wildroll\.com|gomining\.com|jameo\.com|kimi\.ai|fongo\.com|topsurveys\.app|realtor\.ca|airwallex\.com|activision\.com|discord\.com|zenfy\.ac|claude\.com|bubble\.io|wish\.com|shopifyemail\.com)$/i],
    ["Archives", /.*/],
  ];
  const domainOf = (from) => (from ?? "").split("@").pop()?.toLowerCase() ?? "";
  const folderFor = (from) => RULES.find(([, re]) => re.test(domainOf(from)) || re.test(from ?? ""))?.[0];
  const c = imap(); await c.connect();
  const lock = await c.getMailboxLock("INBOX");
  try {
    const total = c.mailbox.exists;
    const range = `${Math.max(1, total - n + 1)}:*`;
    const plan = new Map(); // folder -> uids[]
    const unmatched = [];
    for await (const m of c.fetch({ seq: range }, { envelope: true, uid: true })) {
      const f = folderFor(m.envelope.from?.[0]?.address ?? "");
      if (f) { const arr = plan.get(f) ?? []; arr.push(m.uid); plan.set(f, arr); }
      else unmatched.push(`${m.envelope.from?.[0]?.address} | ${m.envelope.subject}`);
    }
    console.log(`=== ${apply ? "APPLICATION" : "DRY-RUN"} — ${total} msgs dans INBOX, scan des ${n} derniers ===`);
    for (const [f, uids] of plan) console.log(`${f}\t← ${uids.length} courriels`);
    console.log(`Non classés: ${unmatched.length}`);
    if (apply) {
      for (const [folder, uids] of plan) {
        await c.mailboxCreate(folder).catch(() => {});
        await c.messageMove(uids, folder, { uid: true });
        console.log(`→ ${folder}: ${uids.length} déplacés`);
      }
    } else {
      console.log("--- Exemples non classés ---");
      unmatched.slice(0, 25).forEach((l) => console.log(l));
      console.log('Relance avec "organize ' + n + ' apply" pour appliquer.');
    }
  } finally { lock.release(); await c.logout(); }
} else {
  console.log("Usage: check [n] | search <q> | read <uid> | send <to> <subj> <body> | reply <uid> <body> | organize [n] [apply]");
}
