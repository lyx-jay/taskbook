#!/usr/bin/env node
'use strict';
const fs = require('fs');
const meow = require('meow');
const updateNotifier = require('update-notifier');
const help = require('./src/help');
const pkg = require('./package.json');
const errors = require('./src/errors');
const {JsonView, ITEM_FIELDS} = require('./src/json-view');
const schema = require('./src/schema');
const render = require('./src/render');
const {fromJson: inputFromJson} = require('./src/input');
const taskbook = require('.');

const CONTRACT_VERSION = 1;

const FLAG_DEFS = {
  help: {type: 'boolean', alias: 'h'},
  version: {type: 'boolean', alias: 'v'},
  archive: {type: 'boolean', alias: 'a'},
  restore: {type: 'boolean', alias: 'r'},
  task: {type: 'boolean', alias: 't'},
  note: {type: 'boolean', alias: 'n'},
  delete: {type: 'boolean', alias: 'd'},
  check: {type: 'boolean', alias: 'c'},
  begin: {type: 'boolean', alias: 'b'},
  star: {type: 'boolean', alias: 's'},
  copy: {type: 'boolean', alias: 'y'},
  timeline: {type: 'boolean', alias: 'i'},
  priority: {type: 'boolean', alias: 'p'},
  find: {type: 'boolean', alias: 'f'},
  list: {type: 'boolean', alias: 'l'},
  edit: {type: 'boolean', alias: 'e'},
  move: {type: 'boolean', alias: 'm'},
  paths: {type: 'boolean'},
  setPath: {type: 'boolean'},
  path: {type: 'string'},
  clear: {type: 'boolean'},
  taskbookDir: {type: 'string'},
  json: {type: 'boolean'},
  dryRun: {type: 'boolean'},
  schema: {type: 'boolean'},
  stdin: {type: 'boolean'},
  id: {type: 'string'},
  ids: {type: 'string'},
  dedupe: {type: 'boolean'},
  inputJson: {type: 'string'},
  limit: {type: 'string'},
  fields: {type: 'string'},
  config: {type: 'string'}
};

const cli = meow(help, {flags: FLAG_DEFS, autoHelp: false, autoVersion: false});

const KNOWN_FLAGS = new Set(
  Object.keys(FLAG_DEFS).reduce((names, name) => {
    const alias = FLAG_DEFS[name].alias;
    return alias ? [...names, name, alias] : [...names, name];
  }, [])
);

const ID_COMMANDS = new Set(['check', 'begin', 'star', 'delete', 'restore', 'copy']);
const TARGET_COMMANDS = new Set(['edit', 'move', 'priority']);

const tokenizeIDs = values =>
  values
    .flatMap(value => String(value).split(/[,\s]+/))
    .map(value => value.replace(/^@/, ''))
    .filter(Boolean);

const readStdin = () => {
  try {
    return fs.readFileSync(0, 'utf8').trim();
  } catch (error) {
    return '';
  }
};

const buildInput = (command, input, flags) => {
  let values = input.slice();

  if (flags.inputJson !== undefined) {
    if (flags.stdin) {
      throw new errors.TaskbookError(
        'INVALID_INPUT',
        '--input-json and --stdin cannot be combined; use --input-json - to read JSON from stdin.'
      );
    }

    return inputFromJson(command, flags.inputJson, readStdin, flags);
  }

  if (flags.stdin) {
    const stdin = readStdin();

    if (stdin.length !== 0) {
      values.push(stdin);
    }
  }

  if (flags.ids !== undefined) {
    return tokenizeIDs([flags.ids]);
  }

  if (ID_COMMANDS.has(command)) {
    if (flags.id !== undefined) {
      return tokenizeIDs([flags.id]);
    }

    return tokenizeIDs(values);
  }

  if (TARGET_COMMANDS.has(command) && flags.id !== undefined) {
    return [`@${String(flags.id).replace(/^@/, '')}`, ...values];
  }

  return values;
};

const meta = (flags, instance) =>
  Object.assign(
    {
      contract: CONTRACT_VERSION,
      version: pkg.version,
      dryRun: Boolean(flags.dryRun),
      timestamp: new Date().toISOString()
    },
    instance && instance.storagePath ? {storage: instance.storagePath} : {}
  );

const writeJson = payload => {
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
};

