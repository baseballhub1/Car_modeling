import { readFile, writeFile } from 'node:fs/promises';

const [html, css, bundle, model] = await Promise.all([
  readFile('dist/index.html', 'utf8'),
  readFile('dist/showroom.css', 'utf8'),
  readFile('dist/showroom.js', 'utf8'),
  readFile('dist/models/g80_base.glb'),
]);

const stylesheet = '<link rel="stylesheet" href="./showroom.css">';
const script = '<script src="./showroom.js" defer></script>';
if (!html.includes(stylesheet) || !html.includes(script)) {
  throw new Error('The showroom template is missing its expected stylesheet or script.');
}
const embedded = '<script id="embedded-model" type="application/octet-stream">' + model.toString('base64') + '</script>';
const inlineBundle = '<script>' + bundle.replace(/<\/script/gi, '<\\/script') + '</script>';
await writeFile('index.html', html
  .replace(stylesheet, () => '<style>' + css + '</style>')
  .replace(script, () => embedded + '\n' + inlineBundle));
