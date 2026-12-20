import { execFileSync } from 'node:child_process'
import { rmSync } from 'node:fs'
function pack(filename, files, exclude = []) {
  const dest = 'dist/' + filename + '.zip'
  rmSync(dest, { force: true })
  execFileSync('zip', ['-qr', '-3', dest, ...files, ...(exclude.length ? ['-x', ...exclude] : [])])
  execFileSync('unzip', ['-tq', dest])
  console.log('Verified ' + dest)
}
pack('flash-clip-web', [
  'apps/studio/out',
  'scripts/serve.mjs',
  'scripts/local-media.mjs',
  'README.md',
  'documentation',
])
pack(
  'flash-clip-source',
  [
    'apps',
    'packages',
    'scripts',
    'documentation',
    'tests',
    'README.md',
    'package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    'tsconfig.json',
    'eslint.config.mjs',
    '.gitignore',
    '.prettierrc',
    '.prettierignore',
  ],
  [
    '*/.next/*',
    '*/out/*',
    '*/node_modules/*',
    '*/public/runtime/*',
    '*/public/flash-clip-chrome.zip',
    '*/next-env.d.ts',
    '*.tsbuildinfo',
  ],
)
execFileSync('unzip', ['-tq', 'dist/flash-clip-chrome.zip'])
