import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` -> dist/ (home, tournament and Command Center pages, for Vercel)
// `npm run build:single` -> dist-single/index.html (home page as one file, for review links)
// `npm run build:tournament` -> dist-tournament/tournament.html (tournament page as one file)
// the home page's small opening script asks for the rest itself; name those files in the page so they are fetched
// alongside it instead of after it
const fetchAhead = {
  name: 'fetch-ahead',
  transformIndexHtml: { order: 'post', handler(html, { bundle, filename }) {
    if (!bundle || !filename.endsWith('/index.html')) return undefined;
    const main = Object.values(bundle).find((c) => c.type === 'chunk' && c.facadeModuleId?.endsWith('/src/main.js'));
    if (!main) return undefined;
    return [main.fileName, ...main.imports].filter((f) => !html.includes(f)).map((f) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `./${f}` }, injectTo: 'head' }));
  } },
};
export default defineConfig(({ mode }) => {
  const single = mode === 'single' || mode === 'tournament';
  const input = mode === 'single' ? 'index.html'
    : mode === 'tournament' ? 'tournament.html'
      : { index: 'index.html', tournament: 'tournament.html', command: 'command.html' };
  return {
    base: './',
    plugins: single ? [viteSingleFile()] : [fetchAhead],
    define: {
      __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')),
      // the one-file tournament copy has no home page beside it to link to
      __STANDALONE__: JSON.stringify(mode === 'tournament'),
    },
    build: {
      outDir: mode === 'single' ? 'dist-single' : mode === 'tournament' ? 'dist-tournament' : 'dist',
      rollupOptions: { input },
      assetsInlineLimit: single ? 100_000_000 : 4096,
      target: 'es2020',
      chunkSizeWarningLimit: 2500,
    },
  };
});
