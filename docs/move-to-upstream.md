# Moving to the main repo

All work on `structs.sh` since September happens in the fork,
`gyoumi/structs.sh`. This plan moves it back to the main repo,
`devsoc-unsw/structs.sh`: the fork's `dev` becomes upstream's `dev`,
production serves it, and new work is planned, reviewed and merged upstream.

Before anything moves, the fork holds everything upstream has. Otherwise
the move would delete other people's work, such as the subcom's graph
visualiser.

None of the decisions below are final. Change this document when they change.

## Where things stand

As of 17 December 2026:

- **Upstream's `dev` and `staging` are both inside the fork's `dev`.** The
  fork branched at `68b98a9e` and has added 50 commits since. Upstream's
  `dev` hasn't moved in that time.
- **The fork's `dev` differs from upstream's in 805 files**, with about
  110,000 lines added and 25,000 removed. It deletes the GDB debugger and
  Grafana, swaps npm for pnpm, and adds the wasm debugger, Structs CRUMBS,
  the hash table, the heap, Rust crates, Playwright, Vitest, CI checks and
  agent config.
- **The fork's account can read upstream but can't push to it.** Every
  upstream change is a PR from the fork, and a DevSoc maintainer merges it.
- **A push to upstream's `dev` deploys production**, and a push to `staging`
  deploys staging (`.github/workflows/docker.yml`).

Open upstream work the fork doesn't have. PR numbers in this plan are
upstream's:

| Upstream PR or branch | What it is | Plan |
|---|---|---|
| #871 `graphs-master` | The subcom's graph visualiser | Into the fork. See [`graphs.md`](graphs.md) |
| #862 vite 8.1.6, #855 react-router-dom 6.30.6, #820 axios 1.20.0, #823 ws 8.23.0, #825 uuid 11 | Security updates. The fork's lockfile has vite 8.0.16, react-router-dom 6.30.3, axios 1.15.2, ws 8.20.0 and uuid 10.0.0 | Same versions in the fork's `pnpm-lock.yaml` |
| #864 certifi, #865 urllib3, #866 wcmatch | Security updates to the docs site's Python packages | Same versions in the fork's `docs/uv.lock` |
| Renovate's radix-ui, pigment-css, eslint and svg.js updates | Minor updates against upstream's `package-lock.json`, which the fork deleted | Left to the fork's Renovate config (see [`roadmaps.md`](roadmaps.md)) |
| #857, #860 `feat-record-visual-*` | Linked list snapshots with their operation history, stored by a new Node server in Postgres. About 8,900 lines | A decision with the author (step 1c) |
| #845 `808-create-notification-hook` | A notification hook for `CreateLink.tsx` and `Saving.tsx` | Neither file exists in the fork. Ask the author to close it |
| #722 draft tree visualisation, #688 draft socket IPC | Both are for the GDB debugger | The fork deleted the GDB debugger. Ask the authors to close them |
| Branches with no PR (`vite_6`, `setup_zac`, `735-implement-avl-tree-deletion---part-1` and others) | Old work | Check each with its author, then delete it |

## Steps

```
1. The fork has everything ──► 2. Upstream is ready ──► 3. Staging ──► 4. Production ──► 5. Work moves upstream
```

### 1. The fork has everything

**Done when** every upstream branch with open work is merged into the
fork, superseded, or closed by its author, and the table above says which.

#### 1a. Graphs

Either #871 merges into upstream's `dev` and the fork merges upstream's
`dev`, or the fork merges `graphs-master` directly into its `graphs` branch.
Both bring the subcom's commits with their authors.

**Recommendation:** ask the subcom to merge #871 upstream first. Then the
fork takes it with one merge of upstream's `dev`, and the rule "upstream's
`dev` is inside the fork's `dev`" stays true, so step 3's PR has nothing of
upstream's to undo. [`graphs.md`](graphs.md) carries on from there. If #871
is likely to wait for weeks, merge `graphs-master` into the fork instead, and
close #871 once step 4 lands.

#### 1b. Security updates

One fork PR with the same versions as upstream's eight security PRs, in
`pnpm-lock.yaml` and `docs/uv.lock`, through the `bot-pr` checks.

#### 1c. Snapshots (#857, #860)

These add a server to store linked list snapshots. The fork has no server for
the visualisers. Its share links put the structure in the URL, and its
Postgres belongs to the CRUMBS game server. Three ways forward:

- **Leave them out.** URL share links already cover sharing a structure.
  Snapshots with operation history come back later if they're wanted.
- **Rebuild them in the fork** as routes on `crumbs-server`, which already
  has Postgres and a deployment plan, covering every visualiser and not only
  linked lists.
