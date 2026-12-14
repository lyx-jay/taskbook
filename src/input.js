'use strict';

// Translates a structured payload into the positional tokens the library
// already understands, so JSON input never needs a second code path.
const {TaskbookError} = require('./errors');

const CREATE_COMMANDS = new Set(['task', 'note']);
const ID_COMMANDS = new Set(['check', 'begin', 'star', 'delete', 'restore', 'copy']);
const TARGET_COMMANDS = new Set(['edit', 'move', 'priority']);
const PATH_COMMANDS = new Set(['setPath']);

const invalid = (message, details) => {
  throw new TaskbookError('INVALID_INPUT', message, details || {});
};

const parse = raw => {
  try {
    return JSON.parse(raw);
  } catch (error) {
    invalid(`--input-json is not valid JSON: ${error.message}`);
  }
};

const asObject = payload => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    invalid('--input-json must decode to an object.');
  }

  return payload;
};

const asString = (value, field) => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    invalid(`"${field}" must be a non-empty string.`, {field});
  }

  return value.trim();
};

const asID = value => {
  const id = Number(value);

  if (!Number.isInteger(id) || id <= 0) {
    invalid('Ids must be positive integers.', {value});
  }

  return String(id);
};

const asPriority = value => {
  const priority = Number(value);

  if ([1, 2, 3].indexOf(priority) === -1) {
    invalid('"priority" must be 1, 2 or 3.', {field: 'priority'});
  }

  return String(priority);
};

const asBoards = (value, {prefix = true} = {}) => {
  if (value === undefined) {
    return [];
  }

  if (!Array.isArray(value) || value.some(board => typeof board !== 'string' || board.trim().length === 0)) {
    invalid('"boards" must be an array of non-empty strings.', {field: 'boards'});
  }

  return value.map(board => {
    const name = board.trim().replace(/^@/, '');
    return prefix ? `@${name}` : name;
  });
};

const asIDs = payload => {
  if (payload.ids !== undefined) {
    if (!Array.isArray(payload.ids) || payload.ids.length === 0) {
      invalid('"ids" must be a non-empty array.', {field: 'ids'});
    }

    return payload.ids.map(asID);
  }

  if (payload.id !== undefined) {
    return [asID(payload.id)];
  }

  invalid('Provide "id" or "ids".');
};

const fromJson = (command, raw, readStdin, flags = {}) => {
  const payload = asObject(parse(raw === '-' ? readStdin() : raw));

  if (CREATE_COMMANDS.has(command)) {
    if (payload.path !== undefined) {
      flags.path = asString(payload.path, 'path');
    }

    return [
      ...asBoards(payload.boards),
      asString(payload.description, 'description'),
      ...(payload.priority === undefined ? [] : [`p:${asPriority(payload.priority)}`])
    ];
  }

  if (ID_COMMANDS.has(command)) {
    return asIDs(payload);
  }

  if (PATH_COMMANDS.has(command)) {
    return [asID(payload.id), asString(payload.path, 'path')];
  }

  if (!TARGET_COMMANDS.has(command)) {
    invalid(`--input-json is not supported for "${command}"; it applies to ${[...CREATE_COMMANDS, ...ID_COMMANDS, ...TARGET_COMMANDS, ...PATH_COMMANDS].join(', ')}.`);
  }

  if (command === 'edit') {
    return [`@${asID(payload.id)}`, asString(payload.description, 'description')];
  }

  if (command === 'priority') {
    return [`@${asID(payload.id)}`, asPriority(payload.priority)];
  }

  const boards = asBoards(payload.boards, {prefix: false});

  if (boards.length === 0) {
    invalid('"boards" must list at least one board.', {field: 'boards'});
  }

  return [`@${asID(payload.id)}`, ...boards];
};

module.exports = {fromJson};
