import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**'] },
  eslint.configs.recommended,
  tseslint.configs.recommended,
  { files: ['scripts/**/*.mjs', 'backend/**/*.ts'], languageOptions: { globals: globals.node } },
  { files: ['frontend/**/*.{ts,tsx}'], languageOptions: { globals: globals.browser } },
  // ADR-0012 / DD-03: routes are only registered through createRouter() of @metro/shared/auth.
  {
    files: ['backend/*/src/**/*.ts'],
    ignores: ['backend/shared/src/auth.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...[
          "CallExpression[callee.object.name='express'][callee.property.name='Router']",
          "CallExpression[callee.name='Router']",
          "CallExpression[callee.object.name='app'][callee.property.name=/^(get|post|put|patch|delete|all|head|options|route)$/]",
          "CallExpression[callee.object.name='app'][callee.property.name='use'] > :matches(ArrowFunctionExpression, FunctionExpression)[params.length<4]",
        ].map((selector) => ({
          selector,
          message: 'Register routes with createRouter() and an auth marker from @metro/shared/auth (ADR-0012).',
        })),
      ],
    },
  },
);
