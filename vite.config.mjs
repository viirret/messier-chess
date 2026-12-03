import { fileURLToPath } from 'node:url';

// Package the production game into one file so it can also run without a local server.
const standalone = {
  name: 'standalone-game',
  apply: 'build',
  generateBundle: {
    order: 'post',
    handler(_output, bundle) {
      const html = bundle['index.html'];
      if (html?.type !== 'asset' || typeof html.source !== 'string') {
        this.error('The game build did not produce an HTML entry.');
      }
      const script = Object.values(bundle).find(item => item.type === 'chunk' && item.isEntry);
      const style = Object.values(bundle).find(item => item.type === 'asset' && item.fileName.endsWith('.css'));
      if (!script || !style || typeof style.source !== 'string') {
        this.error('The game build did not produce its script and stylesheet.');
      }
      const scriptTag = `<script type="module" crossorigin src="./${script.fileName}"></script>`;
      const styleTag = `<link rel="stylesheet" crossorigin href="./${style.fileName}">`;
      if (!html.source.includes(scriptTag) || !html.source.includes(styleTag)) {
        this.error('The game script and stylesheet could not be inlined.');
      }
      html.source = html.source
        .replace(scriptTag, () => '<script type="module">' + script.code.replaceAll(/<\/script/gi, '<\\/script') + '</script>')
        .replace(styleTag, () => '<style>' + style.source + '</style>');
      delete bundle[script.fileName];
      delete bundle[style.fileName];
    },
  },
};

export default {
  base: './',
  plugins: [standalone],
  build: {
    modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
  server: {
    fs: {
      allow: [
        fileURLToPath(new URL('.', import.meta.url)),
        fileURLToPath(new URL('../messier-engine/', import.meta.url)),
      ],
    },
  },
};
