#!/usr/bin/env bash
# M0 probe: install this repo's marketplace plugins at session start (cloud only).
[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0
{
  claude plugin marketplace add "https://github.com/Vesper14916/web-coding-skill.git#claude/intelligent-dijkstra-4rulbc"
  claude plugin install m0-probe-a@web-coding-skill
  claude plugin install m0-probe-b@web-coding-skill
} >"${TMPDIR:-/tmp}/m0-hook.log" 2>&1
echo "m0 hook ran: $(tail -1 "${TMPDIR:-/tmp}/m0-hook.log")"
