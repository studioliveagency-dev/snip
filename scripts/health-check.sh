#!/usr/bin/env bash
# Health check : sale-watch service + endpoint stats. Log -> ~/logs/health-check.log
LOG=$HOME/logs/health-check.log
TS=$(date -Iseconds)
STATUS=$(systemctl --user is-active sale-watch.service 2>/dev/null)
HTTP=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 https://snip.studioliveagency.workers.dev/api/stats)
echo "$TS sale-watch=$STATUS stats_http=$HTTP" >> "$LOG"
if [ "$STATUS" != 'active' ]; then
  systemctl --user restart sale-watch.service
  echo "$TS RESTARTED sale-watch (was $STATUS)" >> "$LOG"
fi
