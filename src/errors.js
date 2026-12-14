'use strict';

// Stable, machine-readable error codes. Adding a code is a minor change,
// renaming or removing one is a breaking change for anything that branches
// on `error.code`.
const EXIT_CODES = {
  OK: 0,
  USER: 1,
  USAGE: 2,
  INTERNAL: 3
};

const EXIT_BY_CODE = {
  MISSING_ID: EXIT_CODES.USER,
  INVALID_ID: EXIT_CODES.USER,
  INVALID_IDS_NUMBER: EXIT_CODES.USER,
  INVALID_PRIORITY: EXIT_CODES.USER,
  MISSING_DESC: EXIT_CODES.USAGE,
  MISSING_BOARDS: EXIT_CODES.USAGE,
  MISSING_PATH: EXIT_CODES.USAGE,
  UNKNOWN_COMMAND: EXIT_CODES.USAGE,
  INVALID_FLAG_VALUE: EXIT_CODES.USAGE,
  INVALID_INPUT: EXIT_CODES.USAGE,
  INVALID_DIRECTORY: EXIT_CODES.USAGE,
  STORAGE_CORRUPT: EXIT_CODES.USER,
  CONFIG_CORRUPT: EXIT_CODES.USER,
  STORAGE_LOCKED: EXIT_CODES.INTERNAL,
  INTERNAL: EXIT_CODES.INTERNAL
};

class TaskbookError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'TaskbookError';
    this.code = code;
    this.details = details || {};
    this.exitCode = EXIT_BY_CODE[code] || EXIT_CODES.INTERNAL;
  }

  toJSON() {
    return {
      code: this.code,
      message: this.message,
      details: this.details
    };
  }
}

const missingID = () => new TaskbookError('MISSING_ID', 'No id was given as input.');
const invalidID = id => new TaskbookError('INVALID_ID', `Unable to find item with id: ${id}.`, {id});
const invalidIDsNumber = () => new TaskbookError('INVALID_IDS_NUMBER', 'More than one id was given as input.');
const invalidPriority = () => new TaskbookError('INVALID_PRIORITY', 'Priority can only be 1, 2 or 3.');
const missingDesc = () => new TaskbookError('MISSING_DESC', 'No description was given as input.');
const missingBoards = () => new TaskbookError('MISSING_BOARDS', 'No boards were given as input.');
const invalidDirectory = path => new TaskbookError('INVALID_DIRECTORY', `Custom app directory was not found on your system: ${path}.`, {path});
const missingDirFlagValue = () => new TaskbookError('INVALID_FLAG_VALUE', 'Please provide a value for --taskbook-dir or remove the flag.', {flag: 'taskbook-dir'});
const internal = err => new TaskbookError('INTERNAL', err && err.message ? err.message : String(err), {});

module.exports = {
  EXIT_CODES,
  TaskbookError,
  missingID,
  invalidID,
  invalidIDsNumber,
  invalidPriority,
  missingDesc,
  missingBoards,
  invalidDirectory,
  missingDirFlagValue,
  internal
};
