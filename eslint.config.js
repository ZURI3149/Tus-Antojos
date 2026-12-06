// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * FE-12: la web no escribe en Supabase. Lee por RLS y escribe por la API (SPEC.md §3.1).
 * Únicas excepciones: las funciones de lectura `report_*` y la subida de fotos con la
 * URL firmada que emite la API (`uploadToSignedUrl`).
 */
const WRITE_HINT = 'Las escrituras van por la API (useApi), no por Supabase (FE-12).';
export const noSupabaseWritesInWeb = [
  'error',
  {
    selector:
      "CallExpression[callee.property.name=/^(insert|upsert|update|delete)$/][callee.object.type='CallExpression'][callee.object.callee.property.name='from']",
    message: `No escribas en tablas de Supabase desde la web. ${WRITE_HINT}`,
  },
  {
    selector: "CallExpression[callee.property.name='rpc']:not([arguments.0.value=/^report_/])",
    message: `Desde la web solo se llaman las funciones de lectura report_*. ${WRITE_HINT}`,
  },
  {
    selector:
      "CallExpression[callee.property.name=/^(upload|update|remove|move|copy)$/][callee.object.callee.property.name='from'][callee.object.callee.object.property.name='storage']",
    message:
      'No escribas en Supabase Storage desde la web: usa la URL firmada de la API (uploadToSignedUrl).',
  },
];

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/dist-e2e-offline/**',
      '**/dist-https/**',
      'certs/**',
      '**/build/**',
      '**/coverage/**',
      '**/node_modules/**',
      '**/playwright-report/**',
      '**/test-results/**',
      'packages/shared/src/db/database.types.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-ignore': true, 'ts-expect-error': 'allow-with-description' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // NestJS inyecta por tipo usando los metadatos de decoradores: una clase usada
    // solo como tipo en un constructor sigue necesitando un import de valor. Con
    // estas opciones, consistent-type-imports no pide convertirlo en `import type`.
    files: ['apps/api/**/*.ts'],
    languageOptions: {
      parserOptions: { emitDecoratorMetadata: true, experimentalDecorators: true },
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat['recommended-latest'], reactRefresh.configs.vite],
    languageOptions: {
      globals: { ...globals.browser },
    },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    ignores: ['apps/web/src/**/*.test.{ts,tsx}', 'apps/web/src/test/**'],
    rules: { 'no-restricted-syntax': noSupabaseWritesInWeb },
  },
  {
    // Componentes generados por shadcn: exportan variantes junto al componente.
    files: ['apps/web/src/components/ui/**/*.tsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  prettier,
);
