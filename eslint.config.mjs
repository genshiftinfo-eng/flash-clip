import ts from 'typescript-eslint'
import js from '@eslint/js'
export default [
  {
    ignores: [
      '**/.next/**',
      '**/out/**',
      '**/dist/**',
      '**/public/**',
      '**/next-env.d.ts',
      'test-results/**',
    ],
  },
  ...[js.configs.recommended, ...ts.configs.recommended].map((config) => ({
    ...config,
    files: ['**/*.ts', '**/*.tsx'],
  })),
]
