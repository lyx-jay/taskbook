'use strict';
const assert = require('node:assert');
const {execFile, spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {promisify} = require('node:util');
const {test} = require('node:test');

const CLI = path.join(__dirname, '..', 'cli.js');
const execFileAsync = promisify(execFile);

const freshDirectory = () => fs.mkdtempSync(path.join(os.tmpdir(), 'taskbook-test-'));

const run = (args, {directory = freshDirectory(), input, env} = {}) => {
  const result = spawnSync(process.execPath, [CLI, ...args], {
    encoding: 'utf8',
    input,
    env: Object.assign({}, process.env, {TASKBOOK_DIR: directory}, env)
  });

  let json;

  try {
    json = JSON.parse(result.stdout);
  } catch (error) {
    json = undefined;
  }

  return {status: result.status, stdout: result.stdout, json, directory};
};

test('--json emits one JSON document on success', () => {
  const {json, status} = run(['--json', '-t', '@work', 'Fix the redirect']);

  assert.strictEqual(status, 0);
  assert.strictEqual(json.ok, true);
  assert.strictEqual(json.command, 'task');
  assert.strictEqual(json.data.item.description, 'Fix the redirect');
  assert.deepStrictEqual(json.data.item.boards, ['@work']);
  assert.ok(json.meta.storage.endsWith('storage.json'));
});

test('--dedupe reports the existing item instead of creating a copy', () => {
  const directory = freshDirectory();
  run(['--json', '-t', 'Same task'], {directory});
  const {json} = run(['--json', '-t', '--dedupe', 'Same task'], {directory});

  assert.strictEqual(json.data.created, false);
  assert.strictEqual(json.data.writes, 0);
});

test('--stdin keeps quotes and newlines in the description', () => {
  const {json} = run(['--json', '-n', '--stdin'], {input: 'Line one\nLine "two"'});

  assert.strictEqual(json.data.item.description, 'Line one\nLine "two"');
});

test('--json lists each item once even when it belongs to several boards', () => {
  const directory = freshDirectory();
  run(['--json', '-t', '@a', '@b', 'Shared task'], {directory});
  const {json} = run(['--json', '-l', 'pending'], {directory});

  assert.strictEqual(json.data.items.length, 1);
});

test('--dry-run reports the change without writing storage', () => {
  const directory = freshDirectory();
  run(['--json', '-t', 'Keep me'], {directory});
  const {json} = run(['--json', '--dry-run', '-d', '1'], {directory});

  assert.strictEqual(json.data.dryRun, true);
  assert.strictEqual(json.data.writes, 0);
  assert.deepStrictEqual(json.data.deletedIds, [1]);

  const after = run(['--json'], {directory});
  assert.strictEqual(after.json.data.items.length, 1);
});

test('--id targets a single item without the @token syntax', () => {
  const directory = freshDirectory();
  run(['--json', '-t', 'Raise me'], {directory});
  const {json} = run(['--json', '--id', '1', '-p', '3'], {directory});

  assert.deepStrictEqual(json.data.priority, {id: 1, priority: 3});
});

test('--id targets a single item for check and begin', () => {
  const directory = freshDirectory();
  run(['--json', '-t', 'Start me'], {directory});
  const begin = run(['--json', '--id', '1', '-b'], {directory});
  assert.deepStrictEqual(begin.json.data.startedIds, [1]);

  const check = run(['--json', '--id', '1', '-c'], {directory});
  assert.deepStrictEqual(check.json.data.checkedIds, [1]);
});

test('--ids accepts a comma separated list', () => {
  const directory = freshDirectory();
  run(['--json', '-t', 'One'], {directory});
  run(['--json', '-t', 'Two'], {directory});
  const {json} = run(['--json', '-c', '--ids', '1,2'], {directory});

  assert.deepStrictEqual(json.data.checkedIds, [1, 2]);
});

test('an unknown id fails with a stable code and exit 1', () => {
  const {json, status} = run(['--json', '-c', '99']);

  assert.strictEqual(status, 1);
  assert.strictEqual(json.ok, false);
  assert.strictEqual(json.error.code, 'INVALID_ID');
  assert.deepStrictEqual(json.error.details.ids, [99]);
});

test('an unknown flag fails with exit 2', () => {
  const {json, status} = run(['--json', '--nope']);

  assert.strictEqual(status, 2);
  assert.strictEqual(json.error.code, 'INVALID_FLAG_VALUE');
});

test('--schema describes every command and flag', () => {
  const {json, status} = run(['--schema']);

  assert.strictEqual(status, 0);
  assert.ok(json.commands.check);
  assert.ok(json.commands.clear.destructive);
  assert.ok(json.flags.dryRun);
  assert.ok(json.contract.exitCodes);
  assert.strictEqual(json.contractVersion, 1);
});

test('--input-json creates a task with boards and priority', () => {
  const {json} = run(['--json', '-t', '--input-json', '{"description":"Fix the redirect","boards":["work","web"],"priority":3}']);

  assert.strictEqual(json.data.item.description, 'Fix the redirect');
  assert.deepStrictEqual(json.data.item.boards, ['@work', '@web']);
  assert.strictEqual(json.data.item.priority, 3);
});

test('--input-json - reads the payload from stdin', () => {
  const {json} = run(['--json', '-n', '--input-json', '-'], {input: '{"description":"From stdin"}'});

  assert.strictEqual(json.data.item.description, 'From stdin');
});

test('--input-json rejects invalid payloads with exit 2', () => {
  const {json, status} = run(['--json', '-t', '--input-json', '{"description":""}']);

  assert.strictEqual(status, 2);
  assert.strictEqual(json.error.code, 'INVALID_INPUT');
});

test('--input-json moves an item to plain board names', () => {
  const directory = freshDirectory();
  run(['--json', '-t', 'Move me'], {directory});
  const {json} = run(['--json', '-m', '--input-json', '{"id":1,"boards":["myboard"]}'], {directory});

  assert.deepStrictEqual(json.data.moved, {id: 1, boards: ['My Board']});
});

test('--limit truncates and reports the original total', () => {
  const directory = freshDirectory();
  run(['--json', '-t', 'One'], {directory});
  run(['--json', '-t', 'Two'], {directory});
  run(['--json', '-t', 'Three'], {directory});
  const {json} = run(['--json', '--limit', '2'], {directory});

  assert.strictEqual(json.data.items.length, 2);
  assert.strictEqual(json.data.total, 3);
  assert.strictEqual(json.data.truncated, true);
});

test('--fields keeps only the requested item fields', () => {
  const directory = freshDirectory();
  run(['--json', '-t', 'Project me'], {directory});
  const {json} = run(['--json', '--fields', 'id,description'], {directory});

  assert.deepStrictEqual(Object.keys(json.data.items[0]), ['id', 'description']);
});

test('--fields rejects unknown names', () => {
  const {json, status} = run(['--json', '--fields', 'id,nope']);

  assert.strictEqual(status, 2);
  assert.strictEqual(json.error.code, 'INVALID_INPUT');
});

test('reading a board does not create a config file', () => {
  const directory = freshDirectory();
  const configFile = path.join(directory, 'config.json');
  const {status} = run(['--json'], {directory, env: {TB_CONFIG: configFile}});

  assert.strictEqual(status, 0);
  assert.strictEqual(fs.existsSync(configFile), false);
});

test('concurrent writers do not lose updates', async () => {
  const directory = freshDirectory();
  const env = Object.assign({}, process.env, {TASKBOOK_DIR: directory});

  await Promise.all(Array.from({length: 8}, (unused, index) =>
    execFileAsync(process.execPath, [CLI, '--json', '-t', `Task ${index}`], {env})
  ));

  const after = run(['--json'], {directory});
  assert.strictEqual(after.json.data.items.length, 8);
});

test('a held lock fails fast with STORAGE_LOCKED', () => {
  const directory = freshDirectory();
  run(['--json', '-t', 'Seed'], {directory});

  const lockFile = path.join(directory, '.taskbook', '.lock');
  fs.writeFileSync(lockFile, '99999');

  const {json, status} = run(['--json', '-t', 'Blocked'], {directory, env: {TB_LOCK_TIMEOUT: '100'}});

  assert.strictEqual(status, 3);
  assert.strictEqual(json.error.code, 'STORAGE_LOCKED');
});

test('--path records an absolute folder on a task', () => {
  const directory = freshDirectory();
  const {json} = run(['--json', '-t', '--path', '~/code/web', 'Fix the redirect'], {directory});

  assert.strictEqual(json.data.item.path, path.join(os.homedir(), 'code', 'web'));
});

test('--input-json records a folder path', () => {
  const {json} = run(['--json', '-t', '--input-json', '{"description":"Fix it","path":"~/code/api"}']);

  assert.strictEqual(json.data.item.path, path.join(os.homedir(), 'code', 'api'));
});

test('--list --path filters by folder and its subfolders', () => {
  const directory = freshDirectory();
  const repo = path.join(directory, 'repo');

  run(['--json', '-t', '--path', repo, 'In repo'], {directory});
  run(['--json', '-t', '--path', path.join(repo, 'sub'), 'In subfolder'], {directory});
  run(['--json', '-t', '--path', directory, 'Elsewhere'], {directory});

  const root = run(['--json', '-l', 'pending', '--path', repo], {directory});
  assert.deepStrictEqual(root.json.data.items.map(item => item.description), ['In repo', 'In subfolder']);

  const sub = run(['--json', '-l', 'pending', '--path', path.join(repo, 'sub')], {directory});
  assert.deepStrictEqual(sub.json.data.items.map(item => item.description), ['In subfolder']);
});

test('--dedupe scopes duplicates to the same folder', () => {
  const directory = freshDirectory();
  run(['--json', '-t', '--dedupe', '--path', '/repo/a', 'Same work'], {directory});
  const other = run(['--json', '-t', '--dedupe', '--path', '/repo/b', 'Same work'], {directory});

  assert.strictEqual(other.json.data.created, undefined);
  assert.strictEqual(other.json.data.items.length, 1);
  assert.strictEqual(other.json.data.items[0].path, '/repo/b');
});

test('--paths groups items and counts their state', () => {
  const directory = freshDirectory();
  run(['--json', '-t', '--path', '/repo/a', 'One'], {directory});
  run(['--json', '-t', '--path', '/repo/a', 'Two'], {directory});
  run(['--json', '-t', '--path', '/repo/b', 'Three'], {directory});
  run(['--json', '-c', '1'], {directory});

  const {json} = run(['--json', '--paths'], {directory});
  const a = json.data.paths.find(entry => entry.path === '/repo/a');
  const b = json.data.paths.find(entry => entry.path === '/repo/b');

  assert.strictEqual(json.data.view, 'paths');
  assert.strictEqual(a.total, 2);
  assert.strictEqual(a.complete, 1);
  assert.strictEqual(a.pending, 1);
  assert.strictEqual(b.pending, 1);
});

test('--set-path updates a folder with flags or JSON input', () => {
  const directory = freshDirectory();
  run(['--json', '-t', 'Move me'], {directory});

  const flag = run(['--json', '--set-path', '--id', '1', '--path', '/repo/a'], {directory});
  assert.deepStrictEqual(flag.json.data.updatedPath, {id: 1, path: '/repo/a'});

  const json = run(['--json', '--set-path', '--input-json', '{"id":1,"path":"/repo/b"}'], {directory});
  assert.deepStrictEqual(json.json.data.updatedPath, {id: 1, path: '/repo/b'});

  const after = run(['--json', '-l', 'pending', '--path', '/repo/b'], {directory});
  assert.strictEqual(after.json.data.items[0].path, '/repo/b');
});

test('--set-path without a path fails with exit 2', () => {
  const directory = freshDirectory();
  run(['--json', '-t', 'Move me'], {directory});
  const {json, status} = run(['--json', '--set-path', '--id', '1'], {directory});

  assert.strictEqual(status, 2);
  assert.strictEqual(json.error.code, 'MISSING_PATH');
});
