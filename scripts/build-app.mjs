import { execSync } from 'node:child_process';

function run(command) {
  execSync(command, { stdio: 'inherit' });
}

run('npx prisma generate');

if (process.env.VERCEL && process.env.DATABASE_URL) {
  console.log('[RIXA Build] Applying Prisma migrations for Vercel deployment...');
  run('npx prisma migrate deploy');
}

run('npx next build');