- **Merge them as they are.** This brings a second backend and a second
  database into the deployment.

**Recommendation:** decide with the author, and lean towards leaving them
out for the move and rebuilding them on `crumbs-server` afterwards. Either
way the decision is written here before step 3.

#### 1d. Close the rest

Ask the authors of #845, #722, #688 and the branches with no PR to close or
delete them, saying which part of the fork replaces their work.

### 2. Upstream is ready

**Done when** a DevSoc maintainer has agreed to the move, upstream's settings
match the fork's, and the deployment changes are ready to apply.

- **Agreement.** Walk a maintainer and the subcom leads through what the
  fork changes (the table under "Where things stand") and this plan. The
  GDB debugger's deletion, pnpm, Rust and the agent config each change how
  contributors work.
- **Write access** for whoever runs steps 3 to 5, or a maintainer who merges
  each step when asked.
- **The merge method.** The big PR merges with a merge commit, not a squash,
  so the fork's history and upstream's join. A squash would make every later
  sync between them conflict. Upstream has to allow merge commits for that
  PR.
- **Settings**, copied from the fork:
  - The `dev` ruleset requiring `e2e`, `sanity-client`,
    `sanity-instrumenter`, `sanity-e2e`, `repo-checks` and `pr-rules`, with
    force-pushes blocked.
  - Squash merges for everything after the big PR.
  - The waiver labels `human-approved`, `no-test-needed` and `removal-ok`.
  - Copilot code review, next to CodeRabbit if DevSoc keeps it.
- **Deployment**, from the "Deployment" section of
  [`roadmap.md`](roadmap.md):
  - Remove the GDB debugger's Deployment, Service and `/dapi` route in
    DevSoc's deployment repo.
  - Add the Cloudflare cache rule for `structs.sh/assets/*`.
  - Remove the QEMU step from `docker.yml`, since only amd64 images are
    built.
- **CRUMBS in production.** The `/crumbs` page needs `crumbs-server`, which
  isn't in the Deploy workflow yet. Without it the page shows its
  "unavailable" state. Decide between deploying the game server with the
  move (its Deployment, Postgres, secrets and CronJobs) and hiding CRUMBS
  from the landing page until it's deployed.

### 3. Staging

**Done when** staging serves the fork's `dev`, and the smoke checks pass on
it.

- Open one PR from the fork's `dev` into upstream's `staging`.
- After it merges and deploys, check staging by hand and with the smoke run
  from [`roadmaps.md`](roadmaps.md): the landing page loads, each visualiser
  runs an operation, the debugger compiles and steps through an example, and
  CRUMBS loads (or is hidden, per step 2).
- Try the debugger on a first visit with an empty cache, to see how long the
  27 MB compiler takes through Cloudflare.

### 4. Production

**Done when** production serves the fork's `dev` and the GDB server is gone
from DevSoc's cluster.

- Freeze the fork's `dev`: no merges between this PR opening and merging.
- Merge upstream's `dev` into the fork's `dev` once more, in case it moved.
- Open one PR from the fork's `dev` into upstream's `dev`, merged with a
  merge commit.
- Apply the deployment repo changes from step 2 once the new client is live.
- Check production as staging was checked.

This finishes stage 0 of [`roadmap.md`](roadmap.md).

### 5. Work moves upstream

**Done when** new branches and PRs go to `devsoc-unsw/structs.sh`, and the
fork is archived.

- **Branches in progress** (`visualiser-rewrite`, `graphs`, `bombadil`,
  hash table v2) are pushed to upstream and their open PRs reopened there.
  Branches can't be pushed to upstream without write access, so this waits
  on step 2.
- **Issues.** GitHub only transfers issues between repos with the same
  owner, so the fork's open issues are opened again upstream, each linking
  the original.
- **Links and pins.**
  - snitch pins the `crumbs` crates by git rev. Point it at upstream's URL,
    in a matching snitch PR.
  - Change links to `gyoumi/structs.sh` in the docs to upstream, where the
    same PR exists there, and leave links to merged fork PRs as they are.
- **Agent instructions.** Every rule, skill and memory that says "PRs go to
  the fork" changes to upstream.
- **Archive the fork** on GitHub, read-only, so its PRs and reviews stay
  readable.

## Open questions

1. Who at DevSoc merges steps 3 and 4, and does the fork's account get write
   access?
2. Does #871 merge upstream first (1a)?
3. What happens to the snapshot PRs (1c)?
4. Is CRUMBS deployed with the move, or hidden until the game server is
   (step 2)?
5. Do subcom members need a session on the new setup (pnpm, Rust, the wasm
   builds, the e2e suite) before step 5?
