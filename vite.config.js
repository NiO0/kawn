import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

// Dev-only endpoint used by the light-bake pipeline: the browser posts the exported ship (.glb)
// to /__bake/save and it lands in bake/in/ for Blender to pick up.
function bakeSave() {
  return {
    name: 'kawn-bake-save',
    configureServer(server) {
      server.middlewares.use('/__bake/save', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          return res.end();
        }
        const file = new URL(req.url, 'http://local').searchParams.get('file') || 'ship-export.glb';
        if (!/^[\w.-]+$/.test(file)) {
          res.statusCode = 400;
          return res.end('bad file name');
        }
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          const dir = path.resolve('bake', 'in');
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(path.join(dir, file), Buffer.concat(chunks));
          res.end('ok');
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [bakeSave()],
  build: {
    // three.js is ~170 KB gzipped on its own; that's expected for a 3D site
    chunkSizeWarningLimit: 900,
  },
});
