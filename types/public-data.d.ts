// Ambient fallback declarations for untracked JSON files under public/ that are
// imported at compile time. In CI (and fresh checkouts before `npm run pull-data`
// + `npm run generate-derived-data`), these files do not exist on disk yet when
// `nuxt typecheck` runs. When present on disk, TypeScript resolves the real JSON.

declare module '*public/data/repositories.json' {
  export interface RepositoryMeta {
    name: string;
    dirname: string;
    color: string;
    owner: string;
    repository: string;
    reviewers: boolean | string;
    treemap: boolean;
    cone?: string;
    parent?: string;
  }
  const repositories: RepositoryMeta[];
  export default repositories;
}

declare module '*public/data/organizations.json' {
  const organizations: string[];
  export default organizations;
}

declare module '*public/data/repositories_stats.json' {
  export interface RepositoryStats {
    last_commit: string;
    total_commits: number;
    total_contributors: number;
    top_organizations: string[];
  }
  const repositoriesStats: Record<string, RepositoryStats>;
  export default repositoriesStats;
}

declare module '*public/treemap/entries.json' {
  export interface RawTreemapMetric {
    name: string;
    description: string;
    script?: string;
    file: string;
    tags?: string[];
    aliases?: string[];
  }
  const entries: { metrics: RawTreemapMetric[] };
  export default entries;
}
