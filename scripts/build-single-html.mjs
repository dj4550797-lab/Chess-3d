import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const distHtmlPath = path.join(ROOT, 'dist', 'index.html');
const outHtmlPath = path.join(ROOT, 'dist', 'wizard-chess-single.html');
const glbDir = path.join(ROOT, 'public', 'assets', 'glb');

const modelNames = [
  'option8_cathedral',
  'pawn_white',
  'rook_white',
  'knight_white',
  'bishop_white',
  'queen_white',
  'king_white',
];

if (!fs.existsSync(distHtmlPath)) {
  console.error('dist/index.html not found. Run "npm run build" first.');
  process.exit(1);
}

const embeddedAssets = {};
for (const name of modelNames) {
  const filePath = path.join(glbDir, `${name}.glb.gz.b64`);
  if (!fs.existsSync(filePath)) {
    console.error(`Missing asset: ${filePath}`);
    process.exit(1);
  }
  embeddedAssets[name] = fs.readFileSync(filePath, 'utf-8').trim();
}

const html = fs.readFileSync(distHtmlPath, 'utf-8');
const injectTag = `<script>window.__EMBEDDED_GLB_B64__=${JSON.stringify(embeddedAssets)};</script>`;

let finalHtml;
if (html.includes('</head>')) {
  finalHtml = html.replace('</head>', `${injectTag}\n</head>`);
} else {
  finalHtml = `${injectTag}\n${html}`;
}

fs.writeFileSync(outHtmlPath, finalHtml, 'utf-8');
const mb = (Buffer.byteLength(finalHtml, 'utf-8') / (1024 * 1024)).toFixed(2);
console.log(`Generated standalone single HTML: ${outHtmlPath} (${mb} MB)`);
