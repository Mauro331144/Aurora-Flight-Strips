// Packs everything the relay server needs into release/relay-deploy/ (README "Relay"):
//
//   npm run pack:relay
//
// The image is built here (Docker Desktop) and saved as a file, so the server needs neither the source
// nor the PDFs nor Node - only Docker: copy the folder, `docker load`, `docker compose up -d`
// (ANLEITUNG.md in the folder). Built for x86_64 servers (the usual VPS); an ARM server would need
// `docker buildx build --platform linux/arm64`.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { execFileSync, spawn } = require('node:child_process');
const { pipeline } = require('node:stream/promises');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'release', 'relay-deploy');
const IMAGE = 'ghcr.io/mauro331144/aurora-flight-strips:latest';

async function main() {
  execFileSync('docker', ['compose', 'build', 'relay'], { cwd: ROOT, stdio: 'inherit' });

  fs.rmSync(OUT, { recursive: true, force: true });
  for (const dir of ['deploy', 'download', 'legal']) fs.mkdirSync(path.join(OUT, dir), { recursive: true });

  // the server runs the saved image - no `build:` (it has no source to build from)
  const compose = fs.readFileSync(path.join(ROOT, 'docker-compose.yml'), 'utf8').replace(/^\s*build: \.\r?\n/m, '');
  fs.writeFileSync(path.join(OUT, 'docker-compose.yml'), compose);
  fs.copyFileSync(path.join(ROOT, 'deploy', 'Caddyfile'), path.join(OUT, 'deploy', 'Caddyfile'));
  fs.copyFileSync(path.join(ROOT, '.env.example'), path.join(OUT, '.env.example'));
  fs.copyFileSync(path.join(ROOT, 'deploy', 'ANLEITUNG.md'), path.join(OUT, 'ANLEITUNG.md'));
  fs.copyFileSync(path.join(ROOT, 'deploy', 'update.sh'), path.join(OUT, 'deploy', 'update.sh'));
  for (const file of fs.readdirSync(path.join(ROOT, 'deploy', 'legal'))) {
    fs.copyFileSync(path.join(ROOT, 'deploy', 'legal', file), path.join(OUT, 'legal', file));
  }
  for (const lang of ['en', 'de']) {
    const pdf = path.join(ROOT, 'docs', `MANUAL.${lang}.pdf`); // npm run build:manuals
    if (fs.existsSync(pdf)) fs.copyFileSync(pdf, path.join(OUT, 'download', `MANUAL.${lang}.pdf`));
  }
  const agent = path.join(ROOT, 'release', 'AuroraAgent.exe');
  if (fs.existsSync(agent)) {
    fs.copyFileSync(agent, path.join(OUT, 'download', 'AuroraAgent.exe'));
    console.log('[pack] AuroraAgent.exe beigelegt - gebaut für die richtige Domain? (npm run build:agent -- https://<domain>)');
  } else {
    console.log('[pack] keine AuroraAgent.exe - erst npm run build:agent -- https://<domain>, dann nach download/ legen');
  }

  const saved = path.join(OUT, 'aurora-relay.tar.gz');
  const docker = spawn('docker', ['save', IMAGE], { stdio: ['ignore', 'pipe', 'inherit'] });
  await pipeline(docker.stdout, zlib.createGzip({ level: 6 }), fs.createWriteStream(saved));
  console.log(`[pack] ${path.relative(ROOT, OUT)} fertig, Image ${Math.round(fs.statSync(saved).size / 1048576)} MB`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
