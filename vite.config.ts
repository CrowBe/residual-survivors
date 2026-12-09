import { defineConfig, type Plugin } from 'vitest/config';

function buildSha(): string {
  return process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || 'dev';
}

function buildShaMeta(): Plugin {
  const sha = buildSha();
  return {
    name: 'build-sha-meta',
    transformIndexHtml(html) {
      const tag = `<meta name="build-sha" content="${sha}" />`;
      if (html.includes('name="build-sha"')) {
        return html.replace(/<meta name="build-sha" content="[^"]*"\s*\/?>/, tag);
      }
      return html.replace('</head>', `${tag}\n</head>`);
    },
  };
}

export default defineConfig({
  define: {
    __BUILD_SHA__: JSON.stringify(buildSha()),
  },
  plugins: [buildShaMeta()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/acceptance/**/*.test.ts'],
    testTimeout: 30_000,
  },
});
