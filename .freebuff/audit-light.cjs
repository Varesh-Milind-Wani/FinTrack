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

const lightCss = fs.readFileSync(path.join(root, "theme-light.css"), "utf8");

const lum = (hex) => {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (h.length !== 6) return 255;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const isDarkColor = (value) => {
  const hexes = value.match(/#[0-9a-fA-F]{3,6}/g) || [];
  const darkHex = hexes.some((h) => lum(h) < 70);
  const rgbaDark = /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([\d.]+))?\)/g;
  let m;
  let darkRgb = false;
  while ((m = rgbaDark.exec(value))) {
    const [r, g, b] = [+m[1], +m[2], +m[3]];
    const a = m[4] === undefined ? 1 : +m[4];
    if (a > 0.55 && 0.2126 * r + 0.7152 * g + 0.0722 * b < 65) darkRgb = true;
  }
  return darkHex || darkRgb;
};

const results = [];
for (const file of files) {
  const css = fs.readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = ruleRe.exec(css))) {
    const selector = m[1].trim();
    const body = m[2];
    if (!/^(\.|#|@|\s|\[)/.test(selector) && !selector.startsWith("html")) continue;
    if (selector.includes("@")) continue;
    const decls = body.split(";");
    const darkBg = decls.find((d) => /^\s*background(-color|-image)?\s*:/.test(d) && isDarkColor(d));
    const lightText = decls.find((d) => /^\s*color\s*:/.test(d) && !isDarkColor(d) && /#(e|f|d)[0-9a-f]{5}/i.test(d));
    if (!darkBg && !lightText) continue;
    results.push({
      file: path.basename(file),
      selector,
      sample: (darkBg || lightText).trim().slice(0, 90),
      kind: darkBg ? "dark-bg" : "light-text",
    });
  }
}

const isCovered = (selector) =>
  selector
    .split(",")
    .some((part) => {
      const classes = [...part.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map((x) => x[1]);
      if (!classes.length) return false;
      return classes.every((c) => lightCss.includes("." + c));
    });

const uncovered = results.filter((r) => !isCovered(r.selector));
const seen = new Set();
const out = [];
for (const r of uncovered) {
  const key = r.selector;
  if (seen.has(key)) continue;
  seen.add(key);
  out.push(r);
}
console.log(JSON.stringify({ total: results.length, uncovered: out.length, items: out.slice(0, 220) }, null, 1));
