const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..", "src");
const files = [
  "index.css",
  "enhanced.css",
  "redesign.css",
  "mobile.css",
  "advanced-ui.css",
  "settings-page.css",
  "premium-ui.css",
  "enterprise.css",
  "sophisticated.css",
].map((f) => path.join(root, f));

const lum = (hex) => {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (h.length !== 6) return 255;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const rgbLum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

const parseColors = (value) => {
  const out = [];
  const hexes = value.match(/#[0-9a-fA-F]{3,6}/g) || [];
  hexes.forEach((h) => out.push({ type: "hex", value: h, lum: lum(h) }));
  const re = /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([\d.]+))?\)/g;
  let m;
  while ((m = re.exec(value))) {
    const [r, g, b] = [+m[1], +m[2], +m[3]];
    const a = m[4] === undefined ? 1 : +m[4];
    out.push({ type: "rgb", value: m[0], lum: rgbLum(r, g, b), alpha: a, r, g, b });
  }
  return out;
};

const SKIP_SELECTOR = /(backdrop|overlay|mask|chart|highcharts|scrollbar|::|toast|shadow|scroll|gradient-text)/i;

const rules = [];
for (const file of files) {
  const css = fs.readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = ruleRe.exec(css))) {
    let selector = m[1].trim().replace(/[\r\n]+/g, " ");
    if (selector.includes("@") || !/(^|,)\s*[.#]/.test(selector)) continue;
    if (SKIP_SELECTOR.test(selector)) continue;
    const body = m[2];
    for (const decl of body.split(";")) {
      const bgMatch = decl.match(/^\s*background(-color)?\s*:\s*([^;]+)$/);
      if (bgMatch) {
        const value = bgMatch[2].trim();
        const colors = parseColors(value);
        const darkest = colors.reduce((best, c) => (c.lum < (best ? best.lum : 999) ? c : best), null);
        if (darkest && darkest.lum < 45 && (darkest.alpha === undefined || darkest.alpha > 0.6)) {
          rules.push({ selector, prop: "background", value: "#ffffff", kind: "bg", src: path.basename(file) });
        }
        continue;
      }
      const colorMatch = decl.match(/^\s*color\s*:\s*([^;]+)$/);
      if (colorMatch) {
        const value = colorMatch[1].trim();
        const colors = parseColors(value);
        const lightest = colors.reduce((best, c) => (c.lum > (best ? best.lum : -1) ? c : best), null);
        if (!lightest || lightest.lum < 150) continue;
        const neutral = colors.every((c) => {
          if (c.type === "rgb") return Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) < 26;
          const h = c.value.replace("#", "");
          const full = h.length === 3 ? h.split("").map((x) => x + x).join("") : h;
          if (full.length !== 6) return true;
          const r = parseInt(full.slice(0, 2), 16);
          const g = parseInt(full.slice(2, 4), 16);
          const b = parseInt(full.slice(4, 6), 16);
          return Math.max(r, g, b) - Math.min(r, g, b) < 26;
        });
        if (!neutral) continue;
        rules.push({ selector, prop: "color", value: lightest.lum > 205 ? "#10151c" : "#48515f", kind: "text", src: path.basename(file) });
      }
    }
  }
}

const merged = new Map();
for (const r of rules) {
  const key = r.selector.replace(/\s+/g, " ") + "||" + r.prop;
  if (!merged.has(key)) merged.set(key, r);
}

const lines = [];
lines.push("/* Auto-generated white-mode fixes. Loaded after theme-light.css. */");
lines.push("");
for (const r of merged.values()) {
  const selector = "html[data-theme=\"light\"] " + r.selector
    .split(",")
    .map((part) => part.trim())
    .filter((part) => /[.#]/.test(part))
    .join(", html[data-theme=\"light\"] ");
  if (!selector.trim()) continue;
  lines.push(`${selector} { ${r.prop}: ${r.value} !important; }`);
}
fs.writeFileSync(path.join(root, "theme-light-extra.css"), lines.join("\n") + "\n");
const stats = {};
for (const r of merged.values()) stats[r.src + ":" + r.kind] = (stats[r.src + ":" + r.kind] || 0) + 1;
console.log(JSON.stringify({ rules: merged.size, stats }, null, 1));
