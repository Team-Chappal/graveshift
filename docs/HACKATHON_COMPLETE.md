# Night Shift — Complete hackathon brief (all pages merged)

Fetched 2026-12-20 from the full site:
- Overview: https://www.wemakedevs.org/hackathons/nightshift
- Judges: https://www.wemakedevs.org/hackathons/nightshift/judges → [JUDGES.md](JUDGES.md)
- Schedule: https://www.wemakedevs.org/hackathons/nightshift/schedule → [SCHEDULE.md](SCHEDULE.md)
- Rules: https://www.wemakedevs.org/hackathons/nightshift/rules → [RULES.md](RULES.md)
- Resources: https://www.wemakedevs.org/hackathons/nightshift/resources → [../RESOURCES.md](../RESOURCES.md)
- FAQ (in-page): https://www.wemakedevs.org/hackathons/nightshift#faq → [FAQ.md](FAQ.md)
- Raw HTML + text of every page: [raw/](raw/)

---

## Identity

- **Name:** Night Shift (WeMakeDevs)
- **Tagline:** "Build AI agents that work while you sleep"
- **When:** Dec 17–23, 2026 · Online (1 week)
- **Hacking starts:** Thu, Dec 17, 12:01 AM IST
- **Submissions close:** Wed, Dec 23, 11:59 PM IST
- **Winners announced:** Early January 2027
- **Audience:** Platform engineers, SREs, developers — open to everyone, anywhere
- **Teams:** Solo or up to 4; each person on one team; every member must register
- **Sponsors:** Sonar (Tirion / SonarQube) and Future AGI (Omega)
- **Prize pool:** $5,000 cash + bonus hardware/draws (below)
- **Cost:** Free (Tirion free in beta, Omega open-source Apache-2.0, SonarQube Cloud free for public projects; you pay for your own model usage or use Ollama/LM Studio local models free)

## The challenge

> In one line: pick a boring developer chore, and build AI agents that do it overnight without you.

Every dev team has jobs nobody wants to do: sorting new GitHub issues, updating old packages, fixing flaky tests, keeping docs up to date. AI agents can do these now. The hard part is trusting what they did while nobody was watching.

Build a small team of AI agents that does one of these jobs by itself, overnight — built so the work still holds up in the morning.

**Morning report example (07:00 AM, from the site):**

> Good morning. Here is what happened while you were asleep:
> - 12 new issues sorted and labelled
> - 3 packages updated, all checks passed
> - 1 flaky test fixed
> - 03:12 AM: the process stopped. 03:13 AM: picked up again from step 4 of 6
> - SonarQube quality gate: Passed
> - Needs you: 1 pull request to approve

### Two tools, two jobs

**Build it with Tirion.** Tirion is a free coding agent from Sonar. You use it to write your project. Code quality and security checks are built into how Tirion works, so the code it writes holds up. It also trims what the model has to read, which Sonar says cuts the cost of each attempt by 10–33%.

**Run it on Omega.** Omega is an open-source framework from Future AGI for teams of AI agents that run for hours or days. It saves your agents' progress as they work, so if something crashes at 3 AM, they carry on from where they stopped.

> The short version: Build it with Tirion, run it on Omega.

### How a night shift works (4 steps)

1. **Pick a chore.** A real developer job that keeps coming back — sorting issues, updating packages, etc.
2. **Build your crew with Tirion.** Use Tirion to write a small team of agents on Omega. SonarQube checks your code each time you push to GitHub.
3. **Clock out.** Start your agents and leave them alone. They need to run by themselves for at least 6 hours and keep a log of what they did.
4. **Pull the plug.** In your demo, stop the program mid-job and start it again. Your agents should carry on from where they stopped, not start over.

### What you need to submit (5 items)

1. A public GitHub repo with your project, started during the hackathon. README explains what your agents do and how to run them.
2. Your SonarQube Cloud project link, with the quality gate passing on your main branch.
3. A run log showing your agents worked on their own for at least 6 hours during the hackathon.
4. A demo video of 3 minutes or less showing Tirion building your project, your agents at work, and the pull‑the‑plug test.
5. A short feedback form on Tirion and Omega: what worked, what broke, what's missing.

### Official starter prompt (for Tirion in an empty folder)

> Create a new Node.js project for an Omega agent team. Install @future-agi/omega-core, @future-agi/omega-sdk and @future-agi/omega-memory from npm (never install anything from the @omega scope). Use github.com/future-agi/omega as the reference, especially examples/cookbook/39-crash-safe-workflow and examples/cookbook/41-nightly-scheduled-agent. Build two agents that work together on [describe your chore]. Save their progress to disk so a restarted process picks up from its last saved step, and write a timestamped log of every step to a runs/ folder. Add a README with setup steps and a .env.example file. Plan first, then build, and keep the SonarQube checks passing.

