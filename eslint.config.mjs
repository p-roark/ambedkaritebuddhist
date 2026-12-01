import nextCoreWebVitals from 'eslint-config-next/core-web-vitals'
import nextTypescript from 'eslint-config-next/typescript'

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    // React Compiler advisory rules (new in eslint-plugin-react-hooks v6+).
    // Kept as warnings until the flagged components are refactored.
    rules: {
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/immutability': 'warn',
    },
  },
  {
    // CommonJS config files (next.config.js, postcss.config.js) use require().
    files: ['*.js', '*.cjs'],
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    ignores: [
      'node_modules/**',
      '.next/**',
      '.open-next/**',
      '.wrangler/**',
      '.vercel/**',
      'coverage/**',
      'prisma/**',
      'next-env.d.ts',
    ],
  },
]

export default eslintConfig
