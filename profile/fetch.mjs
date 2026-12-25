import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.join(__dirname, 'config.json');
const outDir = path.join(__dirname, 'data');
const outPath = path.join(outDir, 'github.json');

async function main() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    console.log('No GITHUB_TOKEN found. Skipping GitHub API fetch (cards will use sample data).');
    return;
  }

  const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
  const username = config.username;

  if (!username || username === 'your-username') {
    console.log('profile/config.json still uses placeholder username "your-username". Skipping fetch.');
    return;
  }

  const query = `
    query ($login: String!) {
      user(login: $login) {
        login
        followers {
          totalCount
        }
        contributionsCollection {
          totalCommitContributions
          totalPullRequestContributions
          totalIssueContributions
          restrictedContributionsCount
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                date
                contributionCount
                contributionLevel
              }
            }
          }
        }
        repositories(first: 100, ownerAffiliations: OWNER, isFork: false, orderBy: { field: STARGAZERS, direction: DESC }) {
          totalCount
          nodes {
            stargazerCount
            languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
              edges {
                size
                node {
                  name
                  color
                }
              }
            }
          }
        }
        pullRequests(first: 1) {
          totalCount
        }
        issues(first: 1) {
          totalCount
        }
      }
    }
  `;

  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'pixel-profile-cards',
    },
    body: JSON.stringify({ query, variables: { login: username } }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub GraphQL API returned ${res.status}: ${body}`);
  }

  const json = await res.json();
  if (json.errors) {
    throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
  }

  const user = json.data?.user;
  if (!user) {
    throw new Error(`GitHub user "${username}" not found.`);
  }

  const contrib = user.contributionsCollection;
  const repoNodes = user.repositories?.nodes ?? [];
  const totalStars = repoNodes.reduce((sum, r) => sum + (r.stargazerCount ?? 0), 0);

  // Aggregate language sizes across non-fork owned repositories
  const langTotals = new Map();
  for (const repo of repoNodes) {
    for (const edge of repo.languages?.edges ?? []) {
      const name = edge.node?.name;
      if (!name) continue;
      const prev = langTotals.get(name) ?? { name, color: edge.node.color || '#E1141A', size: 0 };
      prev.size += edge.size ?? 0;
      langTotals.set(name, prev);
    }
  }

  const languages = [...langTotals.values()]
    .sort((a, b) => b.size - a.size);

  const output = {
    fetchedAt: new Date().toISOString(),
    username: user.login,
    followers: user.followers?.totalCount ?? 0,
    stats: {
      commits: (contrib.totalCommitContributions ?? 0) + (contrib.restrictedContributionsCount ?? 0),
      prs: contrib.totalPullRequestContributions ?? user.pullRequests?.totalCount ?? 0,
      issues: contrib.totalIssueContributions ?? user.issues?.totalCount ?? 0,
      stars: totalStars,
      repos: user.repositories?.totalCount ?? repoNodes.length,
    },
    calendar: contrib.contributionCalendar,
    languages,
  };

  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(outPath, JSON.stringify(output, null, 2) + '\n', 'utf8');
  console.log(`Saved GitHub data for @${user.login} to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
