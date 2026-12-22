// Renders dist/languages-light.svg and dist/languages-dark.svg: one horizontal bar of language usage across the
// user's own (non-fork) repos, each language labelled at its segment.
// Usage: GITHUB_TOKEN=... GITHUB_USER=shricastic node scripts/languages.mjs
import { mkdirSync, writeFileSync } from "node:fs";

const USER = process.env.GITHUB_USER;
const TOKEN = process.env.GITHUB_TOKEN;
const EXCLUDE_LANGS = new Set(["HTML"]);
const EXCLUDE_REPOS = new Set(["github-readme-stats"]);
const MAX_LANGS = 7;

const COLORS = {
  TypeScript: "#3178c6", JavaScript: "#f1e05a", Python: "#3572A5", Java: "#b07219",
  "C++": "#f34b7d", C: "#555555", Go: "#00ADD8", Rust: "#dea584", Solidity: "#AA6746",
  CSS: "#563d7c", SCSS: "#c6538c", Shell: "#89e051", Dockerfile: "#384d54",
  "Jupyter Notebook": "#DA5B0B", R: "#198CE7", Kotlin: "#A97BFF", Dart: "#00B4AB",
  Vue: "#41b883", Svelte: "#ff3e00", PHP: "#4F5D95", Ruby: "#701516", Swift: "#F05138",
  HCL: "#844FBA", Astro: "#ff5a03", MDX: "#fcb32c", Lua: "#000080",
};
const OTHER_COLOR = "#8b949e";

async function gh(path) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: { Accept: "application/vnd.github+json", ...(TOKEN && { Authorization: `Bearer ${TOKEN}` }) },
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

async function collect() {
  const repos = [];
  for (let page = 1; ; page++) {
    const batch = await gh(`/users/${USER}/repos?per_page=100&type=owner&page=${page}`);
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  // Same weighting as github-readme-stats with size_weight=0.5&count_weight=0.5:
  // score = sqrt(bytes) * sqrt(repos using it), so notebook outputs don't swamp the bar.
  const totals = {}, counts = {};
  for (const repo of repos) {
    if (repo.fork || repo.archived || EXCLUDE_REPOS.has(repo.name)) continue;
    const langs = await gh(`/repos/${repo.full_name}/languages`);
    for (const [lang, bytes] of Object.entries(langs)) {
      if (EXCLUDE_LANGS.has(lang)) continue;
      totals[lang] = (totals[lang] || 0) + bytes;
      counts[lang] = (counts[lang] || 0) + 1;
    }
  }
  for (const lang in totals) totals[lang] = Math.sqrt(totals[lang]) * Math.sqrt(counts[lang]);
  const sum = Object.values(totals).reduce((a, b) => a + b, 0);
  const sorted = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, MAX_LANGS).map(([name, b]) => ({ name, share: b / sum, color: COLORS[name] || OTHER_COLOR }));
  const rest = sorted.slice(MAX_LANGS).reduce((a, [, b]) => a + b, 0);
  if (rest > 0) top.push({ name: "Other", share: rest / sum, color: OTHER_COLOR });
  return top;
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

const THEMES = {
  light: { name: "#1f2328", pct: "#59636e", lead: "#d1d9e0" },
  dark: { name: "#f0f6fc", pct: "#9198a1", lead: "#3d444d" },
};

function render(langs, theme) {
  const W = 840, PAD = 4, BAR_Y = 34, BAR_H = 12, GAP = 2;
  const barW = W - PAD * 2;
  const CHAR = 6.6; // approx width per char at 12px
  let x = PAD;
  const segs = langs.map((l) => {
    const w = l.share * barW;
    const s = { ...l, x, w, cx: x + w / 2 };
    x += w;
    return s;
  });

  // Alternate labels above/below; then push apart labels that collide on the same side.
  const label = (s) => `${s.name} ${(s.share * 100).toFixed(1)}%`;
  segs.forEach((s, i) => {
    s.side = i % 2 === 0 ? "top" : "bottom";
    s.text = label(s);
    s.tw = s.text.length * CHAR;
    s.lx = s.cx;
  });
  for (const side of ["top", "bottom"]) {
    const row = segs.filter((s) => s.side === side);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < row.length; i++) {
        const a = row[i - 1], b = row[i];
        const minDist = a.tw / 2 + b.tw / 2 + 14;
        if (b.lx - a.lx < minDist) b.lx = a.lx + minDist;
      }
      for (const s of row) s.lx = Math.min(Math.max(s.lx, PAD + s.tw / 2), W - PAD - s.tw / 2);
      for (let i = row.length - 2; i >= 0; i--) {
        const a = row[i], b = row[i + 1];
        const minDist = a.tw / 2 + b.tw / 2 + 14;
        if (b.lx - a.lx < minDist) a.lx = b.lx - minDist;
      }
    }
  }

  const rects = segs
    .map((s) => `<rect x="${s.x.toFixed(2)}" y="${BAR_Y}" width="${Math.max(s.w - GAP, 1).toFixed(2)}" height="${BAR_H}" fill="${s.color}"/>`)
    .join("\n    ");

  const labels = segs
    .map((s) => {
      const top = s.side === "top";
      const y0 = top ? BAR_Y - 3 : BAR_Y + BAR_H + 3;
      const y1 = top ? BAR_Y - 16 : BAR_Y + BAR_H + 16;
      const ty = top ? BAR_Y - 22 : BAR_Y + BAR_H + 32;
      const cx = (s.x + Math.max(s.w - GAP, 1) / 2).toFixed(2);
      const lx = s.lx.toFixed(2);
      return `<path class="lead" d="M${cx} ${y0} L${cx} ${(y0 + y1) / 2} L${lx} ${y1}"/>
    <text x="${lx}" y="${ty}" text-anchor="middle"><tspan class="name">${esc(s.name)}</tspan> <tspan class="pct">${(s.share * 100).toFixed(1)}%</tspan></text>`;
    })
    .join("\n    ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${BAR_Y + 64}" viewBox="0 0 ${W} ${BAR_Y + 64}" role="img" aria-label="Language usage: ${esc(segs.map(label).join(", "))}">
  <style>
    text { font: 12px -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; }
    .name { fill: ${theme.name}; font-weight: 600; }
    .pct { fill: ${theme.pct}; font-variant-numeric: tabular-nums; }
    .lead { fill: none; stroke: ${theme.lead}; stroke-width: 1; }
  </style>
  <defs><clipPath id="bar"><rect x="${PAD}" y="${BAR_Y}" width="${barW}" height="${BAR_H}" rx="${BAR_H / 2}"/></clipPath></defs>
  <g clip-path="url(#bar)">
    ${rects}
  </g>
    ${labels}
</svg>
`;
}

const langs = await collect();
mkdirSync("dist", { recursive: true });
for (const [name, theme] of Object.entries(THEMES)) writeFileSync(`dist/languages-${name}.svg`, render(langs, theme));
console.log(langs.map((l) => `${l.name} ${(l.share * 100).toFixed(1)}%`).join("\n"));
