const fs = require('fs');

const event = process.env.GITHUB_EVENT_NAME || 'schedule';
const repo = process.env.GITHUB_REPOSITORY || 'nijjukrr/nijjukrr';
const login = repo.split('/')[0];
const token = process.env.GITHUB_TOKEN;

async function api(path) {
  const res = await fetch('https://api.github.com' + path, {
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` }
  });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

const user = await api(`/users/${login}`);
const repos = await api(`/users/${login}/repos?per_page=100&sort=updated`);
const recent = repos.slice(0, 8);
const stars = repos.reduce((n, r) => n + r.stargazers_count, 0);
const updated = new Date().toISOString().slice(0, 10);

const cards = recent.map((r, i) => `<g transform="translate(${i % 4 * 285} ${Math.floor(i / 4) * 105})"><rect width="255" height="78" rx="8" fill="#161b22" stroke="#30363d"/><circle cx="22" cy="24" r="5" fill="#3fb950"/><text x="38" y="29" fill="#79c0ff" font-family="monospace" font-size="15">${r.name.slice(0, 23)}</text><text x="18" y="54" fill="#8b949e" font-family="monospace" font-size="12">${(r.language || 'GitHub')} · ★ ${r.stargazers_count}</text></g>`).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 330"><rect width="1200" height="330" fill="#0d1117"/><path d="M24 24h30M24 24v30M1176 24h-30M1176 24v30M24 306h30M24 306v-30M1176 306h-30M1176 306v-30" stroke="#58a6ff" stroke-width="2"/><text x="55" y="92" fill="#f0f6fc" font-family="Georgia,serif" font-size="52" font-weight="bold">NISHANTH KR</text><line x1="55" y1="112" x2="390" y2="112" stroke="#58a6ff" stroke-width="3"/><text x="58" y="148" fill="#3fb950" font-family="monospace" font-size="14">● AI &amp; DATA SCIENCE · FULL STACK · INDIA</text><text x="58" y="190" fill="#79c0ff" font-family="monospace" font-size="18">$ building software that people actually use</text><text x="58" y="222" fill="#8b949e" font-family="monospace" font-size="13">${repos.length} public repos · ${user.followers} followers · ${stars} stars · updated ${updated}</text><g transform="translate(730 40)">${cards}</g></svg>`;
fs.mkdirSync('profile/generated', { recursive: true });
fs.writeFileSync('profile/generated/hero.svg', svg);
console.log(`Generated profile card from ${event}`);
