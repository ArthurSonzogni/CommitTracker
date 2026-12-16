<template>
  <div class="bug-leaderboard">
    <div v-if="!loaded" class="loading-note">Loading bugs…</div>
    <div v-else-if="!rows.length" class="loading-note">No multi-commit bugs found for the selected repositories.</div>
    <template v-else>
      <div class="bug-controls">
        <UiSegmented
          :model-value="sortBy"
          aria-label="Sort bugs by"
          :options="[
            { value: 'commits', label: 'Commits' },
            { value: 'authors', label: 'Authors' },
            { value: 'lines', label: 'Lines changed' },
            { value: 'span', label: 'Timespan' },
          ]"
          @update:model-value="setSortBy" />
        <span class="bug-hint">Top {{ sortedRows.length }} bugs (5+ commits, ranked from primary bug IDs)</span>
      </div>

      <div class="table-scroll">
        <table class="bug-table">
          <thead>
            <tr>
              <th class="num">#</th>
              <th>Bug</th>
              <th>Title</th>
              <th v-if="showRepo">Repository</th>
              <th class="num">Commits</th>
              <th class="num">Authors</th>
              <th class="num">Lines</th>
              <th class="num">Timespan</th>
              <th class="num">Top contributor</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(row, i) in sortedRows.slice(0, limit)"
              :key="`${row.repo}:${row.id}`"
              :style="reordering && i < 30 ? { viewTransitionName: rowVtName(row.repo, row.id) } : undefined">
              <td class="rank">{{ i + 1 }}</td>
              <td class="bug-id">
                <a v-if="row.url" :href="row.url" target="_blank" rel="noopener">#{{ row.id }}</a>
                <template v-else>#{{ row.id }}</template>
              </td>
              <td class="bug-title-cell" :title="row.title || undefined">
                <a
                  v-if="row.title && row.url"
                  :href="row.url"
                  target="_blank"
                  rel="noopener"
                  class="bug-title">{{ row.title }}</a>
                <span v-else-if="row.title" class="bug-title">{{ row.title }}</span>
                <span v-else class="bug-title-empty">—</span>
              </td>
              <td v-if="showRepo" class="repo-cell">
                <span class="repo-dot" :style="{ background: row.repoColor }" />{{ row.repoName }}
              </td>
              <td class="num"><strong>{{ intFmt.format(row.commits) }}</strong></td>
              <td class="num">{{ intFmt.format(row.authors) }}</td>
              <td class="num">{{ compact(row.lines) }}</td>
              <td class="span-cell" :title="`${row.first} → ${row.last}`">
                {{ formatSpan(row.spanDays) }}
                <span class="span-years">{{ row.first.slice(0, 4) }}–{{ row.last.slice(0, 4) }}</span>
              </td>
              <td class="top-cell">
                <NuxtLink :to="`/developers/${encodeURIComponent(row.top)}`">{{ row.top }}</NuxtLink>
                <span class="top-count">({{ intFmt.format(row.top_n) }})</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <button
        v-if="sortedRows.length > limit"
        type="button"
        class="button is-small more-btn"
        @click="limit += 50">
        Show more ({{ sortedRows.length - limit }} remaining)
      </button>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { PropType } from "vue";
import repositoriesJson from "~/utils/repositories";
import { fetchJson } from "~/utils/fetchJson";
import { runInPageTransition } from "~/utils/viewTransition";

interface RawBug {
  id: number;
  commits: number;
  authors: number;
  lines: number;
  first: string;
  last: string;
  top: string;
  top_n: number;
  title?: string;
  url?: string;
}

const props = defineProps({
  repositories: {
    type: Array as PropType<string[]>,
    default: () => ["chromium"],
  },
});

const rawData = shallowRef<Record<string, RawBug[]> | null>(null);
const loaded = ref(false);
const sortBy = ref<"commits" | "authors" | "lines" | "span">("commits");
const limit = ref(50);
const reordering = ref(false);

const rowVtName = (repo: string, id: number) =>
  `bug-row-${repo.replace(/[^a-z0-9]/gi, "_")}-${id}`;

