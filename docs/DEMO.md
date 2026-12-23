# Demo video — cut is ready (2:01)

The ≤3:00 cut lives at:

- `C:\Users\akash\Downloads\GraveShift-NightShift-demo.mp4`
- `C:\Rishabh\Hackathons\nightshift\demo-video\GraveShift-NightShift-demo.mp4`

**1920×1080 · H.264 + AAC · 2:01 · ~13 MB.** Upload this file to **YouTube unlisted**. Paste that URL on the form. Do **not** upload the 6h tape.

Source TUI tape: `C:\Users\akash\Downloads\recording.mp4` (46s of the 6h 34m mermaid shift, elapsed overlay 1h07 → 6h23).

## Timeline

| Time | Beat | What judges see |
| --- | --- | --- |
| 0:00–0:05 | Title | Grave Shift · Tirion · Omega · Sonar Passed · 6h 34m |
| 0:05–0:13 | GitHub README | https://github.com/Team-Chappal/graveshift · MIT · proof table |
| 0:13–0:26 | SonarQube Cloud | Quality gate **Passed** · 0 issues · 0.4% dup · security A |
| 0:26–1:12 | Overnight TUI | GRAVE SHIFT LIVE · Omega Autopsy/Surgeon · `tirion --prompt --fail-on-ask` · groq/freepi/gemini/openrouter failover · elapsed 6h23 |
| 1:12–1:32 | Pull the plug | `npm run demo:resume` · **PASS** · 2 terminal before kill → 3 resumed · four assertions |
| 1:32–1:55 | Morning report | 48 autopsied · 25 parked · 0 draft PRs · 96 timeouts · fail-closed |
| 1:55–2:01 | End card | repo · `npm test && npm run demo:resume` · `runs/gs-20261222-060508.jsonl` |

## Voiceover (already mixed, first 48s)

> Green gates that lie — silencers that keep CI green. Grave Shift is an Omega crew built with Tirion. Scout finds them, Autopsy proves them at zero LLM cost, headless Tirion is the only writer, Gate refuses to ship junk. Six hours thirty-four minutes unattended on mermaid. Pull the plug: kill, new process, zero repeated work. Morning report is honest: forty-eight autopsied, twenty-five parked, no fake PRs.

Captions carry the rest of the cut.

## Re-cut (if you must)

From `C:\Rishabh\Hackathons\nightshift`:

```powershell
python demo-video\assemble.py
Copy-Item -Force demo-video\GraveShift-NightShift-demo.mp4 $env:USERPROFILE\Downloads\GraveShift-NightShift-demo.mp4
```

## Do not

- Submit the 6h file as the demo
- Invent PRs
- Go past 3:00
- Commit the MP4
