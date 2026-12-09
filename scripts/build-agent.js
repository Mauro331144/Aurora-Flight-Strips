// Builds release/AuroraAgent.exe - the small program controllers run next to Aurora (README "Relay").
//
//   npm run build:agent -- https://relay.example.com
//
// The relay address goes into the exe (backend/src/relay/agent-defaults.json, not in git), so the
// controllers only start it. Signed when SIGN_PFX is set (signtool from the Windows SDK in PATH,
// or SIGNTOOL = its path): SIGN_PFX = certificate file, SIGN_PASSWORD = its password.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const relayUrl = (process.argv[2] || '').replace(/\/+$/, '');
if (!/^https?:\/\/[^\s"'<>]+$/.test(relayUrl)) {
  console.error('Relay-Adresse fehlt: npm run build:agent -- https://relay.example.com');
  process.exit(1);
}

const backend = path.join(__dirname, '..', 'backend');
const out = path.join(__dirname, '..', 'release', 'AuroraAgent.exe');
fs.writeFileSync(path.join(backend, 'src', 'relay', 'agent-defaults.json'), `${JSON.stringify({ relayUrl }, null, 2)}\n`);

// relative output: npx needs a shell on Windows, and the project path may contain spaces
execFileSync('npx', ['pkg', 'src/relay/agent.js', '--targets', 'node22-win-x64', '--output', '../release/AuroraAgent.exe'], { cwd: backend, stdio: 'inherit', shell: true });

if (process.env.SIGN_PFX) {
  const args = ['sign', '/fd', 'sha256', '/tr', 'http://timestamp.digicert.com', '/td', 'sha256', '/f', process.env.SIGN_PFX];
  if (process.env.SIGN_PASSWORD) args.push('/p', process.env.SIGN_PASSWORD);
  execFileSync(process.env.SIGNTOOL || 'signtool', [...args, out], { stdio: 'inherit' });
  console.log('[agent] signiert');
} else {
  console.log('[agent] nicht signiert (SIGN_PFX nicht gesetzt) - Windows SmartScreen warnt beim ersten Start');
}
console.log(`[agent] ${out} -> Relay ${relayUrl}`);
