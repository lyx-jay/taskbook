'use strict';
const os = require('os');
const path = require('path');

const {sep} = path;

// Items keep the repository folder they belong to. The value is always stored
// as an absolute path so listing by path is stable regardless of the working
// directory the CLI was started from.
const expandHome = value => {
  if (value === '~') {
    return os.homedir();
  }

  if (value.startsWith('~/')) {
    return path.join(os.homedir(), value.slice(2));
  }

  return value;
};

const normalizePath = value => path.resolve(expandHome(String(value).trim()));

// A filter matches the folder itself and anything below it, so listing by a
// repository root also finds items recorded from a subdirectory.
const pathMatches = (itemPath, filter) => {
  if (!itemPath) {
    return false;
  }

  if (itemPath === filter) {
    return true;
  }

  const prefix = filter.endsWith(sep) ? filter : `${filter}${sep}`;
  return itemPath.startsWith(prefix);
};

module.exports = {normalizePath, pathMatches};
