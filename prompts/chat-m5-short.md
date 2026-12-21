M5 only. Write src/surgeon.js and test/surgeon.test.js with write_file. Do not commit. Do not edit other files. Tests must inject a mock runner; never spawn real tirion.exe.

Exports: SurgeonError, buildFixPrompt, parseResultJson, chooseLane, fixItem.

buildFixPrompt({item,check,conventions}): include item id, file:line, kind, raw silencer, check cmd, exit code, redact(error) capped 2k, constraints: fix root cause; no new NOSONAR/eslint-disable/@ts-ignore/as any/.skip/.only; no deps/network/unrelated files; run check before finish. Throw SurgeonError if item.file or item.kind missing.

parseResultJson(text): parse result-json; return {sessionId, outcome, exitCode, finalText, usage, parsed}; invalid -> nulls, no throw.

chooseLane({modelLanes, cooldowns, now}): only FREE_LANE_ALLOWLIST from config.js; first lane not cooling; if all cooling {lane:null, waitUntil, reason:'all_lanes_cooling'}.

fixItem: build prompt; chooseLane; call runner({prompt,cwd,profile,model,timeoutSec}); never pass --allow-network or paid profiles. Max 2 attempts. exit 75 retry same lane; exit 1 retry next lane; two fails -> DEAD_LETTER; quota/429/RESOURCE_EXHAUSTED/rate limit -> cooldown and next lane or QUOTA_PAUSED. Success -> FIXED_PENDING_GATE with sessionId+usage. Default runner may wrap Omega CommandSubagentRunner inheritEnv:false; tests pass mock runner.

Tests: prompt redacts ghp_ token; chooseLane skips cooling and rejects fortytwo; parseResultJson; mock success; 75 then 0 same lane; 1 then 0 switches lane; two fails DEAD_LETTER; quota next lane.

Then: node --test test/surgeon.test.js until pass. Stop. Do not start M6.
