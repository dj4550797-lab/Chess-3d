import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

function singleHtmlExportMiddleware(): Plugin {
  const modelNames = [
    'option8_cathedral',
    'pawn_white',
    'rook_white',
    'knight_white',
    'bishop_white',
    'queen_white',
    'king_white',
  ];

  return {
    name: 'wizard-chess-single-html-export',
    closeBundle() {
      const distHtmlPath = path.resolve('./dist/index.html');
      const outHtmlPath = path.resolve('./dist/wizard-chess-single.html');
      const glbDir = path.resolve('./public/assets/glb');
      if (!fs.existsSync(distHtmlPath)) return;

      const embeddedAssets: Record<string, string> = {};
      for (const name of modelNames) {
        const filePath = path.join(glbDir, `${name}.glb.gz.b64`);
        if (fs.existsSync(filePath)) {
          embeddedAssets[name] = fs.readFileSync(filePath, 'utf-8').trim();
        }
      }
      if (Object.keys(embeddedAssets).length === 0) return;

      const html = fs.readFileSync(distHtmlPath, 'utf-8');
      const injectTag = `<script>window.__EMBEDDED_GLB_B64__=${JSON.stringify(embeddedAssets)};</script>`;
      const finalHtml = html.includes('</head>')
        ? html.replace('</head>', `${injectTag}\n</head>`)
        : `${injectTag}\n${html}`;
      fs.writeFileSync(outHtmlPath, finalHtml, 'utf-8');
    },
    configureServer(server) {
      server.middlewares.use('/api/export-single-html', (_req, res) => {
        const singlePath = path.resolve('./dist/wizard-chess-single.html');
        if (fs.existsSync(singlePath)) {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader(
            'Content-Disposition',
            'attachment; filename="wizard-chess-online-single.html"'
          );
          fs.createReadStream(singlePath).pipe(res);
          return;
        }
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            error: 'Run npm run build to generate the standalone single HTML bundle.',
          })
        );
      });
    },
  };
}

export default defineConfig(() => {
  return {
    server: {
      port: 3000,
      host: '0.0.0.0',
    },
    plugins: [react(), viteSingleFile(), singleHtmlExportMiddleware()],
    resolve: {
      alias: {
        '@': path.resolve('./src'),
      },
    },
  };
});
