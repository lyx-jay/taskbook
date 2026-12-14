'use strict';

module.exports = `
  Usage
    $ tb [<options> ...]

    Options
        none             Display board view
      --archive, -a      Display archived items
      --begin, -b        Start/pause task
      --check, -c        Check/uncheck task
      --clear            Delete all checked items
      --copy, -y         Copy item description
      --delete, -d       Delete item
      --edit, -e         Edit item description
      --find, -f         Search for items
      --help, -h         Display help message
      --list, -l         List items by attributes
      --move, -m         Move item between boards
      --note, -n         Create note
      --path <dir>       Record a folder path on create, or filter reads
      --paths            Group items by folder path
      --set-path         Update the folder path of an item
      --priority, -p     Update priority of task
      --restore, -r      Restore items from archive
      --star, -s         Star/unstar item
      --taskbook-dir     Define a custom taskbook directory
      --task, -t         Create task
      --timeline, -i     Display timeline view
      --version, -v      Display installed version

    Machine-readable
      --json             Emit one JSON document on stdout, no colors
      --schema           Print the command and flag manifest as JSON
      --dry-run          Compute the change without writing storage
      --stdin            Append stdin to the description
      --id <id>          Target id for --edit, --move, --priority
      --ids <list>       Comma separated ids for --check, --begin, --star,
                         --delete, --restore, --copy
      --input-json <j>   Structured input as JSON, or - to read it from stdin
      --limit <n>        Cap the number of items in the response
      --fields <list>    Keep only these item fields in the response
      --dedupe           With --task/--note, return the existing item instead
                         of creating a duplicate
      --config <path>    Config file to read (same as TB_CONFIG)

    Examples
      $ tb
      $ tb --archive
      $ tb --begin 2 3
      $ tb --check 1 2
      $ tb --clear
      $ tb --copy 1 2 3
      $ tb --delete 4
      $ tb --edit @3 Merge PR #42
      $ tb --find documentation
      $ tb --list pending coding
      $ tb --move @1 cooking
      $ tb --note @coding Mergesort worse-case O(nlogn)
      $ tb --priority @3 2
      $ tb --restore 4
      $ tb --star 2
      $ tb --taskbook-dir .custom-taskbook-dir
      $ tb --task @coding @reviews Review PR #42
      $ tb --task @coding Improve documentation
      $ tb --task Make some buttercream
      $ tb --timeline

    Agent examples
      $ tb --json
      $ tb --json -l pending
      $ tb --json -t --dedupe --stdin @work Fix the login redirect
      $ tb --json -t --input-json '{"description":"Fix the login redirect","boards":["work"],"priority":3}'
      $ tb --json --id 3 -p 3
      $ tb --json -c 1,2,3
      $ tb --json --dry-run -d 4
      $ tb --json -l pending --fields id,description --limit 10
      $ tb --json -t --input-json '{"description":"Fix the redirect","path":"~/code/web"}'
      $ tb --json -l pending --path ~/code/web
      $ tb --json --paths
`;
