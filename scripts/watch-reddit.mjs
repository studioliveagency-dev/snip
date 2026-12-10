// Usage: node scripts/watch-reddit.mjs <url-du-post>
// Liste les commentaires du post Reddit (API publique, pas besoin de compte).
const url = process.argv[2];
if (!url) { console.log('usage: node scripts/watch-reddit.mjs <url-du-post>'); process.exit(1); }

const api = url.replace(/\/?$/, '.json').replace('www.reddit.com', 'www.reddit.com');
const res = await fetch(api, { headers: { 'user-agent': 'snip-watch/1.0' } });
if (!res.ok) { console.log('HTTP', res.status); process.exit(1); }
const [post, comments] = await res.json();

const p = post.data.children[0].data;
console.log(`\n📈 "${p.title.slice(0, 60)}"`);
console.log(`   ⬆ ${p.score} points | 💬 ${p.num_comments} commentaires | upvote ratio ${(p.upvote_ratio * 100).toFixed(0)}%\n`);

const seenFile = 'scripts/seen-comments.json';
const seen = new Set(JSON.parse(await import('fs').then(fs => fs.existsSync(seenFile) ? fs.readFileSync(seenFile, 'utf8') : '[]')));

const list = [];
const walk = (c) => c?.data?.children?.forEach(k => {
  if (k.kind === 't1') { list.push(k.data); k.data.replies && walk(k.data.replies); }
});
walk(comments);

const fresh = list.filter(c => !seen.has(c.id));
if (fresh.length === 0) console.log('Aucun nouveau commentaire.');
fresh.forEach(c => {
  console.log(`— u/${c.author} (score ${c.score}):\n  ${c.body.slice(0, 300)}\n`);
  seen.add(c.id);
});
await import('fs').then(fs => fs.writeFileSync(seenFile, JSON.stringify([...seen])));
