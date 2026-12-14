# Machine-readable interface

`taskbook` was built for a human typing at a prompt: colored output, interactive
notices, `process.exit` on the first validation failure. That is a poor contract
for an agent. This branch adds a second face to the same binary so a program can
drive it without parsing prose.

Nothing here needs a model, a network call or an API key. The CLI stays offline
and file-backed; the interface is simply predictable.

## Quick start

```sh
tb --json                        # board view as JSON
tb --json -l pending             # pending tasks only
tb --json -t --dedupe --stdin @work "Fix the login redirect"
tb --json --id 3 -p 3            # high priority
tb --json -c 1,2,3               # check three tasks
tb --json --dry-run -d 4         # show what would be deleted
tb --schema                      # full command and flag manifest
```

## Contract

| Property | Guarantee |
| --- | --- |
| stdout | exactly one JSON document when `--json` is set, nothing else |
| stderr | untouched in JSON mode; diagnostics never mix with payloads |
| colors | disabled in JSON mode; the update check is skipped when not a TTY |
| prompts | none; the CLI never waits for input unless `--stdin` is passed |
| exit code | `0` ok, `1` rejected by data, `2` bad invocation, `3` internal |
| idempotency | only `--task`/`--note` with `--dedupe`; see the toggles below |

Exit codes are stable; check the code, not the message.

## Envelope

Success:

```json
{
  "ok": true,
  "command": "task",
  "data": {
    "item": {"id": 4, "type": "task", "description": "Fix the login redirect", "boards": ["@work"], "priority": 3, "complete": false, "inProgress": false, "starred": false, "createdAt": "Mon Dec 14 2026", "createdAtMs": 1797210786673},
    "items": [ ... ],
    "writes": 1
  },
  "meta": {"version": "0.3.0", "dryRun": false, "timestamp": "2026-12-14T01:13:06.673Z", "storage": "/home/you/.taskbook/storage/storage.json", "durationMs": 1}
}
```

Failure:

```json
{
  "ok": false,
  "command": "check",
  "error": {"code": "INVALID_ID", "message": "Unable to find item with id: 99.", "details": {"ids": [99]}},
  "meta": {"version": "0.3.0", "dryRun": false, "timestamp": "..."}
}
```

`data` always carries `items` (possibly empty) plus the keys listed per command
in `tb --schema`. `writes` is the number of storage writes performed; it is `0`
under `--dry-run`, which also sets `data.dryRun`.

Error codes: `MISSING_ID`, `INVALID_ID`, `INVALID_IDS_NUMBER`,
`INVALID_PRIORITY`, `MISSING_DESC`, `MISSING_BOARDS`, `INVALID_FLAG_VALUE`,
`INVALID_DIRECTORY`, `STORAGE_CORRUPT`, `INTERNAL`.

## Item shape

```json
{
  "id": 4,
  "type": "task",
  "description": "Fix the login redirect",
  "boards": ["@work"],
  "priority": 3,
  "complete": false,
  "inProgress": false,
  "starred": false,
  "createdAt": "Mon Dec 14 2026",
  "createdAtMs": 1797210786673
}
```

Notes carry `"type": "note"` with `priority`, `complete` and `inProgress` set to
`null`. Boards keep their `@` prefix, matching what the CLI accepts as input.

## Flags added for agents

| Flag | Purpose |
| --- | --- |
| `--json` | emit the envelope above instead of human output |
| `--schema` | print the command manifest, flag list and exit codes as JSON |
| `--dry-run` | compute the change, report it, write nothing |
| `--stdin` | append stdin to the description; avoids shell quoting problems |
| `--id <id>` | target one item for `--edit`, `--move`, `--priority` |
| `--ids <list>` | comma or space separated ids for the bulk commands |
| `--dedupe` | with `--task`/`--note`, return the existing item and `created: false` |

`--json --help` and `--json --version` also return JSON, so a caller that appends
`--json` to every invocation never receives human text.

## Rules that matter

- `--check`, `--begin` and `--star` **toggle** state. They are not setters. Read
  the item first, then decide whether to call them.
- `--clear` deletes every completed task across all boards. Confirm with a read
  before using it, and prefer `--dry-run` first.
- Deleting archives the item; `--restore` brings it back **with a new id**. Read
  the returned `restoredIds` instead of assuming the old id.
- `--move` replaces the board list of an item, it does not append. Include the
  boards you want to keep.
- `--dry-run` on `--restore` previews ids that may collide, because nothing is
  written between iterations. Treat the ids as illustrative.

## Typical agent loop

```sh
tb --json -l pending                      # 1. read
tb --json --id 7 -p 3                     # 2. act on a specific id
tb --json --dry-run -d 7                  # 3. preview destructive work
tb --json --id 7 -e Clarify acceptance criteria
```

## Tests

```sh
npm run test:agent
```

The suite runs the real binary against a temporary `TASKBOOK_DIR` and asserts
the envelope, the exit codes, deduplication, stdin handling, board de-duplication
and the `--schema` manifest. It needs Node 18 or newer.
