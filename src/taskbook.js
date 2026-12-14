#!/usr/bin/env node
'use strict';
const clipboardy = require('clipboardy');
const Task = require('./task');
const Note = require('./note');
const Storage = require('./storage');
const render = require('./render');
const errors = require('./errors');
const {normalizePath, pathMatches} = require('./path-utils');

class Taskbook {
  constructor(options = {}) {
    this._options = options;
    this._render = options.render || render;
    this._dryRun = Boolean(options.dryRun);
    this._dedupe = Boolean(options.dedupe);
    this._writes = 0;
    this._storage = new Storage(options);
  }

  get writes() {
    return this._writes;
  }

  get storagePath() {
    return this._storage.storageFile;
  }

  get lockPath() {
    return this._storage.lockFile;
  }

  lock(options) {
    this._storage.lock(options);
  }

  unlock() {
    this._storage.unlock();
  }

  get _archive() {
    return this._storage.getArchive();
  }

  get _data() {
    return this._storage.get();
  }

  _arrayify(x) {
    return Array.isArray(x) ? x : [x];
  }

  _save(data) {
    this._writes += 1;

    if (this._dryRun) {
      return;
    }

    this._storage.set(data);
  }

  _saveArchive(data) {
    this._writes += 1;

    if (this._dryRun) {
      return;
    }

    this._storage.setArchive(data);
  }

  _removeDuplicates(x) {
    return [...new Set(this._arrayify(x))];
  }

  _generateID(data = this._data) {
    const ids = Object.keys(data).map(id => parseInt(id, 10));
    const max = (ids.length === 0) ? 0 : Math.max(...ids);
    return max + 1;
  }

  _validateIDs(inputIDs, existingIDs = this._getIDs()) {
    if (inputIDs.length === 0) {
      throw errors.missingID();
    }

    inputIDs = this._removeDuplicates(inputIDs);

    const invalid = inputIDs.filter(id => existingIDs.indexOf(Number(id)) === -1);

    if (invalid.length !== 0) {
      throw new errors.TaskbookError(
        'INVALID_ID',
        `Unable to find item${invalid.length > 1 ? 's' : ''} with id${invalid.length > 1 ? 's' : ''}: ${invalid.join(', ')}.`,
        {ids: invalid.map(Number)}
      );
    }

    return inputIDs;
  }

  _isPriorityOpt(x) {
    return ['p:1', 'p:2', 'p:3'].indexOf(x) > -1;
  }

  _getBoards() {
    const {_data} = this;
    const boards = ['My Board'];

    Object.keys(_data).forEach(id => {
      boards.push(..._data[id].boards.filter(x => boards.indexOf(x) === -1));
    });

    return boards;
  }

  _getDates(data = this._data) {
    const dates = [];

    Object.keys(data).forEach(id => {
      if (dates.indexOf(data[id]._date) === -1) {
        dates.push(data[id]._date);
      }
    });

    return dates;
  }

  _getIDs(data = this._data) {
    return Object.keys(data).map(id => parseInt(id, 10));
  }

  _getPriority(desc) {
    const opt = desc.find(x => this._isPriorityOpt(x));
    return opt ? opt[opt.length - 1] : 1;
  }

  _getOptions(input) {
    const [boards, desc] = [[], []];

    if (input.length === 0) {
      throw errors.missingDesc();
    }

    const id = this._generateID();
    const priority = Number(this._getPriority(input));

    input.forEach(x => {
      if (!this._isPriorityOpt(x)) {
        return x.startsWith('@') && x.length > 1 ? boards.push(x) : desc.push(x);
      }
    });

    const description = desc.join(' ');

    if (boards.length === 0) {
      boards.push('My Board');
    }

    return {boards, description, id, priority};
  }

  _getStats() {
    const {_data} = this;
    let [complete, inProgress, pending, notes] = [0, 0, 0, 0];

    Object.keys(_data).forEach(id => {
      if (_data[id]._isTask) {
        return _data[id].isComplete ? complete++ : _data[id].inProgress ? inProgress++ : pending++;
      }

      return notes++;
    });

    const total = complete + pending + inProgress;
    const percent = (total === 0) ? 0 : Math.floor(complete * 100 / total);

    return {percent, complete, inProgress, pending, notes};
  }

