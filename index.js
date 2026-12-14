#!/usr/bin/env node
'use strict';
const Taskbook = require('./src/taskbook');

// Dispatch order matters: the first flag that is set wins, exactly as before.
const COMMANDS = [
  ['archive', ({taskbook}) => taskbook.displayArchive()],
  ['task', ({taskbook, input}) => taskbook.createTask(input)],
  ['restore', ({taskbook, input}) => taskbook.restoreItems(input)],
  ['note', ({taskbook, input}) => taskbook.createNote(input)],
  ['delete', ({taskbook, input}) => taskbook.deleteItems(input)],
  ['check', ({taskbook, input}) => taskbook.checkTasks(input)],
  ['begin', ({taskbook, input}) => taskbook.beginTasks(input)],
  ['star', ({taskbook, input}) => taskbook.starItems(input)],
  ['priority', ({taskbook, input}) => taskbook.updatePriority(input)],
  ['copy', ({taskbook, input}) => taskbook.copyToClipboard(input)],
  ['timeline', ({taskbook}) => {
    taskbook.displayByDate();
    taskbook.displayStats();
  }],
  ['find', ({taskbook, input}) => taskbook.findItems(input)],
  ['list', ({taskbook, input}) => {
    taskbook.listByAttributes(input);
    taskbook.displayStats();
  }],
  ['paths', ({taskbook}) => {
    taskbook.displayPaths();
    taskbook.displayStats();
  }],
  ['edit', ({taskbook, input}) => taskbook.editDescription(input)],
  ['move', ({taskbook, input}) => taskbook.moveBoards(input)],
  ['setPath', ({taskbook, input}) => taskbook.updatePath(input)],
  ['clear', ({taskbook}) => taskbook.clear()]
];

const create = (flags = {}) => new Taskbook(flags);

const run = (taskbook, input, flags = {}) => {
  const matched = COMMANDS.find(([flag]) => flags[flag]);

  if (matched) {
    const [command, execute] = matched;
    execute({taskbook, input});
    return {command, taskbook};
  }

  taskbook.displayByBoard();
  taskbook.displayStats();
  return {command: 'board', taskbook};
};

const taskbookCLI = (input, flags = {}) => run(create(flags), input, flags);

taskbookCLI.create = create;
taskbookCLI.run = run;
taskbookCLI.commands = COMMANDS.map(([flag]) => flag);

module.exports = taskbookCLI;
