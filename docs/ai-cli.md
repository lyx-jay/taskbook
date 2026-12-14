# Machine-readable interface

`taskbook` was built for a human typing at a prompt: colored output, interactive
notices, `process.exit` on the first validation failure. That is a poor contract
for an agent. This branch adds a second face to the same binary so a program can
drive it without parsing prose.

The tool stays a tool. There is no model call, no API key, no MCP server and no
decision making inside the binary: the agent decides, the CLI executes.

## Quick start

```sh
tb --json                        # board view as JSON
tb --json -l pending             # pending tasks only
tb --json -t --dedupe --stdin @work "Fix the login redirect"
tb --json -t --input-json '{"description":"Fix the redirect","boards":["work"],"priority":3}'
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
| exit code | `0` ok, `1` rejected by data, `2` bad invocation, `3` internal or locked |
| idempotency | only `--task`/`--note` with `--dedupe`; see the toggles below |
| concurrency | mutating commands take a lock file and wait up to 5s; a lock older than 30s is treated as stale |
| config | read only; `~/.taskbook.json` is never created or rewritten, and `TB_CONFIG` / `--config` can point elsewhere |

Exit codes are stable; check the code, not the message. `meta.contract` and
`schema.contractVersion` both start at `1` so a caller can refuse to run against
a contract it does not understand.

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
`INVALID_PRIORITY`, `MISSING_DESC`, `MISSING_BOARDS`, `MISSING_PATH`, `INVALID_FLAG_VALUE`,
`INVALID_INPUT`, `INVALID_DIRECTORY`, `STORAGE_CORRUPT`, `CONFIG_CORRUPT`,
`STORAGE_LOCKED`, `INTERNAL`.

## Item shape

```json
{
  "id": 4,
  "type": "task",
  "description": "Fix the login redirect",
  "path": "/home/you/code/web",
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
`path` is the absolute folder of the repository the item belongs to, or `null`
when the item was not tied to a folder.

## Folder paths

Tasks and notes can carry the repository folder they belong to. This keeps a
global taskbook usable across many checkouts: the path is a field on the item,
not a board, so it does not interfere with board names.

```sh
tb --json -t --dedupe --path ~/code/web --input-json '{"description":"Fix the login redirect"}'
tb --json -l pending --path ~/code/web        # list one repository
tb --json --paths                             # group every item by path
tb --json --set-path --id 7 --path ~/code/web # move an item to another folder
```

`~` is expanded and relative values resolve against the current working
directory. The stored value is always absolute. A `--path` read filter matches
the folder and anything below it, so querying a repository root finds items
recorded from a subdirectory.
`--paths` returns `data.paths`, one `{path, total, pending, inProgress, complete,
notes}` summary per folder, with `path: null` for items without a folder.

## Flags added for agents

| Flag | Purpose |
| --- | --- |
| `--json` | emit the envelope above instead of human output |
| `--schema` | print the command manifest, flag list and exit codes as JSON |
| `--dry-run` | compute the change, report it, write nothing |
| `--stdin` | append stdin to the description; avoids shell quoting problems |
| `--id <id>` | target one item for `--edit`, `--move`, `--priority`, `--set-path` |
| `--ids <list>` | comma or space separated ids for the bulk commands |
| `--input-json <json>` | structured payload for the same commands; `-` reads it from stdin |
| `--limit <n>` | cap `data.items`; sets `data.total` and `data.truncated` when cut |
| `--fields <list>` | keep only the listed item fields in `data.items` |
| `--path <dir>` | record a folder path on `--task`/`--note`, or filter reads |
| `--paths` | group items by folder path |
| `--set-path` | update an item's folder path; requires `--id` and `--path` |
| `--config <path>` | config file to read; same as `TB_CONFIG` |
| `--dedupe` | with `--task`/`--note`, return the existing item and `created: false` |

`--json --help` and `--json --version` also return JSON, so a caller that appends
`--json` to every invocation never receives human text.

## Structured input

Positional arguments are ambiguous for a machine: a description containing `@` or
`p:3` is parsed as a board or a priority. `--input-json` removes that ambiguity.

```sh
tb --json -t --input-json '{"description":"Email @bob about p:3","boards":["work"],"priority":2}'
echo '{"description":"From stdin"}' | tb --json -n --input-json -
```

| Command | Payload |
| --- | --- |
| `--task`, `--note` | `{"description": string, "boards"?: string[], "priority"?: 1\|2\|3, "path"?: string}` |
| `--check`, `--begin`, `--star`, `--delete`, `--restore`, `--copy` | `{"ids": number[]}` or `{"id": number}` |
| `--edit` | `{"id": number, "description": string}` |
| `--move` | `{"id": number, "boards": string[]}`, plain names, `myboard` for the default |
| `--priority` | `{"id": number, "priority": 1\|2\|3}` |
| `--set-path` | `{"id": number, "path": string}` |

Invalid payloads fail with `INVALID_INPUT` and exit 2. `--input-json` and
`--stdin` cannot be combined.

## Output shaping

```sh
tb --json -l pending --fields id,description --limit 10
```

`data.total` and `data.truncated` appear only when `--limit` actually cut the
list. `data.groups` still lists every board in the view, so a truncated response
can name boards whose items were dropped. Unknown field names fail with
`INVALID_INPUT` instead of silently returning everything.

## Concurrency and config

Storage is a whole-file read-modify-write, so mutating commands hold
`<taskbook dir>/.lock` for the duration of the command. A second process waits up
to 5s (`TB_LOCK_TIMEOUT`), then fails with `STORAGE_LOCKED` and exit 3, which is
safe to retry. A lock older than 30s (`TB_LOCK_STALE`) is considered abandoned
and removed. Reads never take the lock.

`~/.taskbook.json` is read only. The CLI no longer creates it on first run, so
invoking a command never writes outside the storage directory. Point `TB_CONFIG`
or `--config` at another file to isolate a workspace.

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
the envelope, the exit codes, deduplication, stdin handling, board de-duplication,
structured input, output shaping, config isolation, concurrent writers and the
`--schema` manifest. It needs Node 18 or newer.
