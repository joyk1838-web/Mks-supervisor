import readline from 'node:readline';
import { handleMcpJsonRpc, type JsonRpcRequest } from './core';

// Stdio MCP server for Claude Desktop / local Claude Code.
// Never write logs to stdout because stdout carries strictly JSON-RPC 2.0 messages.
const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

function send(payload: unknown): void {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

let inFlight = 0;
let stdinClosed = false;

function maybeExit(): void {
  if (stdinClosed && inFlight === 0) {
    process.exit(0);
  }
}

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let parsed: JsonRpcRequest;
  try {
    parsed = JSON.parse(trimmed) as JsonRpcRequest;
  } catch {
    send({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error: invalid JSON.' },
    });
    return;
  }

  inFlight += 1;
  try {
    const response = await handleMcpJsonRpc(parsed);
    if (response !== null) {
      send(response);
    }
  } catch (err: any) {
    console.error('[MCP stdio] Unexpected error:', err);
    if (parsed.id !== undefined) {
      send({
        jsonrpc: '2.0',
        id: parsed.id ?? null,
        error: { code: -32603, message: err?.message || 'Internal MCP error.' },
      });
    }
  } finally {
    inFlight -= 1;
    maybeExit();
  }
});

rl.on('close', () => {
  stdinClosed = true;
  maybeExit();
});
