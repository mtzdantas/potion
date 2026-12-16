#!/usr/bin/env node
/**
 * Imita o suficiente do Claude Code para os testes: login, hooks e caixa de permissão em que
 * o Enter aprova. Um pedido que contenha "apague" tenta rodar `rm`.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
if (args[0] === 'auth') {
  const loggedIn = process.env.FAKE_CLAUDE_LOGGED_OUT !== '1';
  console.log(JSON.stringify({ loggedIn, subscriptionType: 'teste' }));
  process.exit(loggedIn ? 0 : 1);
}

const { hooks } = JSON.parse(readFileSync(args[args.indexOf('--settings') + 1], 'utf8'));

function emit(event, fields = {}) {
  const input = JSON.stringify({ hook_event_name: event, session_id: 'conversa', ...fields });
  const result = spawnSync('sh', ['-c', hooks[event][0].hooks[0].command], { input });
  return JSON.parse(result.stdout.toString() || '{}');
}

const tool = { tool_name: 'Bash', tool_use_id: 'rm-1', tool_input: { command: 'rm dados.txt' } };
let prompt = '';
let dialogOpen = false;

function submit() {
  const text = prompt;
  prompt = '';
  emit('UserPromptSubmit');
  console.log(`\r\nRECEBIDO<${text}>`);
  if (!text.includes('apague')) return emit('Stop');
  const decision = emit('PreToolUse', tool).hookSpecificOutput?.permissionDecision;
  emit('PermissionRequest', { tool_name: 'Bash' });
  dialogOpen = true;
  console.log(`DECISAO<${decision}> 1. Yes`);
}

function answer(key) {
  if (key !== '\r' && key !== '\x1b') return;
  dialogOpen = false;
  console.log(key === '\r' ? 'APROVADO' : 'RECUSADO');
  if (key === '\r') {
    emit('PostToolUse', tool);
    emit('Stop');
  } else {
    emit('Interrupt');
  }
}

process.stdin.setRawMode(true);
process.stdin.setEncoding('utf8');
process.stdin.on('data', (data) => {
  for (const key of data.replace(/\x1b\[20[01]~/g, '').match(/\x1b\[[^a-zA-Z]*[a-zA-Z]|./gsu) ??
    []) {
    if (dialogOpen) answer(key);
    else if (key === '\r') submit();
    else if (!key.startsWith('\x1b')) prompt += key;
  }
});
emit('SessionStart', { source: 'startup' });
console.log('PRONTO');
