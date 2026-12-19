import { dayMs, type Day } from "./activity.js";

export type Repository = {
  name: string;
  isFork: boolean;
  stars: number;
  forks: number;
  languages: { name: string; size: number }[];
  latest?: { date: string; message: string };
};
export type Portfolio = {
  originals: number;
  forks: number;
  stars: number;
  receivedForks: number;
  languages: { name: string; percent: number }[];
  recent: { name: string; date: string; message: string }[];
};
export type Streak = {
  total: number;
  since: string;
  current: number;
  longest: number;
  start?: string;
  end?: string;
};
export type Details = { streak: Streak; portfolio: Portfolio };

export function streaks(days: Day[], since: string): Streak {
  const result: Streak = { total: 0, current: 0, longest: 0, since };
  let previous = 0;
  for (const day of days) {
    const time = Date.parse(day.date);
    if (time - previous !== dayMs || !day.contributionCount) result.current = 0;
    previous = time;
    result.total += day.contributionCount;
    if (day.contributionCount > 0) result.current++;
    if (result.current > result.longest) {
      result.longest = result.current;
      result.start = new Date(time - (result.current - 1) * dayMs)
        .toISOString()
        .slice(0, 10);
      result.end = day.date;
    }
  }
  return result;
}

export function portfolio(repos: Repository[]): Portfolio {
  const originals = repos.filter((repo) => !repo.isFork);
  const sizes = new Map<string, number>();
  let total = 0;
  for (const repo of originals) {
    for (const { name, size } of repo.languages) {
      if (size === 0) continue;
      sizes.set(name, (sizes.get(name) ?? 0) + size);
      total += size;
    }
  }
  const ranked = Array.from(sizes, ([name, size]) => ({
    name,
    percent: (100 * size) / total,
  })).sort((a, b) => b.percent - a.percent || a.name.localeCompare(b.name));
  if (ranked.length > 6) {
    const rest = ranked.splice(5);
    ranked.push({
      name: "Other",
      percent: rest.reduce((sum, row) => sum + row.percent, 0),
    });
  }
  return {
    originals: originals.length,
    forks: repos.length - originals.length,
    stars: originals.reduce((sum, repo) => sum + repo.stars, 0),
    receivedForks: originals.reduce((sum, repo) => sum + repo.forks, 0),
    languages: ranked,
    recent: repos
      .flatMap((repo) =>
        repo.latest ? [{ name: repo.name, ...repo.latest }] : [],
      )
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
      .slice(0, 4),
  };
}
