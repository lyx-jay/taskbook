'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const pkg = require('../package.json');
const {TaskbookError} = require('./errors');

const {join} = path;
const {default: defaultConfig} = pkg.configuration;

class Config {
  // Resolved on every read so TB_CONFIG can be set by the caller right before
  // the command runs. Nothing is written to disk until the user asks for it.
  get configFile() {
    return process.env.TB_CONFIG || join(os.homedir(), '.taskbook.json');
  }

  _formatTaskbookDir(directory) {
    return join(os.homedir(), directory.replace(/^~/g, ''));
  }

  get() {
    const configFile = this.configFile;
    let config = {};

    if (fs.existsSync(configFile)) {
      try {
        config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
      } catch (error) {
        throw new TaskbookError(
          'CONFIG_CORRUPT',
          `Config file is not valid JSON: ${configFile}`,
          {path: configFile}
        );
      }
    }

    const merged = Object.assign({}, defaultConfig, config);

    if (typeof merged.taskbookDirectory === 'string' && merged.taskbookDirectory.startsWith('~')) {
      merged.taskbookDirectory = this._formatTaskbookDir(merged.taskbookDirectory);
    }

    return merged;
  }
}

module.exports = new Config();
