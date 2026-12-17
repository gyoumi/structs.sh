# Moving to the main repo

All work on `structs.sh` since September happens in the fork,
`gyoumi/structs.sh`. This plan moves it back to the main repo,
`devsoc-unsw/structs.sh`: the fork's `dev` becomes upstream's `dev`,
production serves it, and new work is planned, reviewed and merged upstream.

Before anything moves, the fork holds everything upstream has. Otherwise
the move would delete other people's work, such as the subcom's graph
visualiser.

Everything that reaches upstream's `dev` has to be safe for production,
because a push there deploys it. That covers the fork's `dev` on the day it
moves, and every merge after. Unfinished work waits on its own branch until
it's ready.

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
- **One person has full control of upstream**, the same person who runs the
  fork, so no one else has to agree to or merge any step. The `gyoumi`
  account that runs the fork's `gh` and git has read access to upstream
  only, so it needs admin rights there first (step 2).
- **Upstream's one ruleset blocks force-pushes to `dev` and deleting it.**
  It doesn't require PRs or checks, so a fast-forward push to `dev` is
  allowed.
- **A push to upstream's `dev` deploys production**, and a push to `staging`
  deploys staging (`.github/workflows/docker.yml`).

Open upstream work the fork doesn't have. PR numbers in this plan are
upstream's:

| Upstream PR or branch | What it is | Plan |
|---|---|---|
| #871 `graphs-master` | The subcom's graph visualiser | Into the fork first, rebuilt on the fork's parts, then upstream with the move (1a). See [`graphs.md`](graphs.md) |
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

**Decided:** #871 comes into the fork first, so the graph can be rebuilt on
the fork's parts and UI before anyone uses it in production. #871 isn't
merged into upstream's `dev` as it is.

- The fork merges `upstream/graphs-master` into its `graphs` branch, which
  keeps the subcom's commits under their names. Part 1 of
  [`graphs.md`](graphs.md) then rebuilds and tests it there.
- The subcom does further graph work on the fork's `graphs` branch, not on
  `graphs-master`. If `graphs-master` moves anyway, merge it into `graphs`
  again.
- `graphs` merges into the fork's `dev` at the end of part 1, once it's
  safe for production. That PR uses a merge commit, not the fork's usual
  squash, so the subcom's commits reach `dev`. The fork's ruleset allows
  only squash merges, so allow merge commits for that one PR.
- The move waits for this. When the fork's `dev` lands upstream in step 4,
  it contains #871's head commit (`0f933fa0`), so GitHub should mark #871 as
  merged. If it doesn't, close #871 with a link to the commit.

#### 1b. Security updates

One fork PR with the same versions as upstream's eight security PRs, in
`pnpm-lock.yaml` and `docs/uv.lock`, through the `bot-pr` checks. Upstream's
eight PRs are closed after step 4, since the fork has no `package-lock.json`
for them to change.

#### 1c. Snapshots (#857, #860)

Zack's two PRs, both open since September and October. A user saves a
linked list and gets a share link. The link opens the list's starting
values, each operation applied to it in order, and the result. A new Node
server in `server/` stores them in Postgres, checks that the operations
really produce the result, and deletes old snapshots on a schedule. #860
builds on #857 and adds a docs page. #857 lists its own unfinished work:
the client side of recording the history, matching the server's format,
and failing lint and type checks.

The fork has no server for
the visualisers. The fork has no server for
the visualisers. Its share links put the structure in the URL, and its
Postgres belongs to the CRUMBS game server. Three ways forward:

- **Leave them out.** URL share links already cover sharing a structure.
  Snapshots with operation history come back later if they're wanted.
- **Rebuild them in the fork** as routes on `crumbs-server`, which already
  has Postgres and a deployment plan, covering every visualiser and not only
  linked lists.
- **Merge them as they are.** This brings a second backend and a second
  database into the deployment.

**Recommendation:** leave them out for the move, tell the author why, and
rebuild them on `crumbs-server` afterwards if they're wanted. Write the
decision here before step 3.

#### 1d. Hide CRUMBS

**Decided:** CRUMBS stays out of production until its infrastructure is
set up (the game server's Deployment, Postgres, secrets and CronJobs).
Until then its page would only say "unavailable".

Hiding it is simpler than moving it to its own branch. The game's code is
merged into `dev` across many PRs, and the hash table and heap run on the
same `crumbs` engine, so a branch would mean reverting all of that and
conflicts every time `dev` moves.

**Recommendation:** a build setting that leaves out the `/crumbs` route and
the landing page's CRUMBS entries (`HeroSection.tsx` and
`StructurePicker.tsx`). The Deploy workflow builds with it off, and local
builds and CI build with it on, so the CRUMBS e2e tests keep running. An
e2e test checks the landing page has no CRUMBS entry when it's off. When
the game server deploys, the Deploy workflow turns it on.

