// Root `npm run dev`: server + client together.
// The client package is created by Dev B (step B0); until then only the server starts.
import concurrently from 'concurrently';
import { existsSync } from 'node:fs';

const commands = [{ command: 'npm run dev -w @chaitech/server', name: 'server', prefixColor: 'cyan' }];

if (existsSync('packages/client/package.json')) {
  commands.push({ command: 'npm run dev -w @chaitech/client', name: 'client', prefixColor: 'magenta' });
} else {
  console.log('[dev] packages/client not found yet (Dev B, step B0): starting the server only.');
}

const { result } = concurrently(commands, { killOthers: ['failure'] });
result.catch(() => process.exit(1));
