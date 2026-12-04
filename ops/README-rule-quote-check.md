# rule-quote-check (IDHAW-WRONG-LAW-P0 (4) Part B) — staged, not loaded
Weekly (Sun 06:00) launchd job: `ops/rule-quote-check.sh` runs `guards/rule-quote-check-cli.ts` for each ruleSites repo and writes only its status file; it never commits or pushes.
CONTROL loads it: `cp ops/com.ops.rule-quote-check.plist ~/Library/LaunchAgents/ && launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.ops.rule-quote-check.plist`.
Dry run first: `ops/rule-quote-check.sh --dry-run` (fetches, writes nothing). Log: ~/ops/logs/rule-quote-check.log.
Roll back: `launchctl bootout gui/$(id -u)/com.ops.rule-quote-check && rm ~/Library/LaunchAgents/com.ops.rule-quote-check.plist`.