  _hasTerms(string, terms) {
    for (const term of terms) {
      if (string.toLocaleLowerCase().indexOf(term.toLocaleLowerCase()) > -1) {
        return string;
      }
    }
  }

  _findDuplicate(description, path = null) {
    const target = description.trim().toLowerCase();

    return Object.values(this._data).find(item =>
      item.description.trim().toLowerCase() === target && (item.path || null) === (path || null)
    );
  }

  _creationPath() {
    const value = this._options.path;

    if (value === undefined) {
      return null;
    }

    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new errors.TaskbookError(
        'MISSING_PATH',
        'Please provide a non-empty value for --path or remove the flag.',
        {flag: 'path'}
      );
    }

    return normalizePath(value);
  }

  _filterByPath(data, filter) {
    Object.keys(data).forEach(id => {
      if (!pathMatches(data[id].path, filter)) {
        delete data[id];
      }
    });

    return data;
  }

  _pathFilter(data) {
    if (this._options.path === undefined) {
      return data;
    }

    if (typeof this._options.path !== 'string' || this._options.path.trim().length === 0) {
      throw new errors.TaskbookError(
        'MISSING_PATH',
        'Please provide a non-empty value for --path or remove the flag.',
        {flag: 'path'}
      );
    }

    return this._filterByPath(data, normalizePath(this._options.path));
  }

  _filterTask(data) {
    Object.keys(data).forEach(id => {
      if (!data[id]._isTask) {
        delete data[id];
      }
    });
    return data;
  }

  _filterStarred(data) {
    Object.keys(data).forEach(id => {
      if (!data[id].isStarred) {
        delete data[id];
      }
    });
    return data;
  }

  _filterInProgress(data) {
    Object.keys(data).forEach(id => {
      if (!data[id]._isTask || !data[id].inProgress) {
        delete data[id];
      }
    });
    return data;
  }

  _filterComplete(data) {
    Object.keys(data).forEach(id => {
      if (!data[id]._isTask || !data[id].isComplete) {
        delete data[id];
      }
    });
    return data;
  }

  _filterPending(data) {
    Object.keys(data).forEach(id => {
      if (!data[id]._isTask || data[id].isComplete) {
        delete data[id];
      }
    });
    return data;
  }

  _filterNote(data) {
    Object.keys(data).forEach(id => {
      if (data[id]._isTask) {
        delete data[id];
      }
    });
    return data;
  }

  _filterByAttributes(attr, data = this._data) {
    if (Object.keys(data).length === 0) {
      return data;
    }

    attr.forEach(x => {
      switch (x) {
        case 'star':
        case 'starred':
          data = this._filterStarred(data);
          break;

        case 'done':
        case 'checked':
        case 'complete':
          data = this._filterComplete(data);
          break;

        case 'progress':
        case 'started':
        case 'begun':
          data = this._filterInProgress(data);
          break;

        case 'pending':
        case 'unchecked':
        case 'incomplete':
          data = this._filterPending(data);
          break;

        case 'todo':
        case 'task':
        case 'tasks':
          data = this._filterTask(data);
          break;

        case 'note':
        case 'notes':
          data = this._filterNote(data);
          break;

        default:
          break;
      }
    });

    return data;
  }

  _groupByBoard(data = this._data, boards = this._getBoards()) {
    const grouped = {};

    if (boards.length === 0) {
      boards = this._getBoards();
    }

    Object.keys(data).forEach(id => {
      boards.forEach(board => {
        if (data[id].boards.includes(board)) {
          if (Array.isArray(grouped[board])) {
            return grouped[board].push(data[id]);
          }

          grouped[board] = [data[id]];
          return grouped[board];
        }
      });
    });

    return grouped;
  }

  _groupByDate(data = this._data, dates = this._getDates()) {
    const grouped = {};

    Object.keys(data).forEach(id => {
      dates.forEach(date => {
        if (data[id]._date === date) {
          if (Array.isArray(grouped[date])) {
            return grouped[date].push(data[id]);
          }

          grouped[date] = [data[id]];
          return grouped[date];
        }
      });
    });

    return grouped;
  }

  _groupByPath(data = this._data) {
    const grouped = {};

    Object.keys(data).forEach(id => {
      const key = data[id].path || '';
      grouped[key] = grouped[key] || [];
      grouped[key].push(data[id]);
    });

    const ordered = {};

    Object.keys(grouped).filter(Boolean).sort().forEach(key => {
      ordered[key] = grouped[key];
    });

    if (grouped['']) {
      ordered[''] = grouped[''];
    }

    return ordered;
  }

  _saveItemToArchive(item) {
    const {_archive} = this;
    const archiveID = this._generateID(_archive);

    item._id = archiveID;
    _archive[archiveID] = item;

    this._saveArchive(_archive);
  }

  _saveItemToStorage(item) {
    const {_data} = this;
    const restoreID = this._generateID();

    item._id = restoreID;
    _data[restoreID] = item;

    this._save(_data);
  }

  createNote(desc) {
    const {id, description, boards} = this._getOptions(desc);
    const path = this._creationPath();
    const duplicate = this._dedupe ? this._findDuplicate(description, path) : undefined;

    if (duplicate) {
      this._render.itemExists(duplicate);
      return;
    }

    const note = new Note({id, description, boards, path});
    const {_data} = this;
    _data[id] = note;
    this._save(_data);
    this._render.successCreate(note);
  }

  copyToClipboard(ids) {
    ids = this._validateIDs(ids);
    const {_data} = this;
    const descriptions = [];

    ids.forEach(id => descriptions.push(_data[id].description));

    clipboardy.writeSync(descriptions.join('\n'));
    this._render.successCopyToClipboard(ids);
  }

  checkTasks(ids) {
    ids = this._validateIDs(ids);
    const {_data} = this;
    const [checked, unchecked] = [[], []];

    ids.forEach(id => {
      if (_data[id]._isTask) {
        _data[id].inProgress = false;
        _data[id].isComplete = !_data[id].isComplete;
        return _data[id].isComplete ? checked.push(id) : unchecked.push(id);
      }
    });

    this._save(_data);
    this._render.markComplete(checked);
    this._render.markIncomplete(unchecked);
  }

  beginTasks(ids) {
    ids = this._validateIDs(ids);
    const {_data} = this;
    const [started, paused] = [[], []];

    ids.forEach(id => {
      if (_data[id]._isTask) {
        _data[id].isComplete = false;
        _data[id].inProgress = !_data[id].inProgress;
        return _data[id].inProgress ? started.push(id) : paused.push(id);
      }
    });

    this._save(_data);
    this._render.markStarted(started);
    this._render.markPaused(paused);
  }

  createTask(desc) {
    const {boards, description, id, priority} = this._getOptions(desc);
    const path = this._creationPath();
    const duplicate = this._dedupe ? this._findDuplicate(description, path) : undefined;

    if (duplicate) {
      this._render.itemExists(duplicate);
      return;
    }

    const task = new Task({id, description, boards, priority, path});
    const {_data} = this;
    _data[id] = task;
    this._save(_data);
    this._render.successCreate(task);
  }

  deleteItems(ids) {
    ids = this._validateIDs(ids);
    const {_data} = this;

    ids.forEach(id => {
      this._saveItemToArchive(_data[id]);
      delete _data[id];
    });

    this._save(_data);
    this._render.successDelete(ids);
  }

  displayArchive() {
    this._render.displayByDate(this._groupByDate(this._archive, this._getDates(this._archive)));
  }

  displayByBoard() {
    const data = this._pathFilter(this._data);
    this._render.displayByBoard(this._groupByBoard(data));
  }

  displayByDate() {
    const data = this._pathFilter(this._data);
    this._render.displayByDate(this._groupByDate(data));
  }

  displayPaths() {
    const data = this._pathFilter(this._data);
    this._render.displayPaths(this._groupByPath(data));
  }

  displayStats() {
    this._render.displayStats(this._getStats());
  }

  editDescription(input) {
    const targets = input.filter(x => x.startsWith('@'));

    if (targets.length === 0) {
      throw errors.missingID();
    }

    if (targets.length > 1) {
      throw errors.invalidIDsNumber();
    }

    const [target] = targets;
    const id = this._validateIDs(target.replace('@', ''));
    const newDesc = input.filter(x => x !== target).join(' ');

    if (newDesc.length === 0) {
      throw errors.missingDesc();
    }

    const {_data} = this;
    _data[id].description = newDesc;
    this._save(_data);
    this._render.successEdit(id);
  }

  findItems(terms) {
    const result = {};
    const {_data} = this;

    Object.keys(_data).forEach(id => {
      if (!this._hasTerms(_data[id].description, terms)) {
        return;
      }

      result[id] = _data[id];
    });

    this._render.displayByBoard(this._groupByBoard(result));
  }

  listByAttributes(terms) {
    let [boards, attributes] = [[], []];
    const storedBoards = this._getBoards();

    terms.forEach(x => {
      if (storedBoards.indexOf(`@${x}`) === -1) {
        return x === 'myboard' ? boards.push('My Board') : attributes.push(x);
      }

      return boards.push(`@${x}`);
    });

    [boards, attributes] = [boards, attributes].map(x => this._removeDuplicates(x));

    const data = this._pathFilter(this._filterByAttributes(attributes));
    this._render.displayByBoard(this._groupByBoard(data, boards));
  }

  moveBoards(input) {
    let boards = [];
    const targets = input.filter(x => x.startsWith('@'));

    if (targets.length === 0) {
      throw errors.missingID();
    }

    if (targets.length > 1) {
      throw errors.invalidIDsNumber();
    }

    const [target] = targets;
    const id = this._validateIDs(target.replace('@', ''));

    input.filter(x => x !== target).forEach(x => {
      boards.push(x === 'myboard' ? 'My Board' : `@${x}`);
    });

    if (boards.length === 0) {
      throw errors.missingBoards();
    }

    boards = this._removeDuplicates(boards);

    const {_data} = this;
    _data[id].boards = boards;
    this._save(_data);
    this._render.successMove(id, boards);
  }

  restoreItems(ids) {
    ids = this._validateIDs(ids, this._getIDs(this._archive));
    const {_archive} = this;
    const restored = [];

    ids.forEach(id => {
      this._saveItemToStorage(_archive[id]);
      restored.push(_archive[id]._id);
      delete _archive[id];
    });

    this._saveArchive(_archive);
    this._render.successRestore(restored);
  }

  starItems(ids) {
    ids = this._validateIDs(ids);
    const {_data} = this;
    const [starred, unstarred] = [[], []];

    ids.forEach(id => {
      _data[id].isStarred = !_data[id].isStarred;
      return _data[id].isStarred ? starred.push(id) : unstarred.push(id);
    });

    this._save(_data);
    this._render.markStarred(starred);
    this._render.markUnstarred(unstarred);
  }

  updatePriority(input) {
    const level = input.find(x => ['1', '2', '3'].indexOf(x) > -1);

    if (!level) {
      throw errors.invalidPriority();
    }

    const targets = input.filter(x => x.startsWith('@'));

    if (targets.length === 0) {
      throw errors.missingID();
    }

    if (targets.length > 1) {
      throw errors.invalidIDsNumber();
    }

    const [target] = targets;
    const id = this._validateIDs(target.replace('@', ''));

    const {_data} = this;
    _data[id].priority = Number(level);
    this._save(_data);
    this._render.successPriority(id, level);
  }

  updatePath(input) {
    const flags = this._options;
    let idValue = flags.id;
    let pathValue = flags.path;

    if (input.length >= 2) {
      idValue = input[0];
      pathValue = input.slice(1).join(' ');
    }

    if (idValue === undefined) {
      throw errors.missingID();
    }

    if (typeof pathValue !== 'string' || pathValue.trim().length === 0) {
      throw new errors.TaskbookError(
        'MISSING_PATH',
        'Please provide a non-empty value for --path or remove the flag.',
        {flag: 'path'}
      );
    }

    const id = this._validateIDs([String(idValue).replace(/^@/, '')]);
    const path = normalizePath(pathValue);
    const {_data} = this;

    _data[id].path = path;
    this._save(_data);
    this._render.successPath(id, path);
  }

  clear() {
    const ids = [];
    const {_data} = this;

    Object.keys(_data).forEach(id => {
      if (_data[id].isComplete) {
        ids.push(id);
      }
    });

    if (ids.length === 0) {
      return;
    }

    this.deleteItems(ids);
  }
}

module.exports = Taskbook;
