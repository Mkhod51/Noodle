// Where the scripts look for the student's modules. Same order as the app (app/main/assets.cjs).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const places = [process.env.NOODLE_ASSETS, path.join(os.homedir(), 'Library/Application Support/Noodle/assets'), path.join(root, 'assets')].filter(Boolean);
export const assets = places.find((dir) => fs.existsSync(dir)) || null;

// Each module is a folder with a module.json in it.
export const moduleFiles = (dir = assets) => fs.readdirSync(dir).sort().map((name) => path.join(dir, name, 'module.json')).filter((file) => fs.existsSync(file));

export async function openPdf(file) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const lib = path.join(root, 'node_modules/pdfjs-dist/');
  return getDocument({
    data: new Uint8Array(fs.readFileSync(path.join(assets, file))), verbosity: 0, standardFontDataUrl: `${lib}standard_fonts/`, cMapUrl: `${lib}cmaps/`, wasmUrl: `${lib}wasm/`,
  });
}
