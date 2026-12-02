import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const schemaPath = path.resolve(process.cwd(), 'prisma/schema.prisma');

function getGeneratedClientPaths() {
  try {
    const pkgDir = path.dirname(require.resolve('@prisma/client/package.json'));
    const prismaDir = path.resolve(pkgDir, '../../.prisma/client');
    return {
      indexDts: path.join(prismaDir, 'index.d.ts'),
      winEngine: path.join(prismaDir, 'query_engine-windows.dll.node'),
    };
  } catch {
    return null;
  }
}

if (process.platform === 'win32') {
  const paths = getGeneratedClientPaths();
  if (paths && fs.existsSync(paths.indexDts) && fs.existsSync(paths.winEngine)) {
    const schemaMtime = fs.statSync(schemaPath).mtimeMs;
    const clientMtime = fs.statSync(paths.indexDts).mtimeMs;
    if (clientMtime >= schemaMtime) {
      console.log('✔ Prisma Client is already up to date.');
      process.exit(0);
    }
  }
}

try {
  execSync('prisma generate', { stdio: 'inherit' });
} catch (err) {
  if (process.platform === 'win32') {
    const paths = getGeneratedClientPaths();
    if (paths && fs.existsSync(paths.indexDts) && fs.existsSync(paths.winEngine)) {
      console.warn('⚠️ Prisma query engine DLL is locked by another process on Windows; using existing generated client.');
      process.exit(0);
    }
  }
  throw err;
}
