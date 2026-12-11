# URLs trackées par canal — utilise celles-ci partout

## Landing
- dev.to :      https://snip.studioliveagency.workers.dev/?utm_source=devto
- X/Twitter :   https://snip.studioliveagency.workers.dev/?utm_source=x
- Reddit :      https://snip.studioliveagency.workers.dev/?utm_source=reddit
- HN :          https://snip.studioliveagency.workers.dev/?utm_source=hn
- IndieHackers: https://snip.studioliveagency.workers.dev/?utm_source=ih
- Product Hunt: https://snip.studioliveagency.workers.dev/?utm_source=ph
- Annuaires :   https://snip.studioliveagency.workers.dev/?utm_source=directory
- Fiverr :      https://snip.studioliveagency.workers.dev/?utm_source=fiverr
- Email/bio :   https://snip.studioliveagency.workers.dev/?utm_source=bio

## Page de vente Starter
- dev.to :      https://snip.studioliveagency.workers.dev/starter?utm_source=devto
- X/Twitter :   https://snip.studioliveagency.workers.dev/starter?utm_source=x
- HN comment :  https://snip.studioliveagency.workers.dev/starter?utm_source=hn
- Gumroad bio : https://snip.studioliveagency.workers.dev/starter?utm_source=gumroad

## Lecture des résultats
Les compteurs par source sont en KV : `funnel:visit:src:<source>` et
`funnel:starter_visit:src:<source>`.
Pour les lire :
```
npx wrangler kv key list --namespace-id 1eb7089ccf07499f9c7dff2b9af3724d --prefix "funnel:visit:src:"
npx wrangler kv key list --namespace-id 1eb7089ccf07499f9c7dff2b9af3724d --prefix "funnel:starter_visit:src:"
```
Totaux en live : GET /api/stats
