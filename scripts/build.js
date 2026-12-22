/* Compila el sitio estático a dist/ para Vercel.
   Copia HTML, CSS, media y el resto de assets; ofusca solo los .js de assets.
   Las fuentes del repositorio no se modifican: /api sigue leyendo assets/fa-config.js y assets/fa-slots.js. */
const fs = require("fs");
const path = require("path");
const JavaScriptObfuscator = require("javascript-obfuscator");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "dist");

const OBFUSCATE = {
  compact: true,
  controlFlowFlattening: false,
  deadCodeInjection: false,
  debugProtection: false,
  disableConsoleOutput: false,
  identifierNamesGenerator: "hexadecimal",
  renameGlobals: false,
  renameProperties: false,
  reservedNames: [
    "^FA_CONFIG$",
    "^FA_SLOTS$",
    "^FA_PANEL_MAPA$",
    "^FACuentaUtil$",
    "^FAAuth$",
    "^FAP$",
    "^FA$",
    "^AcademiaData$",
    "^FA_MEDIA_BASE$",
    "^FA_MEDIA_OVERRIDE$",
    "^FA_MEDIA_READY$",
    "^FA_HORARIO$",
    "^FA_TEXTOS$",
    "^FA_TEXTOS_APLICAR$",
    "^FA_TEXTOS_READY$",
    "^FA_EDITAR$",
    "^module$",
    "^exports$",
  ],
  reservedStrings: [
    "^/api/",
  ],
  selfDefending: false,
  simplify: true,
  sourceMap: false,
  splitStrings: false,
  stringArray: true,
  stringArrayEncoding: [],
  stringArrayThreshold: 0.75,
  target: "browser-no-eval",
  transformObjectKeys: false,
  unicodeEscapeSequence: false,
  seed: 20261222,
};

function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

function obfuscateJs(from, to) {
  const src = fs.readFileSync(from, "utf8");
  const result = JavaScriptObfuscator.obfuscate(src, {
    ...OBFUSCATE,
    inputFileName: path.relative(ROOT, from),
  });
  const code = result.getObfuscatedCode();
  if (/\beval\s*\(|\bnew Function\b/.test(code)) {
    throw new Error(`La ofuscación de ${path.relative(ROOT, from)} introdujo eval o new Function`);
  }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, code);
}

function walk(srcDir, destDir, onFile) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const from = path.join(srcDir, ent.name);
    const to = path.join(destDir, ent.name);
    if (ent.isDirectory()) walk(from, to, onFile);
    else if (ent.isFile()) onFile(from, to);
  }
}

function main() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  for (const name of fs.readdirSync(ROOT)) {
    if (name.endsWith(".html") || name === "robots.txt" || name === "sitemap.xml") {
      copyFile(path.join(ROOT, name), path.join(OUT, name));
    }
  }

  walk(path.join(ROOT, "assets"), path.join(OUT, "assets"), (from, to) => {
    if (from.endsWith(".js")) obfuscateJs(from, to);
    else copyFile(from, to);
  });

  if (fs.existsSync(path.join(ROOT, "media"))) {
    walk(path.join(ROOT, "media"), path.join(OUT, "media"), copyFile);
  }

  const maps = [];
  walk(OUT, OUT, (from) => { if (from.endsWith(".map")) maps.push(from); });
  if (maps.length) throw new Error("El build no debe generar source maps: " + maps.join(", "));
}

main();
