import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(rootDir, 'dist');

const EXCLUDED_TOP_LEVEL = new Set([
  'dist',
  'node_modules',
  'netlify',
  'scripts',
  '_archive',
  'package.json',
  'package-lock.json',
  'netlify.toml',
  'index copy.html',
]);

const MARKDOWN_EXT = /\.(md|markdown)$/i;

function shouldInclude(srcPath) {
  const rel = path.relative(rootDir, srcPath);
  if (!rel) return true;

  const segments = rel.split(path.sep);
  if (EXCLUDED_TOP_LEVEL.has(segments[0])) return false;
  if (segments.some((seg) => seg.startsWith('.'))) return false;
  if (MARKDOWN_EXT.test(segments[segments.length - 1])) return false;

  return true;
}

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

for (const entry of fs.readdirSync(rootDir)) {
  const src = path.join(rootDir, entry);
  if (!shouldInclude(src)) continue;
  fs.cpSync(src, path.join(distDir, entry), { recursive: true, filter: shouldInclude });
}

console.log(`Built public bundle at ${distDir}`);
