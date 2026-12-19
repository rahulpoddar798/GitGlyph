import { z } from "zod";
import { count, ProviderError } from "../activity.js";
import type { Repository } from "../dashboard.js";

export function inventoryQuery(periods = "") {
  return `query Inventory($login:String!, $author:ID!, $until:GitTimestamp!) {
    user(login:$login) {
      ${periods}
      repositories(privacy:PUBLIC,ownerAffiliations:[OWNER],first:100){
        totalCount
        nodes {
          name isFork stargazerCount forkCount
          languages(first:100) { totalSize edges { size node { name } } }
          defaultBranchRef { target { ... on Commit {
            history(first:1,author:{id:$author},until:$until){ nodes { committedDate messageHeadline } }
          } } }
        }
      }
    }
  }`;
}

const label = z.string().min(1);
const commit = z.object({
  committedDate: z.iso.datetime({ offset: true }),
  messageHeadline: z.string(),
});
const inventory = z.object({
  totalCount: count,
  nodes: z
    .array(
      z.object({
        name: label,
        isFork: z.boolean(),
        stargazerCount: count,
        forkCount: count,
        languages: z.object({
          totalSize: count,
          edges: z.array(
            z.object({ size: count, node: z.object({ name: label }) }),
          ),
        }),
        defaultBranchRef: z
          .object({
            target: z.object({
              history: z.object({ nodes: z.array(commit).max(1) }),
            }),
          })
          .nullable(),
      }),
    )
    .max(100),
});

export function parseInventory(data: unknown, expected: number): Repository[] {
  const result = inventory.safeParse(data);
  if (
    !result.success ||
    result.data.totalCount !== expected ||
    result.data.nodes.length !== expected ||
    new Set(result.data.nodes.map((r) => r.name)).size !== expected
  )
    throw new ProviderError(true);
  return result.data.nodes.map((r) => {
    const latest = r.defaultBranchRef?.target.history.nodes[0];
    const languages = r.languages.edges.map(({ node, size }) => ({
      name: node.name,
      size,
    }));
    if (languages.reduce((sum, l) => sum + l.size, 0) !== r.languages.totalSize)
      throw new ProviderError(true);
    return {
      name: r.name,
      isFork: r.isFork,
      stars: r.stargazerCount,
      forks: r.forkCount,
      languages,
      latest: latest && {
        date: latest.committedDate,
        message: latest.messageHeadline,
      },
    };
  });
}
