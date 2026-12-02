// Packs the pitch into one self-contained HTML file: styles, scripts, map data and images
// (as data URIs) all go inside it. The live demo still opens the online generator.
//   node docs/final-submission/pitch/pack.mjs
// Output: docs/final-submission/pitch/export.local/2D-Dungeon-Generator-Pitch.html
// (the folder is gitignored because the file carries the reference screenshots).
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { dirname, extname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(ROOT, "export.local");
const OUT = join(OUT_DIR, "2D-Dungeon-Generator-Pitch.html");
const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".gif": "image/gif" };

const read = (p) => readFileSync(join(ROOT, p), "utf8");
const dataUri = (p) => `data:${MIME[extname(p).toLowerCase()]};base64,${readFileSync(join(ROOT, p)).toString("base64")}`;
const inlinable = (p) => MIME[extname(p).toLowerCase()] && existsSync(join(ROOT, p));
const used = new Set();

// url(...) in a stylesheet, resolved against the stylesheet's folder.
function packCss(file) {
  return read(file).replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (all, q, ref) => {
    if (/^(data:|https?:|#)/.test(ref)) return all;
    const p = posix.normalize(posix.join(posix.dirname(file), ref));
    if (!inlinable(p)) return all;
    used.add(p);
    return `url("${dataUri(p)}")`;
  });
}

// Image paths built at run time (`assets/.../card_${k}.jpg`) look up a shared table.
const table = {};
function packJs(file) {
  return read(file)
    .replace(/assets\/[\w./-]*\$\{[^}]+\}[\w./-]*/g, (tpl) => {
      const re = new RegExp("^" + tpl.replace(/[.*+?^()|[\]\\]/g, "\\$&").replace(/\$\{[^}]+\}/g, ".+") + "$");
      const dir = tpl.slice(0, tpl.lastIndexOf("/", tpl.indexOf("${")));
      for (const name of readdirSync(join(ROOT, dir))) {
        const p = `${dir}/${name}`;
        if (re.test(p) && inlinable(p)) { table[p] = dataUri(p); used.add(p); }
      }
      return "${PITCH_ASSET(`" + tpl + "`)}";
    })
    .replace(/<\/script/gi, "<\\/script");
}

let html = read("index.html");
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, href) => `<style>\n${packCss(href)}\n</style>`);
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, src) => `<script>\n${packJs(src)}\n</script>`);
html = html.replace(/(<img\b[^>]*\bsrc=")([^"]+)(")/g, (all, a, src, b) => {
  if (!inlinable(src)) return all;
  used.add(src);
  return a + dataUri(src) + b;
});
const lookup = `<script>\nwindow.PITCH_ASSETS = ${JSON.stringify(table)};\nwindow.PITCH_ASSET = (p) => window.PITCH_ASSETS[p] || p;\n</script>\n`;
html = html.replace(/(<script>\n)/, lookup + "$1");

// Nothing left pointing at a local file (the backup video is optional and may not exist).
const left = [...html.matchAll(/(?:src|href)="(?!data:|https?:|#|\?|\$\{)([^"]+)"/g)].map((m) => m[1]);
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT, html);
console.log(`Packed ${relative(process.cwd(), resolve(OUT))} (${(html.length / 1048576).toFixed(1)} MB, ${used.size} images)`);
if (left.length) console.log("Still points at local files:", [...new Set(left)].join(", "));
