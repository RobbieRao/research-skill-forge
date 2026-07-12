import { runFile } from "./utils.js";

async function githubToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  try {
    return (await runFile("gh", ["auth", "token"], { timeout: 10_000 })).stdout;
  } catch {
    return "";
  }
}

export async function discoverGitHubSkills(query: string) {
  const term = query.trim();
  if (!term) return [];
  const token = await githubToken();
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "research-skill-forge",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (token) {
    const response = await fetch(
      `https://api.github.com/search/code?q=${encodeURIComponent(`${term} filename:SKILL.md`)}`,
      { headers },
    );
    if (response.ok) {
      const data = await response.json() as {
        items: Array<{ repository: { id: number; full_name: string; html_url: string; description: string; stargazers_count?: number; updated_at?: string } }>;
      };
      const seen = new Set<number>();
      return data.items.filter((item) => {
        if (seen.has(item.repository.id)) return false;
        seen.add(item.repository.id);
        return true;
      }).slice(0, 30).map((item) => ({
        name: item.repository.full_name,
        url: item.repository.html_url,
        description: item.repository.description || "",
        stars: item.repository.stargazers_count || 0,
        updatedAt: item.repository.updated_at || "",
        verifiedSkillMatch: true,
      }));
    }
  }
  const response = await fetch(
    `https://api.github.com/search/repositories?q=${encodeURIComponent(`${term} agent skills research`)}&sort=updated&per_page=30`,
    { headers },
  );
  if (!response.ok) throw new Error(`GitHub search failed (${response.status})`);
  const data = await response.json() as {
    items: Array<{ full_name: string; html_url: string; description: string; stargazers_count: number; updated_at: string }>;
  };
  return data.items.map((repo) => ({
    name: repo.full_name, url: repo.html_url, description: repo.description || "",
    stars: repo.stargazers_count, updatedAt: repo.updated_at, verifiedSkillMatch: false,
  }));
}
