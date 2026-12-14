'use strict';

const {EXIT_CODES} = require('./errors');

const itemShape = {
  id: 'number',
  type: '"task" | "note"',
  description: 'string',
  path: 'string (absolute folder path) | null',
  boards: ['string'],
  priority: '1 | 2 | 3 | null',
  complete: 'boolean | null',
  inProgress: 'boolean | null',
  starred: 'boolean',
  createdAt: 'string (Date#toDateString)',
  createdAtMs: 'number (epoch ms)'
};

const flags = {
  json: 'boolean — emit one JSON document on stdout, no colors and no human text',
  dryRun: 'boolean — compute the change but do not write storage; response has dryRun:true',
  schema: 'boolean — print this manifest and exit',
  stdin: 'boolean — append stdin to the description (use for text with quotes or newlines)',
  id: 'string — target id for --edit, --move, --priority (replaces the @id token)',
  ids: 'string — comma separated ids for --check, --begin, --star, --delete, --restore, --copy',
  dedupe: 'boolean — with --task/--note, return the existing item instead of creating a duplicate',
  inputJson: 'string — structured input for the same commands, as JSON; pass - to read it from stdin',
  limit: 'string — cap data.items at N; sets data.truncated and data.total when cut',
  fields: 'string — comma separated item fields to keep in data.items',
  path: 'string — folder path recorded on create (--task/--note) or used as a prefix filter when reading; ~ is expanded and relative values resolve against the cwd',
  paths: 'boolean — group items by their recorded folder path',
  setPath: 'boolean — update the folder path of an item; requires --id and --path',
  config: 'string — path to the config file (same as TB_CONFIG); never created automatically',
  taskbookDir: 'string — override the storage parent directory (same as TASKBOOK_DIR)'
};

const commands = {
  board: {
    flags: [],
    input: 'none',
    reads: true,
    writes: false,
    data: {view: '"board"', groups: ['board name'], items: ['item'], stats: 'object'}
  },
  timeline: {
    flags: ['timeline'],
    input: 'none',
    reads: true,
    writes: false,
    data: {view: '"timeline"', groups: ['date'], items: ['item'], stats: 'object'}
  },
  archive: {
    flags: ['archive'],
    input: 'none',
    reads: true,
    writes: false,
    data: {view: '"timeline"', groups: ['date'], items: ['item']}
  },
  list: {
    flags: ['list'],
    input: 'board names and attributes: task|note|pending|progress|done|star|myboard',
    reads: true,
    writes: false,
    data: {view: '"board"', groups: ['board name'], items: ['item'], stats: 'object'}
  },
  find: {
    flags: ['find'],
    input: 'search terms',
    reads: true,
    writes: false,
    data: {view: '"board"', groups: ['board name'], items: ['item']}
  },
  paths: {
    flags: ['paths'],
    input: 'none',
    reads: true,
    writes: false,
    data: {
      view: '"paths"',
      groups: ['path or null'],
      paths: [{path: 'string | null', total: 'number', pending: 'number', inProgress: 'number', complete: 'number', notes: 'number'}],
      items: ['item'],
      stats: 'object'
    }
  },
  task: {
    flags: ['task'],
    input: 'description, boards prefixed with @, optional p:1|p:2|p:3',
    reads: false,
    writes: true,
    data: {item: 'item', items: ['item'], created: 'false when --dedupe found a match'}
  },
  note: {
    flags: ['note'],
    input: 'description, boards prefixed with @',
    reads: false,
    writes: true,
    data: {item: 'item', items: ['item'], created: 'false when --dedupe found a match'}
  },
  check: {
    flags: ['check'],
    input: 'ids',
    reads: false,
    writes: true,
    data: {checkedIds: ['number'], uncheckedIds: ['number']}
  },
  begin: {
    flags: ['begin'],
    input: 'ids',
    reads: false,
    writes: true,
    data: {startedIds: ['number'], pausedIds: ['number']}
  },
  star: {
    flags: ['star'],
    input: 'ids',
    reads: false,
    writes: true,
    data: {starredIds: ['number'], unstarredIds: ['number']}
  },
  delete: {
    flags: ['delete'],
    input: 'ids',
    reads: false,
    writes: true,
    data: {deletedIds: ['number']}
  },
  restore: {
    flags: ['restore'],
    input: 'archived ids',
    reads: false,
    writes: true,
    data: {restoredIds: ['number']}
  },
  edit: {
    flags: ['edit'],
    input: 'new description',
    target: '--id or @id token',
    reads: false,
    writes: true,
    data: {updatedIds: ['number']}
  },
  move: {
    flags: ['move'],
    input: 'board names (myboard for the default board)',
    target: '--id or @id token',
    reads: false,
    writes: true,
    data: {moved: {id: 'number', boards: ['string']}}
  },
  priority: {
    flags: ['priority'],
    input: '1 | 2 | 3',
    target: '--id or @id token',
    reads: false,
    writes: true,
    data: {moved: {id: 'number', priority: 'number'}}
  },
  setPath: {
    flags: ['setPath'],
    input: 'id and folder path via --id/--path, or --input-json {"id":n,"path":"..."}',
    reads: false,
    writes: true,
    data: {updatedPath: {id: 'number', path: 'string'}}
  },
  copy: {
    flags: ['copy'],
    input: 'ids',
    reads: true,
    writes: false,
    data: {copiedIds: ['number']}
  },
  clear: {
    flags: ['clear'],
    input: 'none',
    reads: false,
    writes: true,
    destructive: true,
    data: {deletedIds: ['number']}
  }
};

