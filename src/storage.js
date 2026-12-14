#!/usr/bin/env node
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const directory = require('./directory');
const {TaskbookError} = require('./errors');

const {basename, join} = path;

class Storage {
  constructor(options = {}) {
    this._mainAppDir = directory.retrieveTaskbookDirectory(options);
    this._storageDir = join(this._mainAppDir, 'storage');
    this._archiveDir = join(this._mainAppDir, 'archive');
    this._tempDir = join(this._mainAppDir, '.temp');
    this._archiveFile = join(this._archiveDir, 'archive.json');
    this._mainStorageFile = join(this._storageDir, 'storage.json');

    this._ensureDirectories();
  }

  get storageFile() {
    return this._mainStorageFile;
  }

  get lockFile() {
    return join(this._mainAppDir, '.lock');
  }

  // Storage is a whole-file read-modify-write, so two concurrent writers can
  // lose each other's changes. Callers that mutate take this lock first.
  lock({timeout, stale} = {}) {
    const timeoutMs = Number(timeout || process.env.TB_LOCK_TIMEOUT || 5000);
    const staleMs = Number(stale || process.env.TB_LOCK_STALE || 30000);
    const deadline = Date.now() + timeoutMs;

    for (;;) {
      try {
        fs.writeFileSync(this.lockFile, String(process.pid), {flag: 'wx'});
        this._locked = true;
        return;
      } catch (error) {
        if (error.code !== 'EEXIST') {
          throw error;
        }

        if (this._isStaleLock(staleMs)) {
          this._releaseStaleLock();
          continue;
        }

        if (Date.now() >= deadline) {
          throw new TaskbookError(
            'STORAGE_LOCKED',
            `Storage is locked by another process: ${this.lockFile}`,
            {path: this.lockFile}
          );
        }

        this._sleep(25);
      }
    }
  }

  unlock() {
    if (!this._locked) {
      return;
    }

    this._locked = false;

    try {
      fs.unlinkSync(this.lockFile);
    } catch (error) {
      // A stale lock taken over by another process is not ours to remove.
    }
  }

  _isStaleLock(stale) {
    try {
      return Date.now() - fs.statSync(this.lockFile).mtimeMs > stale;
    } catch (error) {
      return false;
    }
  }

  _releaseStaleLock() {
    try {
      fs.unlinkSync(this.lockFile);
    } catch (error) {
      // Someone else released it first.
    }
  }

  _sleep(milliseconds) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
  }

  _ensureMainAppDir() {
    fs.mkdirSync(this._mainAppDir, {recursive: true});
  }

  _ensureStorageDir() {
    fs.mkdirSync(this._storageDir, {recursive: true});
  }

  _ensureTempDir() {
    fs.mkdirSync(this._tempDir, {recursive: true});
  }

  _ensureArchiveDir() {
    fs.mkdirSync(this._archiveDir, {recursive: true});
  }

  _cleanTempDir() {
    // Only reclaim temp files from crashed runs; a live writer may be between
    // writeFileSync and renameSync with its own temp file in here.
    const maxAge = 5 * 60 * 1000;

    fs.readdirSync(this._tempDir)
      .map(name => join(this._tempDir, name))
      .filter(tempFile => {
        try {
          return Date.now() - fs.statSync(tempFile).mtimeMs > maxAge;
        } catch (error) {
          return false;
        }
      })
      .forEach(tempFile => fs.unlinkSync(tempFile));
  }

  _ensureDirectories() {
    this._ensureMainAppDir();
    this._ensureStorageDir();
    this._ensureArchiveDir();
    this._ensureTempDir();
    this._cleanTempDir();
  }

  _getRandomHexString(length = 8) {
    return crypto.randomBytes(Math.ceil(length / 2)).toString('hex').slice(0, length);
  }

  _getTempFile(filePath) {
    const randomString = this._getRandomHexString();
    const tempFilename = basename(filePath).split('.').join(`.TEMP-${randomString}.`);
    return join(this._tempDir, tempFilename);
  }

  get() {
    let data = {};

    if (fs.existsSync(this._mainStorageFile)) {
      data = this._parse(this._mainStorageFile, 'STORAGE_CORRUPT');
    }

    return data;
  }

  getArchive() {
    let archive = {};

    if (fs.existsSync(this._archiveFile)) {
      archive = this._parse(this._archiveFile, 'STORAGE_CORRUPT');
    }

    return archive;
  }

  _parse(filePath, code) {
    const content = fs.readFileSync(filePath, 'utf8');

    try {
      return JSON.parse(content);
    } catch (error) {
      throw new TaskbookError(code, `Storage file is not valid JSON: ${filePath}`, {path: filePath});
    }
  }

  set(data) {
    data = JSON.stringify(data, null, 4);
    const tempStorageFile = this._getTempFile(this._mainStorageFile);

    fs.writeFileSync(tempStorageFile, data, 'utf8');
    fs.renameSync(tempStorageFile, this._mainStorageFile);
  }

  setArchive(archive) {
    const data = JSON.stringify(archive, null, 4);
    const tempArchiveFile = this._getTempFile(this._archiveFile);

    fs.writeFileSync(tempArchiveFile, data, 'utf8');
    fs.renameSync(tempArchiveFile, this._archiveFile);
  }
}

module.exports = Storage;
