'use strict';

// A renderer that produces no terminal output at all. It records what the
// human renderer would have shown, so the CLI can emit one JSON document.
// Every method mirrors a method on src/render.js.

const ITEM_FIELDS = [
  'id', 'type', 'description', 'path', 'boards', 'priority', 'complete',
  'inProgress', 'starred', 'createdAt', 'createdAtMs'
];

const serializeItem = item => {
  const isTask = Boolean(item._isTask);

  return {
    id: Number(item._id),
    type: isTask ? 'task' : 'note',
    description: item.description,
    path: item.path || null,
    boards: (item.boards || []).slice(),
    priority: isTask ? Number(item.priority) : null,
    complete: isTask ? Boolean(item.isComplete) : null,
    inProgress: isTask ? Boolean(item.inProgress) : null,
    starred: Boolean(item.isStarred),
    createdAt: item._date,
    createdAtMs: item._timestamp
  };
};

const flatten = grouped => {
  const items = [];
  const seen = new Set();

  Object.keys(grouped).forEach(key => {
    grouped[key].forEach(item => {
      const id = Number(item._id);

      if (seen.has(id)) {
        return;
      }

      seen.add(id);
      items.push(serializeItem(item));
    });
  });

  return items;
};

class JsonView {
  constructor() {
    this.result = {items: []};
  }

  _set(key, value) {
    this.result[key] = value;
  }

  successCreate(item) {
    this._set('item', serializeItem(item));
    this._set('items', [serializeItem(item)]);
  }

  itemExists(item) {
    this._set('item', serializeItem(item));
    this._set('items', [serializeItem(item)]);
    this._set('created', false);
  }

  successEdit(id) {
    this._set('updatedIds', [Number(id)]);
  }

  successDelete(ids) {
    this._set('deletedIds', ids.map(Number));
  }

  successMove(id, boards) {
    this._set('moved', {id: Number(id), boards: boards.slice()});
  }

  successPriority(id, level) {
    this._set('priority', {id: Number(id), priority: Number(level)});
  }

  successPath(id, path) {
    this._set('updatedPath', {id: Number(id), path});
  }

  successRestore(ids) {
    this._set('restoredIds', ids.map(Number));
  }

  successCopyToClipboard(ids) {
    this._set('copiedIds', ids.map(Number));
  }

  markComplete(ids) {
    this._set('checkedIds', ids.map(Number));
  }

  markIncomplete(ids) {
    this._set('uncheckedIds', ids.map(Number));
  }

  markStarted(ids) {
    this._set('startedIds', ids.map(Number));
  }

  markPaused(ids) {
    this._set('pausedIds', ids.map(Number));
  }

  markStarred(ids) {
    this._set('starredIds', ids.map(Number));
  }

  markUnstarred(ids) {
    this._set('unstarredIds', ids.map(Number));
  }

  displayByBoard(grouped) {
    this._set('view', 'board');
    this._set('groups', Object.keys(grouped));
    this._set('items', flatten(grouped));
  }

  displayByDate(grouped) {
    this._set('view', 'timeline');
    this._set('groups', Object.keys(grouped));
    this._set('items', flatten(grouped));
  }

  displayPaths(grouped) {
    const paths = Object.keys(grouped).map(key => {
      const summary = {path: key || null, total: grouped[key].length, pending: 0, inProgress: 0, complete: 0, notes: 0};

      grouped[key].forEach(item => {
        if (!item._isTask) {
          summary.notes++;
        } else if (item.isComplete) {
          summary.complete++;
        } else if (item.inProgress) {
          summary.inProgress++;
        } else {
          summary.pending++;
        }
      });

      return summary;
    });

    this._set('view', 'paths');
    this._set('groups', paths.map(path => path.path));
    this._set('paths', paths);
    this._set('items', flatten(grouped));
  }

  displayStats(stats) {
    this._set('stats', stats);
  }
}

module.exports = {JsonView, serializeItem, ITEM_FIELDS};