const setSortBy = async (next: "commits" | "authors" | "lines" | "span") => {
  if (next === sortBy.value) return;
  reordering.value = true;
  await nextTick();
  runInPageTransition(
    async () => {
      sortBy.value = next;
      limit.value = 50;
      await nextTick();
    },
    () => {
      reordering.value = false;
    },
  );
};

watch(() => props.repositories, () => { limit.value = 50; });

onMounted(async () => {
  try {
    rawData.value = await fetchJson("/data/top-bugs.json", { cache: true });
  } catch {
    // Graceful fallback: empty state.
  } finally {
    loaded.value = true;
  }
});

const repoMeta = new Map(repositoriesJson.map(r => [r.dirname, r]));
const intFmt = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
const compact = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : intFmt.format(n);

const formatSpan = (days: number) => {
  if (days >= 730) return `${(days / 365.25).toFixed(1)}y`;
  if (days >= 60) return `${Math.round(days / 30.4)}mo`;
  return `${Math.max(1, days)}d`;
};

const showRepo = computed(() => props.repositories.length > 1);

const rows = computed(() => {
  if (!rawData.value) return [];
  const out: Array<RawBug & { repo: string; repoName: string; repoColor: string; spanDays: number; url: string | null }> = [];
  for (const dirname of props.repositories) {
    const list = rawData.value[dirname];
    if (!list) continue;
    const meta = repoMeta.get(dirname);
    for (const b of list) {
      const spanDays = Math.max(0, Math.round((Date.parse(b.last) - Date.parse(b.first)) / 86400000));
      out.push({
        ...b,
        repo: dirname,
        repoName: meta?.name ?? dirname,
        repoColor: meta?.color ?? "var(--accent)",
        spanDays,
        url: b.url ?? null,
      });
    }
  }
  return out;
});

const TOP_LIMIT = 100;

const sortedRows = computed(() => {
  const list = [...rows.value];
  switch (sortBy.value) {
    case "authors": list.sort((a, b) => b.authors - a.authors || b.commits - a.commits); break;
    case "lines": list.sort((a, b) => b.lines - a.lines || b.commits - a.commits); break;
    case "span": list.sort((a, b) => b.spanDays - a.spanDays || b.commits - a.commits); break;
    default: list.sort((a, b) => b.commits - a.commits || b.authors - a.authors); break;
  }
  return list.slice(0, TOP_LIMIT);
});
</script>

<style scoped>
.bug-leaderboard {
  display: grid;
  gap: var(--space-16);
}

.loading-note {
  color: var(--muted);
  padding: var(--space-32) 0;
}

.bug-controls {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-8) var(--space-16);
  justify-content: space-between;
}

.bug-hint {
  color: var(--muted);
  font-size: 0.82rem;
}

.table-scroll {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  overflow-x: auto;
}

.bug-table {
  border-collapse: collapse;
  font-size: 0.86rem;
  width: 100%;
}

.bug-table th,
.bug-table td {
  border-bottom: 1px solid var(--line);
  padding: var(--space-8) var(--space-12);
  white-space: nowrap;
}

.bug-table thead th {
  color: var(--muted);
  font-size: 0.75rem;
  font-weight: 600;
  text-align: left;
}

.bug-table thead th.num {
  text-align: right;
}

.bug-table td.num,
.bug-table td.rank {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.bug-table td.rank {
  color: var(--muted);
  width: 2.5rem;
}

.bug-id {
  font-family: var(--font-mono);
  font-weight: 600;
}

.bug-title-cell {
  max-width: 26rem;
  overflow: hidden;
  text-overflow: ellipsis;
  width: 100%;
}

.bug-title {
  color: var(--ink);
  text-decoration: none;
}

a.bug-title:hover {
  text-decoration: underline;
}

.bug-title-empty {
  color: var(--muted);
}

.repo-cell {
  text-align: left !important;
}

.repo-dot {
  border-radius: 50%;
  display: inline-block;
  height: 8px;
  margin-right: var(--space-8);
  width: 8px;
}

.span-cell {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.span-years {
  color: var(--muted);
  font-size: 0.76rem;
  margin-left: var(--space-4);
}

.top-cell {
  text-align: right;
}

.top-count {
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 0.78rem;
  margin-left: var(--space-4);
}

.more-btn {
  justify-self: start;
}
</style>
