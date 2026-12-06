// Shared by the browser and the Node bridge: turns a tool call into an activity.

export const ACTIVITIES = [
  'arriving', 'idle', 'thinking', 'listening', 'planning', 'delegating',
  'coding', 'reading', 'research', 'terminal', 'waiting', 'done',
];

const TOOL_RULES = [
  [/^(Edit|Write|MultiEdit|NotebookEdit|str_replace_based_edit_tool|create_file|apply_patch)$/i, 'coding'],
  [/^(Read|Grep|Glob|LS|NotebookRead|view|ToolSearch)$/i, 'reading'],
  [/^(WebSearch|WebFetch|web_search|web_fetch)$/i, 'research'],
  [/^(Bash|BashOutput|KillShell|KillBash|PowerShell|Monitor|shell)$/i, 'terminal'],
  [/^(TodoWrite|TaskCreate|TaskUpdate|TaskList|TaskGet|TaskStop|ExitPlanMode|EnterPlanMode)$/i, 'planning'],
  [/^(Task|Agent|SendMessage)$/i, 'delegating'],
  [/^(AskUserQuestion)$/i, 'waiting'],
  [/^Skill$/i, 'reading'],
  [/^mcp__.*(search|fetch|query|read|list|get)/i, 'research'],
  [/^mcp__/i, 'terminal'],
];

export const DELEGATION_TOOLS = /^(Task|Agent)$/i;

export function activityForTool(toolName) {
  const name = String(toolName || '');
  for (const [re, act] of TOOL_RULES) if (re.test(name)) return act;
  return 'thinking';
}

export function trunc(s, n = 48) {
  if (s == null) return '';
  const one = String(s).replace(/\s+/g, ' ').trim();
  return one.length > n ? one.slice(0, n - 1) + '…' : one;
}

function baseName(p) {
  return String(p).split(/[\\/]/).filter(Boolean).pop() || String(p);
}

export function detailForTool(toolName, input) {
  const i = input && typeof input === 'object' ? input : {};
  if (DELEGATION_TOOLS.test(toolName || '')) {
    return trunc([i.subagent_type, i.description].filter(Boolean).join(': '), 60);
  }
  if (i.file_path || i.path || i.notebook_path) return baseName(i.file_path || i.path || i.notebook_path);
  if (i.command) return trunc(i.command, 48);
  if (i.query) return trunc(`"${i.query}"`, 48);
  if (i.url) {
    try { return new URL(i.url).hostname; } catch { return trunc(i.url, 40); }
  }
  if (i.pattern) return trunc(i.pattern, 40);
  if (Array.isArray(i.todos)) return `${i.todos.length} item`;
  if (i.subject) return trunc(i.subject, 48);
  if (i.skill) return trunc(i.skill, 40);
  if (i.question) return trunc(i.question, 48);
  return trunc(toolName, 40);
}

export function classifyTool(toolName, input) {
  return { activity: activityForTool(toolName), detail: detailForTool(toolName, input) };
}

// Rough role from an agent's name and description, used to dress the character.
const ROLE_RULES = [
  ['boss', /orchestrat|manager|lead|koordinator/i],
  ['research', /riset|research|peneliti|explor|investig|analis/i],
  ['security', /secur|keamanan|audit|assurance|review/i],
  ['tester', /test|verif|qa|penguji|check|smoke/i],
  ['docs', /doc|writer|penulis|dokumen|readme|changelog/i],
  ['ops', /deploy|network|jaringan|devops|infra|server|environment|packag|database|postgres|backup/i],
  ['coder', /dev|code|coder|engineer|pengembang|implement|frontend|backend|build/i],
];

export function guessRole(name = '', description = '') {
  const text = `${name} ${description}`;
  for (const [role, re] of ROLE_RULES) if (re.test(text)) return role;
  return 'generic';
}
