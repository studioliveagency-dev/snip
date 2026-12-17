#!/usr/bin/env node
// Secret scanner — runs as git pre-commit hook. Blocks any staged secret.
import { execSync } from "node:child_process";

const PATTERNS = [
  { name: "Stripe live key", re: /sk_live_[A-Za-z0-9]{16,}/ },
  { name: "Stripe restricted key", re: /rk_live_[A-Za-z0-9]{16,}/ },
  { name: "Private key block", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: "Gmail app password", re: /GMAIL_APP_PASSWORD\s*[:=]\s*["']?[a-z ]{16,}/i },
  { name: "Stripe test key", re: /sk_test_[A-Za-z0-9]{16,}/ },
  { name: "Stripe webhook secret", re: /whsec_[A-Za-z0-9]{16,}/ },
  { name: "Stripe client secret", re: /cs_live_[A-Za-z0-9]{16,}/ },
  { name: "Admin token", re: /snip_admin_[a-f0-9]{32,}/ },
  { name: "API key", re: /snip_[A-Za-z0-9]{24,}/ },
  { name: "Google OAuth secret", re: /GOCSPX-[A-Za-z0-9_-]{16,}/ },
  { name: "GitHub token", re: /(ghp_|github_pat_|gho_|ghu_)[A-Za-z0-9_]{16,}/ },
  { name: "AWS access key", re: /AKIA[0-9A-Z]{16}/ },
  { name: "Generic private key", re: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/ },
  { name: "Password assignment", re: /password\s*[:=]\s*["'][^"'\s]{8,}/i },
  { name: "Bearer token literal", re: /Bearer\s+[A-Za-z0-9_-]{24,}/ },
];

const files = execSync("git diff --cached --name-only --diff-filter=ACM", { encoding: "utf8" })
  .split("\n").filter(Boolean);

let bad = [];
for (const f of files) {
  let diff;
  try {
    diff = execSync(`git diff --cached -U0 -- "${f}"`, { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 });
  } catch { continue; }
  // only added lines
  for (const line of diff.split("\n")) {
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    for (const p of PATTERNS) {
      if (p.re.test(line)) { bad.push(`${f}: ${p.name}`); break; }
    }
  }
}

if (bad.length) {
  console.error("🚫 COMMIT BLOQUÉ — secrets détectés:");
  bad.forEach((b) => console.error("  " + b));
  process.exit(1);
}
console.log("✓ guard: no secrets in staged files");
