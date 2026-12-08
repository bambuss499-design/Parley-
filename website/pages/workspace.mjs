/**
 * The connected folder: the boundary that makes tools useful and survivable.
 */
export default {
  path: 'workspace.html',
  kicker: 'Product',
  title: 'Workspace',
  lede: 'One folder the assistant can read and write. The boundary is the feature.',
  blocks: [
    { t: 'h2', text: 'Why a folder and not a disk' },
    { t: 'p', text: 'Tools that touch files need a limit. Without one, "sort my notes" and "clean up the old files" are the same instruction, and only one of them is recoverable. The connected folder is the limit: every read and every write is resolved against it, and anything that escapes it is refused before it happens.' },
    { t: 'note', kind: 'caution', text: 'The folder can still be damaged. A boundary is not a backup. If the folder matters, put it under version control; the app writes plain files precisely so that you can.' },

    { t: 'h2', text: 'Read-only mode' },
    { t: 'p', text: 'Read-only refuses every write, and the refusal is enforced in the core rather than by hiding a button. An agent in read-only mode can look at everything in the folder and change nothing, which is the right default for a chat you have not read the prompts of.' },

    { t: 'h2', text: 'Seeing changes first' },
    { t: 'p', text: 'A write arrives as a diff. You see the lines that will change, in place, before the file is touched. This is the single most useful thing the interface does: a model that is about to delete the wrong function looks exactly like a model that is about to delete the right one, until you read the diff.' },

    { t: 'h2', text: 'What an agent can do inside it' },
    { t: 'table', caption: 'Tools, and what each is bounded by.', head: ['Tool', 'Can', 'Cannot'], rows: [
      ['Read file', 'Read anything inside the folder', 'Follow a path that escapes it'],
      ['Write file', 'Create or replace a file, after a diff', 'Write when read-only is on'],
      ['List', 'Walk the folder', 'See outside it'],
      ['Run command', 'Run in the folder', 'Bypass the workspace mode'],
    ] },

    { t: 'h2', text: 'Files it will not touch' },
    { t: 'ul', items: [
      'Paths beginning with <code>..</code> after resolution.',
      'Absolute paths outside the folder.',
      'Symbolic links that point out of it.',
    ] },
    { t: 'p', text: 'These are refused rather than sanitised. A sanitised path is a guess about what was meant; a refusal is a question you get to answer.' },

    { t: 'h2', text: 'A folder per project' },
    { t: 'p', text: 'The connection is per chat, not global, so a chat about one project cannot accidentally reach another. Switching conversations switches the folder.' },
  ],
};
