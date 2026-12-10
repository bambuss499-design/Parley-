/**
 * Autopilot and tools: what the agent can do, and what stops it.
 */
export default {
  path: 'agents.html',
  kicker: 'How it works',
  title: 'Agents',
  lede: 'Autopilot lets a chat continue its own work for a bounded number of turns. That is a powerful thing to hand to a model, so the bounds matter more than the feature.',
  blocks: [
    { t: 'note', kind: 'caution', text: 'An agent with write access can change your files. Read-only mode is there for a reason and should be the default for anything you have not read the code of.' },

    { t: 'h2', text: 'What a turn is' },
    { t: 'p', text: 'The model produces text, optionally asks to run a command or write a file, sees the result, and continues. One turn is one request–response cycle including whatever tools it used. Autopilot repeats that until a limit is reached or the work is done.' },

    { t: 'h2', text: 'Roblox Studio' },
    { t: 'p', text: 'A chat can be a Roblox Studio chat. Turn <strong>Roblox</strong> on in the message toolbar and the same chat window, model picker and history stay put; what changes is that the model is told about the place open in Studio and may ask to inspect or script it.' },
    { t: 'p', text: 'It is not a provider tool API. The request is a fenced JSON block at the end of an answer, which is why it works with a local GGUF, with every cloud provider, and through the browser bridge: the bridge carries text, and a JSON block is text. A model with no tool support at all can still drive Studio.' },
    { t: 'table', caption: 'What the mode does with a request.', head: ['Step', 'What happens'], rows: [
      ['The model asks', 'The request is removed from the answer and shown as a card with its arguments'],
      ['You read it', 'Nothing reaches the place until you press Run'],
      ['You press Run', 'The tool runs in Studio and the result is sent back to the model in the same chat'],
      ['You press Decline', 'The model is told the call was refused and not to retry it'],
    ] },
    { t: 'note', kind: 'caution', text: '<strong>The place is live.</strong> These tools change the open place, not a copy. Work on a copy if the place matters, and read the arguments before running a call you did not expect.' },
    { t: 'p', text: 'Studio must be running with its built-in MCP server turned on: <strong>Assistant → … → Manage MCP Servers → Enable Studio as MCP server</strong>. The connection is local; Parley never sends the Studio session anywhere and never stores a Roblox password. If Studio is not connected the chat says so rather than pretending it can see a place.' },

    { t: 'h2', text: 'The limits' },
    { t: 'table', caption: 'Every one of these is enforced in the core, not in the interface.', head: ['Limit', 'Default', 'What happens at the limit'], rows: [
      ['Turns', '40', 'Stops; the transcript keeps everything'],
      ['Minutes', '120', 'Stops, even mid-generation'],
      ['Consecutive errors', '3', 'Stops rather than retrying forever'],
      ['Folder', 'The connected one', 'A path outside it is refused'],
      ['Write access', 'Depends on mode', 'Read-only refuses every write'],
    ] },

    { t: 'h2', text: 'Pause and resume' },
    { t: 'p', text: 'Autopilot can be paused from the phone as well as the desktop. A paused run keeps its turn count and resumes from it rather than starting over, which matters when a run is expensive.' },

    { t: 'h2', text: 'The tool protocol' },
    { t: 'p', text: 'Tools are requested by ending a reply with a fenced JSON block. That is unglamorous and works with every provider, including the ones with no function-calling API. The interface parses it, acts on it, and keeps the block out of the transcript.' },
    { t: 'code', text: `{"tool": "parley_call", "arguments": {"action": "invite"}}` },
    { t: 'p', text: 'The parser accepts the shapes models actually emit: a fenced block, a bare object, <code>name</code>/<code>parameters</code> instead of <code>tool</code>/<code>arguments</code>, and the action as a suffix of the tool name.' },

    { t: 'h2', text: 'Why the boundaries are where they are' },
    { t: 'p', text: 'A model that can write anywhere can overwrite the thing it is running from. Confining it to one folder means the worst case is losing that folder, which is recoverable, rather than the system, which is not.' },
    { t: 'p', text: 'The error limit exists because a model that fails the same way four times will fail four hundred times. Stopping early is not refusing to help; it is refusing to burn your tokens proving a point.' },

    { t: 'h2', text: 'What it is bad at' },
    { t: 'ul', items: [
      'Long refactors. It will do them; it will also lose track of what it has already changed.',
      'Anything needing a decision you have not given it. It will guess, confidently.',
      'Knowing when to stop. The turn limit is doing the job a person would.',
    ] },
  ],
};