#### 1e. Close the rest

Close #845, #722 and #688, and delete the branches with no PR, each with a
comment naming the part of the fork that replaces it. Tell their authors
first, so nobody loses work they meant to finish.

### 2. Upstream is ready

**Done when** the `gyoumi` account has admin rights upstream, the fork's
settings are written down ready to copy, the subcom knows what changes, and
the deployment changes are ready to apply.

- **Admin rights for `gyoumi`** on `devsoc-unsw/structs.sh`, so steps 3 to 5
  can run from the same account and the same clone as the fork.
- **How the fork lands: a fast-forward push.** Upstream's `dev` and
  `staging` are inside the fork's `dev`, so pushing the fork's `dev` to them
  moves each branch forward without a merge commit or a squash. Upstream
  ends up with the fork's commits exactly, with the same hashes, so the
  fork's branches can be pushed upstream later without conflicts. A squash
  would make every later sync conflict. The push stays a fast-forward only
  while upstream's `dev` is inside the fork's, which step 1 and the freeze in
  step 4 keep true.
- **Tell the subcom.** What the fork changes (the table under "Where things
  stand") and when the move happens. The GDB debugger's deletion, pnpm, Rust
  and the agent config each change how contributors work.
- **Settings**, copied from the fork, added after the push so the push
  isn't blocked by them:
  - The `dev` ruleset requiring `e2e`, `sanity-client`,
    `sanity-instrumenter`, `sanity-e2e`, `repo-checks` and `pr-rules`, with
    force-pushes blocked.
  - Squash merges only.
  - The waiver labels `human-approved`, `no-test-needed` and `removal-ok`.
  - Copilot code review, next to CodeRabbit if DevSoc keeps it.
- **Deployment**, from the "Deployment" section of
  [`roadmap.md`](roadmap.md):
  - Remove the GDB debugger's Deployment, Service and `/dapi` route in
    DevSoc's deployment repo.
  - Add the Cloudflare cache rule for `structs.sh/assets/*`.
  - Remove the QEMU step from `docker.yml`, since only amd64 images are
    built.

### 3. Staging

**Done when** staging serves the fork's `dev`, and the smoke checks pass on
it.

- Push the fork's `dev` to upstream's `staging`:
  `git push upstream origin/dev:staging`. Git refuses it if it isn't a
  fast-forward, which would mean upstream's `staging` has something the fork
  doesn't.
- After it deploys, check staging by hand and with the smoke run
  from [`roadmaps.md`](roadmaps.md): the landing page loads, each visualiser
  runs an operation, the debugger compiles and steps through an example, and
  CRUMBS is hidden (1d).
- Try the debugger on a first visit with an empty cache, to see how long the
  27 MB compiler takes through Cloudflare.

### 4. Production

**Done when** production serves the fork's `dev` and the GDB server is gone
from DevSoc's cluster.

- Freeze the fork's `dev`, upstream's `dev` and `graphs-master`: no merges
  or pushes to any of them until the push.
- Check that everything on the fork's `dev` is safe for production: graphs
  part 1 is done, CRUMBS is hidden, and staging passed in step 3.
- Merge upstream's `dev` into the fork's `dev` once more, if it moved.
- Push the fork's `dev` to upstream's `dev`:
  `git push upstream origin/dev:dev`. Again, git refuses anything but a
  fast-forward.
- Apply the deployment repo changes from step 2 once the new client is live.
- Copy the fork's settings from step 2 to upstream.
- Check production as staging was checked.

This finishes stage 0 of [`roadmap.md`](roadmap.md).

### 5. Work moves upstream

**Done when** new branches and PRs go to `devsoc-unsw/structs.sh`, and the
fork is archived.

From here every merge into upstream's `dev` deploys production at once. A
feature that takes several PRs is built on its own parent branch (as
`graphs` and `visualiser-rewrite` already are) and merges into `dev` only
when it's finished and tested. Push a branch to `staging` to try it on a
real deployment first.

- **Branches in progress** (`visualiser-rewrite`, `graphs`, `bombadil`,
  hash table v2) are pushed to upstream and their open PRs reopened there.
  They share upstream's history after step 4, so they push as they are.
- **Remotes.** `origin` becomes upstream in the local clone, and the fork's
  `origin` becomes `fork` until it's archived.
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

1. What happens to the snapshot PRs (1c)?
2. Who makes the changes outside this repo? Removing the GDB server and
   its `/dapi` route happens in DevSoc's private `devsoc-unsw/deployment`
   repo, which `gyoumi` can't see, and the cache rule is in DevSoc's
   Cloudflare account.