(Copied to [../prompts/tirion-starter-prompt.md](../prompts/tirion-starter-prompt.md))

## Prizes

Three cash prizes, two bonus prizes, plus a HomeView draw. Cash prizes are shared within the team; each team can win one of the three cash prizes, and any qualifying team can also win either bonus. If a prize can't be shipped to your country, you get the cash value instead.

| Prize | Award | Notes |
|---|---|---|
| Best use of **both** tools | **$1,500 cash** | Highest total score /100 |
| Best use of **Tirion** | **$1,000 cash** | Picked by Sonar (Tirion scores) |
| Best use of **Omega** | **$1,000 cash** | Picked by Future AGI (Omega scores) |
| Best Morning Report (bonus) | **AirPods 5 for every team member** | Funniest / smartest / most useful handover report; judged by WeMakeDevs |
| Best social media post (bonus) | **Keychron mechanical keyboard** | Post on **both X and LinkedIn**, tag Sonar + Future AGI + WeMakeDevs in both, before submissions close; add links to submission |
| Star Omega draw (bonus) | **Apple HomeView** | Star [future-agi/omega](https://github.com/future-agi/omega) before submissions close; one random registered participant wins |

Social tags — X: [@SonarSource](https://x.com/SonarSource) [@FutureAGI_](https://x.com/FutureAGI_) [@WeMakeDevs](https://x.com/WeMakeDevs) · LinkedIn: [Sonar](https://www.linkedin.com/company/sonarsource/) [Future AGI](https://www.linkedin.com/company/futureagi/) [WeMakeDevs](https://www.linkedin.com/company/wemakedevs)

Morning‑report format ideas from the site: Slack/Discord message, short email digest with links, one‑page dashboard, voice note, comic‑strip recap. Tip: *"Keep it short and honest. A report that admits what went wrong beats one that only shows the wins."*

### How to win

To win **any** prize, your project has to use **both** tools. A project that only uses one can't win.

**Step 1 — Qualify:** built with Tirion + repo connected to SonarQube + quality gate passing on main; agents on Omega running ≥6h unattended with a log; passes the pull‑the‑plug test; demo video ≤3 min showing all of the above.

**Step 2 — Get scored:** finalists scored /100 by Sonar, Future AGI and WeMakeDevs. Highest total → Best use of both. Sonar picks Best use of Tirion, Future AGI picks Best use of Omega.

### Good / Better / Best (tools working together)

1. **Good** — You built it with Tirion and it runs on Omega.
2. **Better** — Your Omega agents also read SonarQube results (failed checks / open issues) and act on them.
3. **Best** — Your Omega agents hand every code change to Tirion, and nothing gets merged until SonarQube passes it. Tirion makes sure the code is right, Omega makes sure the work keeps going.

Tip: Tirion can run headless via `tirion --prompt`, so agents can call it like any command. Omega cookbook Recipe 52 shows how to run a coding agent as a worker.

### The 9 official idea tracks

1. **Tech debt night crew** — Omega agents read SonarQube issues nightly, pick safe ones, hand to Tirion to fix, keeping the gate green.
2. **Dependency night watch** — agent spots outdated/vulnerable packages, Tirion updates them, PR only opens when checks pass.
3. **Flaky test hunter** — agents rerun tests overnight, find random failures, Tirion fixes them.
4. **Issue triage desk** — Omega team labels new GitHub issues, spots duplicates, tries to reproduce bugs; Tirion drafts fixes for simple ones.
5. **Overnight incident watcher** — agents watch logs, write a short note on what went wrong; Tirion drafts a SonarQube‑checked fix for morning approval.
6. **Docs drift fixer** — after each merge, agent compares code with docs, Tirion updates wherever they no longer match.
7. **Pull request babysitter** — agents watch open PRs; when a check fails, Tirion fixes it and pushes again.
8. **Alert triage desk** — agents watch overnight alerts and group noisy ones; Tirion drafts a fix/runbook update checked by SonarQube.
9. **Config drift checker** — agents compare Kubernetes/Terraform config with what's running; Tirion opens a fix PR, checked by SonarQube.

(Feasibility ranking for this window: [../IDEAS.md](../IDEAS.md))

## Get started (7 steps, from the site)

1. **Install Tirion.** Easiest: desktop app from the Tirion site. Terminal (macOS/Linux): `curl -fsSL https://raw.githubusercontent.com/tirioncode/tirion/main/install.sh | sh` — Windows: PowerShell command on the Tirion site. Pick a model: API key, ChatGPT/GitHub Copilot sign‑in, or free local Ollama model. → [Get Tirion](https://fandf.co/4fYVui1)
2. **Install Omega** (Node ≥ 22.18): `npm i -g @future-agi/omega` → `omega setup` → `omega init my-night-shift`. As a library: `npm install @future-agi/omega-core @future-agi/omega-sdk @future-agi/omega-memory`.
3. **GitHub + SonarQube.** Create a public repo; sign up for SonarQube Cloud with GitHub (free for public projects) and import the repo.
4. **Build your crew.** Open Tirion in your project folder, describe the chore, plan first, then build. Commit as you go.
5. **Start your night shift.** Run agents unattended ≥6 hours; save the log in `runs/`.
6. **Pull‑the‑plug test.** Stop mid‑job (e.g. close terminal), restart, confirm resume from last saved step. Record it.
7. **Submit** by Dec 23, 11:59 PM IST: repo, SonarQube link, demo video, feedback form (+ social links if entering that bonus).

## Judging

Process: (1) every submission checked by WeMakeDevs for the basics; (2) shortlist by WeMakeDevs; (3) finalists scored /100 by Sonar + Future AGI + WeMakeDevs — judges run the pull‑the‑plug test themselves on top finalists.

| Pts | Criterion | Judged by |
|---|---|---|
| 25 | How well you used Tirion & SonarQube — Tirion central, SonarQube issues found/fixed visibly, gate passing on real code (not a near‑empty repo) | Sonar |
| 25 | How well you used Omega — clear agent roles handing work to each other, progress saved properly, no repeated work after restart, long unattended run with readable log | Future AGI |
| 20 | How well the two tools work together (Good/Better/Best) — **tie‑break criterion** | Sonar + Future AGI |
| 20 | Would a real team leave this running? Real chore, trustworthy work | WeMakeDevs |
| 10 | Demo video — clear in ≤3 min, shows both tools + pull‑the‑plug test | WeMakeDevs |

Best Morning Report bonus judged separately by WeMakeDevs (clear, useful, honest about what went wrong, fun to read); WeMakeDevs also picks Best social media post. Full judge panel (27 people): [JUDGES.md](JUDGES.md).

## Sponsors

### Tirion by Sonar
Free coding agent for desktop and terminal (macOS, Linux, Windows). Bring‑your‑own models from 31 providers or run local ones, mix them in one session. Code quality/security checks built into the agent loop; can verify work with SonarQube. Sonar's figures: 10–33% lower cost per attempt. Free while in beta.
Links: [Install](https://fandf.co/4fYVui1) · [Docs](https://www.tirioncode.com/docs/quickstart/) · [GitHub](https://github.com/tirioncode/tirion)

### Omega by Future AGI
Open‑source (Apache‑2.0) framework for agent teams that keep running for hours/days (TypeScript + Python). Agents hand work to each other, remember what they've done, run on a schedule, and pick up after a crash without repeating finished steps.
Links: [GitHub ⭐](https://github.com/future-agi/omega) · [Quickstart](https://github.com/future-agi/omega/blob/main/docs/public-docs/get-started/quickstart.md) · [Cookbook](https://github.com/future-agi/omega/blob/main/examples/cookbook/README.md)

## FAQ

Full Q&A (15 questions): [FAQ.md](FAQ.md). Headlines: open to everyone worldwide; solo or ≤4; no prior Tirion/Omega knowledge needed (kickoff stream + sponsor workshops, all recorded); both tools mandatory to win; other AI coding tools allowed but Tirion must be the main builder (list others in README); no employer code/data/secrets (personal repo, OSS fork, or sample app is fine); project must work on a real repo you're allowed to use (need not be production); "6 hours" = don't touch them for 6h straight — answering an agent counts as touching them; register via the site's Register button (every team member).

## Rules

9 short rules (teams, window, both tools, public licensed repo with README/no secrets, un‑weaken‑able SonarQube gate, ≥6h logged run, ≤3‑min demo + feedback form, no employer IP, no faked logs/staged demos/recycled projects): [RULES.md](RULES.md).

## Resources & help

All links: [../RESOURCES.md](../RESOURCES.md). Key ones — Omega cookbook recipes **39** (crash‑safe workflow), **41** (nightly scheduled agent), **45** (triage handoffs), **46** (planner/solver/verifier), **52** (coding‑agent CLI as worker); [Tirion docs](https://www.tirioncode.com/docs/) incl. headless automation + MCP.

Getting help: hackathon questions in the [WeMakeDevs Discord](https://discord.gg/wemakedevs) (Tirion + Omega channels); Tirion → [GitHub Discussions](https://github.com/tirioncode/tirion/discussions); Sonar → [Sonar Community](https://community.sonarsource.com/); Omega bugs → [GitHub Issues](https://github.com/future-agi/omega/issues).

## Source map (raw archive)

Verbatim page captures in [raw/](raw/) (`*.html` = page HTML as fetched, `*.txt` = extracted text):
`overview`, `resources`, `judges`, `schedule`, `rules`. WeMakeDevs site‑wide info (`/llms.txt`) summarized in the fetch session: 250k+ dev community, 40 countries, $400k+ prizes awarded historically — not hackathon‑specific.
