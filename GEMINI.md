# GEMINI.md — Fleet's Mercy

## 1. Hard Architectural Rules (Non-Negotiable)
- **Zero Mock Data / Zero Hardcoding:** Never stub fake balances, fake players, or hardcoded unit stats/rules. All configs live in PostgreSQL (`sp_rulesets`, `sp_unit_configs`, `sp_resources`, `sp_cluster_variants`) and load into thread-safe in-memory caches (`db.SPCache`).
- **Pure FlatBuffers Over WebSockets:** No JSON-over-WebSocket hybrids for 60Hz rooms. Each game mode gets its own dedicated, self-contained schema (`schemas/<mode>.fbs`) so `schemas/game_state.fbs` never bloats.
- **Integer Cents Only:** All currency values (`balance_cents`, `base_cost_cents`, `payout_cents`, `delta_cents`) must be `int64` / `BIGINT` cents. Never use floats for money.
- **Protect the 60Hz Tick:** Never run synchronous PostgreSQL queries (including `SELECT ... FOR UPDATE`) inside the 16ms physics loop.
- **Strict Mode Isolation:** Keep each game mode self-contained.
- **Idempotent Migrations:** All DB schema changes go into numbered files in `backend/migrations/` using `IF NOT EXISTS` and `ON CONFLICT DO NOTHING`.
- **Frontend Performance & UI Boundaries:**
  - Do **not** alter WebGL rendering pipelines, FlatBuffers decoding, or Zustand telemetry subscriptions.
  - Keep `z-index` layering clean so Base UI Portals (`Tooltip`, `Select`, `Dialog`, `Popover`) always render above the WebGL `<canvas>`.
  - Gate `react-hotkeys-hook` match shortcuts whenever a `shadcn/ui` `<Dialog>` is open.

---

## 2. Token-Saving & Output Rules
- **Be Concise:** No preamble, no filler, no repeating unchanged code. Keep explanations tight and technical.
## 2. Token-Saving & Output Rules
- **Scoped Reads Only:** Read only the exact file(s) needed for the current step—avoid recursive directory dumps or reading `node_modules` / lockfiles. When locating files, read `REPO_MAP.md` first instead of running `find` or `ls -R`.
- **Keep `REPO_MAP.md` Current (Structural Changes Only):** Whenever a step creates, moves, renames, or deletes files/folders (or adds a new `backend/migrations/` file), apply a minimal surgical diff to `REPO_MAP.md` before finishing the step. Do **not** touch `REPO_MAP.md` for content-only edits, and never rewrite the whole file.
- **Targeted Edits:** Use surgical diffs for existing files; only output full drop-in files when creating them for the first time.
- **No Unnecessary Roadmap Rewrites:** Only check off `[x]` items in `space_pirates_design.md` via small targeted edits or batched at the end of a phase. Never rewrite large markdown files to flip a single checkbox.

---

## 3. Workflow & Execution Rules
- **Plan Before Editing:** Briefly state the affected file(s), key design trade-offs, and edge cases, then wait for explicit user confirmation before writing or modifying code.
- **One Micro-Step Per Turn:** Work strictly one file or tightly coupled component group at a time following the active design roadmap. Do not jump ahead.
- **Safe Local Verification:** Run scoped local checks after edits, state what you are running, and report only pass/fail plus any error lines—do not paste verbose build logs.
- **Forbidden Actions (Require Explicit Request):** Never run `git push`, SSH commands, `cloudflared` changes, or destructive SQL (`DROP`, `TRUNCATE`, `DELETE` on prod data).

---

## 4. CLI Execution & Command Discipline

### User-Executed Commands (DO NOT RUN AUTONOMOUSLY)
Never execute the following via the shell tool. Output the exact command(s) in a single code block for the user to run in a separate terminal and wait for confirmation before proceeding:
- **Package & dependency management:** `npm install`, `npm ci`, `go get`, `go mod init`, `go mod tidy`
- **Directory scaffolding & boilerplate:** `mkdir -p`, template generators, `shadcn` CLI init/add commands
- **Git operations:** `git status`, `git add`, `git commit`, `git push`, `git checkout`
- **Long-running processes:** dev servers (`npm run dev`, `go run`), database daemons, or Cloudflare Tunnels

## 5. Post-Step Checklist
- If files/folders or migrations were added, moved, renamed, or deleted, update `REPO_MAP.md` via surgical diff.
- Report **token usage** for the step.
- Explicitly state **`STEP COMPLETE`** when the entire step and its verification pass.

### CLI-Permitted Verification Commands (Quiet & Scoped Only)
You may run fast, targeted verification commands **only** when validating code you just edited:
- Scoped Go builds: `cd backend && go build ./cmd/server`
- Scoped Go tests: `cd backend && go test ./internal/<pkg>/...`
- FlatBuffers schema checks: `flatc` verification on modified `schemas/<mode>.fbs`
- Frontend type & bundle checks: `npx tsc --noEmit` and `npm run build` (verify both player and admin flags whenever admin files are touched)

**Output Cap Rule:** Always pass quiet flags (`-q`, `--silent`) or pipe potentially verbose output through `| tail -n 30` so terminal logs do not bloat the context window.

### Turn Discipline
- Batch related user-executed commands into a single instruction block rather than triggering one-command-per-turn round trips.
- Wait for explicit user confirmation after proposing file structures or shell commands before writing code.

---

## 5. Post-Step Checklist
- Report **token usage** for the step.
- Explicitly state **`STEP COMPLETE`** when the entire step and its verification pass.

## when a round of updates is complete, announce that it is done


---

## Commands for pi-remote access
**Not For You. The commands for pi-remote access are written here for my use**

```bash
ssh pi-remote
sudo systemctl daemon-reload
sudo systemctl restart space-pirates-arena
sudo systemctl status space-pirates-arena
systemctl list-units --type=service --state=running

## 6. Common Local Commands
```bash
# Verify Go server builds cleanly
cd backend && go build ./cmd/server

# Verify frontend TypeScript types
npx tsc --noEmit

# Verify frontend production build
npm run build
```
