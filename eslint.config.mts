import tseslint from 'typescript-eslint';
import obsidianmd from 'eslint-plugin-obsidianmd';
import globals from 'globals';
import { globalIgnores, defineConfig } from 'eslint/config'; // <-- Added defineConfig

export default defineConfig(
    globalIgnores([
        'node_modules',
        'dist',
        'esbuild.config.mjs',
        'version-bump.mjs',
        'versions.json',
        'main.js',
        'package.json',
        'package-lock.json',
        'tsconfig.json',
        'test-vault',
        'test/.build',
    ]),
    {
        languageOptions: {
            globals: {
                ...globals.browser,
            },
            parserOptions: {
                projectService: {
                    allowDefaultProject: ['eslint.config.mts', 'manifest.json'],
                },
                tsconfigRootDir: import.meta.dirname,
                extraFileExtensions: ['.json'],
            },
        },
    },
    ...tseslint.configs.recommendedTypeChecked,
    ...obsidianmd.configs.recommended,
    {
        // Tests run in Node (not inside Obsidian), so Node-only rules apply.
        files: ['test/**/*.ts'],
        languageOptions: {
            globals: {
                ...globals.node,
            },
        },
        rules: {
            'obsidianmd/no-nodejs-modules': 'off',
            'obsidianmd/hardcoded-config-path': 'off',
            'obsidianmd/prefer-window-timers': 'off',
            'obsidianmd/prefer-create-el': 'off',
            'obsidianmd/no-static-styles-assignment': 'off',
            '@typescript-eslint/no-floating-promises': 'off',
            '@typescript-eslint/no-restricted-imports': 'off',
            'import/no-extraneous-dependencies': 'off',
        },
    },
);