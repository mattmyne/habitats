import { defineConfig } from 'vite';

export default defineConfig({
  // Relative addresses, so that the built page works in any folder of a web server.
  base: './',
  // three.js may be copied only together with its licence, which the minified code leaves out.
  build: { license: { fileName: 'licences.txt' } },
});