const projectItems = (result, flags) => {
  if (!Array.isArray(result.items)) {
    return;
  }

  let items = result.items;

  if (flags.limit !== undefined) {
    const limit = Number(flags.limit);

    if (!Number.isInteger(limit) || limit <= 0) {
      throw new errors.TaskbookError('INVALID_INPUT', '"limit" must be a positive integer.', {flag: 'limit'});
    }

    if (items.length > limit) {
      result.total = items.length;
      result.truncated = true;
      items = items.slice(0, limit);
    }
  }

  if (flags.fields === undefined) {
    result.items = items;
    return;
  }

  const requested = String(flags.fields).split(',').map(field => field.trim()).filter(Boolean);
  const unknown = requested.filter(field => ITEM_FIELDS.indexOf(field) === -1);

  if (unknown.length !== 0) {
    throw new errors.TaskbookError(
      'INVALID_INPUT',
      `Unknown field${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}. Available: ${ITEM_FIELDS.join(', ')}.`,
      {fields: unknown}
    );
  }

  result.items = items.map(item => {
    const projected = {};

    requested.forEach(field => {
      projected[field] = item[field];
    });

    return projected;
  });
};

const run = () => {
  const startedAt = Date.now();
  const flags = cli.flags;
  const unknown = Object.keys(flags).filter(key => !KNOWN_FLAGS.has(key));

  if (unknown.length !== 0) {
    throw new errors.TaskbookError(
      'INVALID_FLAG_VALUE',
      `Unknown flag${unknown.length > 1 ? 's' : ''}: ${unknown.map(x => `--${x}`).join(', ')}. Run \`tb --help\` or \`tb --schema\` for the supported flags.`,
      {flags: unknown}
    );
  }

  if (flags.help) {
    if (flags.json) {
      writeJson({ok: true, command: 'help', data: {help, schema: schema.build({version: pkg.version})}, meta: meta(flags)});
      return;
    }

    process.stdout.write(help);
    return;
  }

  if (flags.version) {
    if (flags.json) {
      writeJson({ok: true, command: 'version', data: {version: pkg.version}, meta: meta(flags)});
      return;
    }

    process.stdout.write(`${pkg.version}\n`);
    return;
  }

  if (flags.schema) {
    writeJson(schema.build({version: pkg.version}));
    return;
  }

  if (!flags.json && process.stdout.isTTY) {
    try {
      updateNotifier({pkg}).notify();
    } catch (error) {
      // Update checks must never break the command they are attached to.
    }
  }

  if (flags.config !== undefined) {
    process.env.TB_CONFIG = flags.config;
  }

  const command = taskbook.commands.find(flag => flags[flag]) || 'board';
  const args = cli.input.slice();

  // yargs-parser treats a bare "-" as a positional and leaves the string flag
  // empty, so --input-json - needs a small repair before it reaches the reader.
  if (flags.inputJson === '' && args[0] === '-') {
    flags.inputJson = '-';
    args.shift();
  }

  // Build input first: --input-json may write flags (for example "path" on
  // create), and those flags have to be in the options before the instance is
  // constructed.
  const input = buildInput(command, args, flags);
  const view = flags.json ? new JsonView() : undefined;
  const options = Object.assign({}, flags, {render: view});
  const mutates = Boolean(schema.commands[command] && schema.commands[command].writes);
  const instance = taskbook.create(options);
  const locked = mutates && !flags.dryRun;
  let resolved;

  try {
    if (locked) {
      instance.lock();
    }

    resolved = taskbook.run(instance, input, options);
  } finally {
    if (locked) {
      instance.unlock();
    }
  }

  if (!view) {
    return;
  }

  const result = view.result;

  projectItems(result, flags);

  if (flags.dryRun) {
    result.dryRun = true;
  }

  result.writes = flags.dryRun ? 0 : instance.writes;

  writeJson({
    ok: true,
    command: resolved.command,
    data: result,
    meta: Object.assign(meta(flags, instance), {
      durationMs: Date.now() - startedAt
    })
  });
};

try {
  run();
} catch (error) {
  const failure = error instanceof errors.TaskbookError ? error : errors.internal(error);

  if (cli.flags.json) {
    writeJson({
      ok: false,
      command: taskbook.commands.find(flag => cli.flags[flag]) || 'board',
      error: failure.toJSON(),
      meta: meta(cli.flags)
    });
  } else {
    render.fail(failure);
  }

  process.exitCode = failure.exitCode;
}