const build = ({version}) => ({
  name: 'taskbook',
  version,
  contractVersion: 1,
  description: 'Tasks, boards and notes for the command-line habitat, with a machine-readable interface for agents.',
  contract: {
    version: 1,
    stdout: 'exactly one JSON document when --json is set',
    stderr: 'empty in JSON mode; internal diagnostics only',
    exitCodes: {
      [EXIT_CODES.OK]: 'success',
      [EXIT_CODES.USER]: 'request rejected by the data (unknown id, missing id)',
      [EXIT_CODES.USAGE]: 'bad invocation (unknown flag, bad value, missing description or boards, bad --input-json)',
      [EXIT_CODES.INTERNAL]: 'unexpected failure, or storage locked by another process (retry)'
    },
    concurrency: 'mutating commands hold a lock file next to storage and wait up to 5s; a lock older than 30s is treated as stale',
    idempotency: 'mutating commands are not idempotent except --task/--note with --dedupe; --check, --begin and --star toggle state, so reading the item first is required',
    safety: '--clear deletes every completed task; always confirm with a read before using it'
  },
  envelope: {
    success: {ok: true, command: 'string', data: 'see commands[*].data', meta: {contract: 'number', version: 'string', dryRun: 'boolean', timestamp: 'ISO 8601', storage: 'path', durationMs: 'number'}},
    failure: {ok: false, command: 'string', error: {code: 'string', message: 'string', details: 'object'}, meta: 'object'}
  },
  item: itemShape,
  flags,
  commands,
  examples: [
    'tb --json',
    'tb --json -l pending',
    'tb --json -t --dedupe --stdin @work "Fix the login redirect"',
    'tb --json -t --input-json \'{"description":"Fix the redirect","boards":["work"],"priority":3}\'',
    'tb --json --id 3 -p 3',
    'tb --json -c 1,2,3',
    'tb --json --dry-run -d 4',
    'tb --json -l pending --fields id,description --limit 10',
    'tb --json -t --input-json \'{"description":"Fix the redirect","path":"~/code/web","priority":3}\'',
    'tb --json -l pending --path ~/code/web',
    'tb --json --paths',
    'tb --json --set-path --id 3 --path ~/code/web'
  ]
});

module.exports = {build, commands};
