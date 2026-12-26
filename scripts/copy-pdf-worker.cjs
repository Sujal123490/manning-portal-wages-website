const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const webRoot = path.join(root, 'apps', 'web');
const publicDirectory = path.join(webRoot, 'public');

function readJson(filePath, label) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`${label} was not found at ${filePath}. Run npm ci before starting/building the web app.`);
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function findPackageRoot(name) {
  const candidates = [
    path.join(root, 'node_modules', name),
    path.join(webRoot, 'node_modules', name),
    path.join(webRoot, 'node_modules', 'react-pdf', 'node_modules', name),
  ];
  return candidates.find((candidate) => fs.existsSync(path.join(candidate, 'package.json')));
}

const webPackage = readJson(path.join(webRoot, 'package.json'), 'apps/web/package.json');
const reactPdfRoot = findPackageRoot('react-pdf');
const pdfjsRoot = findPackageRoot('pdfjs-dist');
if (!reactPdfRoot || !pdfjsRoot) {
  throw new Error('react-pdf and pdfjs-dist must both be installed in the web workspace before copying PDF assets.');
}

const reactPdfPackage = readJson(path.join(reactPdfRoot, 'package.json'), 'react-pdf package metadata');
const pdfjsPackage = readJson(path.join(pdfjsRoot, 'package.json'), 'pdfjs-dist package metadata');
const reactPdfPdfJsVersion = reactPdfPackage.dependencies?.['pdfjs-dist'];
const directPdfJsVersion = webPackage.dependencies?.['pdfjs-dist'];

if (!reactPdfPdfJsVersion || reactPdfPdfJsVersion !== directPdfJsVersion) {
  throw new Error(
    `PDF.js version mismatch: react-pdf ${reactPdfPackage.version} requires pdfjs-dist ${reactPdfPdfJsVersion || '(unknown)'}, ` +
    `but apps/web declares ${directPdfJsVersion || '(missing)'}. Keep these exact versions identical.`,
  );
}
if (pdfjsPackage.version !== reactPdfPdfJsVersion) {
  throw new Error(
    `Installed pdfjs-dist ${pdfjsPackage.version} does not match react-pdf's exact dependency ${reactPdfPdfJsVersion}. ` +
    'Run npm install with the matching exact version and regenerate package-lock.json.',
  );
}

const workerSource = path.join(pdfjsRoot, 'build', 'pdf.worker.min.mjs');
if (!fs.existsSync(workerSource)) {
  throw new Error(`The matching PDF.js worker is missing: ${workerSource}`);
}

fs.mkdirSync(publicDirectory, { recursive: true });
fs.copyFileSync(workerSource, path.join(publicDirectory, 'pdf.worker.min.mjs'));

const assetDirectories = ['cmaps', 'standard_fonts', 'wasm', 'iccs'];
for (const directory of assetDirectories) {
  const source = path.join(pdfjsRoot, directory);
  if (!fs.existsSync(source) || !fs.statSync(source).isDirectory()) {
    throw new Error(`The matching pdfjs-dist ${pdfjsPackage.version} package is missing required asset directory: ${directory}`);
  }
  const destination = path.join(publicDirectory, directory);
  fs.rmSync(destination, { recursive: true, force: true });
  fs.cpSync(source, destination, { recursive: true });
}

console.log(`Copied react-pdf ${reactPdfPackage.version} worker/assets from pdfjs-dist ${pdfjsPackage.version} to apps/web/public.`);
