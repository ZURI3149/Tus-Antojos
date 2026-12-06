#!/usr/bin/env node
// `pnpm dev:https` (SPEC-tls TL-D6): la web por https en la red local, para abrirla desde una
// tablet o un celular. La web hace de proxy de la API (/api) y de Supabase (/supabase), así que
// el navegador solo habla con https://<ip>:5173. Con --preview compila y sirve el build de
// producción (con service worker y CSP) en lugar del servidor de desarrollo.
import { spawn } from 'node:child_process';
import { networkInterfaces } from 'node:os';

const PORT = Number(process.env.DEV_HTTPS_PORT ?? 5173);

/** Primera IPv4 privada de la máquina (192.168.x.x, 10.x.x.x o 172.16–31.x.x). */
function lanIp() {
  const candidates = Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && (i.family === 'IPv4' || i.family === 4) && !i.internal)
    .map((i) => i.address);
  const isPrivate = (ip) =>
    ip.startsWith('192.168.') || ip.startsWith('10.') || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);
  return candidates.find(isPrivate) ?? candidates[0];
}

const ip = process.env.DEV_HTTPS_HOST ?? lanIp();
if (!ip) {
  console.error('No se encontró una IP de la red local. Define DEV_HTTPS_HOST=<ip> y reintenta.');
  process.exit(1);
}

const origin = `https://${ip}:${PORT}`;
const env = {
  ...process.env,
  VITE_API_URL: `${origin}/api`,
  VITE_SUPABASE_URL: `${origin}/supabase`,
  // mkcert instala su CA solo en el almacén NSS del usuario (Chrome y Firefox en Linux), sin
  // sudo. Para el almacén del sistema: TRUST_STORES=system,nss pnpm dev:https
  TRUST_STORES: process.env.TRUST_STORES ?? 'nss',
};

function run(args) {
  return new Promise((resolve) => {
    const child = spawn('pnpm', ['exec', 'vite', ...args], { stdio: 'inherit', env });
    child.on('exit', (code) => resolve(code ?? 1));
  });
}

console.log(`\n  Tus Antojos por https en la red local: ${origin}`);
console.log('  En la tablet o el celular instala antes la CA de certs/rootCA.pem (ver README).\n');

if (process.argv.includes('--preview')) {
  const outDir = 'dist-https';
  const built = await run(['build', '--mode', 'https', '--outDir', outDir, '--emptyOutDir']);
  if (built !== 0) process.exit(built);
  process.exit(
    await run([
      'preview',
      '--mode',
      'https',
      '--outDir',
      outDir,
      '--port',
      String(PORT),
      '--strictPort',
    ]),
  );
} else {
  process.exit(await run(['--mode', 'https', '--port', String(PORT), '--strictPort']));
}
