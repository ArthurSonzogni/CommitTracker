<template>
  <div>
    <section class="section">
      <div class="container is-fluid">
        <h1 class="title">Repositories tracking info</h1>
        <FetchError v-if="loadError" class="mb-4" :message="loadError" @retry="loadStats" />

        <div class="table-container is-hidden-touch">
          <table class="table is-striped is-hoverable is-fullwidth">
            <thead>
              <tr>
                <th @click="sortBy('name')" class="is-clickable">
                  <UiTooltip text="The display name of the project in this tracker" position="bottom">
                    <span class="has-tooltip-dotted">Name</span>
                  </UiTooltip>
                  <UiIcon v-if="sortKey === 'name'" :name="sortOrder === 'asc' ? 'arrow-up' : 'arrow-down'" size="small"></UiIcon>
                </th>
                <th @click="sortBy('repository')" class="is-clickable">
                  <UiTooltip text="The source repository hosted on GitHub" position="bottom">
                    <span class="has-tooltip-dotted">GitHub Repository</span>
                  </UiTooltip>
                  <UiIcon v-if="sortKey === 'repository'" :name="sortOrder === 'asc' ? 'arrow-up' : 'arrow-down'" size="small"></UiIcon>
                </th>
                <th @click="sortBy('path')" class="is-clickable">
                  <UiTooltip text="The specific sub-directory tracked (for monorepos)" position="bottom">
                    <span class="has-tooltip-dotted">Path</span>
                  </UiTooltip>
                  <UiIcon v-if="sortKey === 'path'" :name="sortOrder === 'asc' ? 'arrow-up' : 'arrow-down'" size="small"></UiIcon>
                </th>
                <th @click="sortBy('reviewers')" class="has-text-centered is-clickable">
                  <UiTooltip text="Indicates if reviewer data (CR+1/CQ+1) is tracked for this project" position="bottom" multiline>
                    <span class="has-tooltip-dotted">Reviewers</span>
                  </UiTooltip>
                  <UiIcon v-if="sortKey === 'reviewers'" :name="sortOrder === 'asc' ? 'arrow-up' : 'arrow-down'" size="small"></UiIcon>
                </th>
                <th @click="sortBy('treemap')" class="has-text-centered is-clickable">
                  <UiTooltip text="Indicates if a component treemap visualization is available" position="bottom">
                    <span class="has-tooltip-dotted">Treemap</span>
                  </UiTooltip>
                  <UiIcon v-if="sortKey === 'treemap'" :name="sortOrder === 'asc' ? 'arrow-up' : 'arrow-down'" size="small"></UiIcon>
                </th>
                <th @click="sortBy('commits')" class="has-text-right is-clickable has-left-border">
                  <UiTooltip text="Total authored commits recorded in our database" position="bottom">
                    <span class="has-tooltip-dotted">Commits</span>
                  </UiTooltip>
                  <UiIcon v-if="sortKey === 'commits'" :name="sortOrder === 'asc' ? 'arrow-up' : 'arrow-down'" size="small"></UiIcon>
                </th>
                <th @click="sortBy('contributors')" class="has-text-right is-clickable">
                  <UiTooltip text="Total number of unique contributors recorded" position="bottom">
                    <span class="has-tooltip-dotted">Contributors</span>
                  </UiTooltip>
                  <UiIcon v-if="sortKey === 'contributors'" :name="sortOrder === 'asc' ? 'arrow-up' : 'arrow-down'" size="small"></UiIcon>
                </th>
                <th @click="sortBy('driver_1')" class="is-clickable has-left-border">
                  <UiTooltip text="The organizations or groups with the most commits in the last 5 years" position="bottom" multiline>
                    <span class="has-tooltip-dotted">Top organizations</span>
                  </UiTooltip>
                  <UiIcon v-if="sortKey === 'driver_1'" :name="sortOrder === 'asc' ? 'arrow-up' : 'arrow-down'" size="small"></UiIcon>
                </th>
                <th @click="sortBy('last_commit')" class="is-clickable has-left-border">
                  <UiTooltip text="The date of the most recent commit fetched into the database, and how up-to-date it is (green: < 2 days, yellow: < 7 days, red: outdated)" position="bottom" multiline>
                    <span class="has-tooltip-dotted">Last Commit</span>
                  </UiTooltip>
                  <UiIcon v-if="sortKey === 'last_commit'" :name="sortOrder === 'asc' ? 'arrow-up' : 'arrow-down'" size="small"></UiIcon>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="repo in sortedRepositories" :key="repo.name">
                <td>
                  <span class="tag" :style="{ backgroundColor: repo.color, color: getContrastColor(repo.color) }">
                    {{ repo.name }}
                  </span>
                </td>
                <td>
                  <a :href="`https://github.com/${repo.owner}/${repo.repository}`" target="_blank" class="is-family-monospace is-size-7">
                    {{ repo.owner }}/{{ repo.repository }}
                  </a>
                </td>
                <td class="path-cell">
                  <a v-if="repo.cone" :href="`https://github.com/${repo.owner}/${repo.repository}/tree/HEAD/${repo.cone}`" target="_blank" class="is-size-7">
                    <code>{{ repo.cone }}</code>
                  </a>
                  <span v-else class="has-text-grey-light">/</span>
                </td>
                <td class="has-text-centered">
                  <UiIcon v-if="repo.reviewers" name="check" size="small"></UiIcon>
                  <UiIcon v-else name="close" size="small"></UiIcon>
                </td>
                <td class="has-text-centered">
                  <UiIcon v-if="repo.treemap" name="check" size="small"></UiIcon>
                  <UiIcon v-else name="close" size="small"></UiIcon>
                </td>
                <td class="has-text-right is-family-monospace is-size-7 has-left-border">
                  {{ formatNumber(stats[repo.dirname]?.total_commits) }}
                </td>
                <td class="has-text-right is-family-monospace is-size-7">
                  {{ formatNumber(stats[repo.dirname]?.total_contributors) }}
                </td>
                <td class="is-size-7 has-left-border">
                  {{ stats[repo.dirname]?.top_organizations?.slice(0, 3).join(' · ') || '-' }}
                </td>
                <td class="has-left-border last-commit">
                  <span class="is-size-7">
                    {{ formatMetadata(repo.dirname)?.date || 'N/A' }}
                  </span>
                  <span v-if="formatMetadata(repo.dirname)" :class="['tag', 'is-small', getStateClass(repo.dirname)]">
                    {{ formatMetadata(repo.dirname).days }}d ago
                  </span>
                  <span v-else class="tag is-small is-light">Unknown</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="is-hidden-desktop">
          <div class="box mb-4 p-4" v-for="repo in sortedRepositories" :key="repo.name + '-mobile'">
            <div class="is-flex" style="justify-content: space-between; align-items: center; margin-bottom: var(--space-12);">
              <span class="tag is-medium" :style="{ backgroundColor: repo.color, color: getContrastColor(repo.color) }">
                {{ repo.name }}
              </span>
              <span v-if="formatMetadata(repo.dirname)" :class="['tag', getStateClass(repo.dirname)]">
                {{ formatMetadata(repo.dirname).days }}d ago
              </span>
              <span v-else class="tag is-light">Unknown</span>
            </div>
            
            <div class="content is-small">
              <p style="margin-bottom: var(--space-8);">
                <strong>Repo:</strong> 
                <a :href="`https://github.com/${repo.owner}/${repo.repository}`" target="_blank" class="is-family-monospace">
                  {{ repo.owner }}/{{ repo.repository }}
                </a>
              </p>
              <p style="margin-bottom: var(--space-8);" v-if="repo.cone">
                <strong>Path:</strong> 
                <a :href="`https://github.com/${repo.owner}/${repo.repository}/tree/HEAD/${repo.cone}`" target="_blank">
                  <code>{{ repo.cone }}</code>
                </a>
              </p>
              <p style="margin-bottom: var(--space-8);">
                <strong>Commits:</strong> {{ formatNumber(stats[repo.dirname]?.total_commits) }}
              </p>
              <p style="margin-bottom: var(--space-8);">
                <strong>Contributors:</strong> {{ formatNumber(stats[repo.dirname]?.total_contributors) }}
              </p>
              <p style="margin-bottom: var(--space-8);">
                <strong>Top organizations:</strong> {{ stats[repo.dirname]?.top_organizations?.slice(0, 3).join(' · ') || '-' }}
              </p>
              <div class="is-flex mt-2" style="gap: var(--space-8); align-items: center;">
                <span class="has-text-grey">Features:</span>
                <span class="tag is-light">
                  <UiIcon v-if="repo.reviewers" name="check" size="small"></UiIcon>
                  <UiIcon v-else name="close" size="small"></UiIcon>
                  <span class="ml-1">Reviewers</span>
                </span>
                <span class="tag is-light">
                  <UiIcon v-if="repo.treemap" name="check" size="small"></UiIcon>
                  <UiIcon v-else name="close" size="small"></UiIcon>
                  <span class="ml-1">Treemap</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container is-fluid">
        <h1 class="title">Raw data</h1>
        <div class="buttons">
          <a class="button is-small is-primary" href="/data/repositories.json">
            Download JSON
          </a>
          <a class="button is-small is-primary" href="https://github.com/ArthurSonzogni/CommitTracker/tree/main/repositories.json5" target="_blank">
            Source (repositories.json5)
          </a>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import repositories_raw from '~/utils/repositories';
import { useUrlState, urlCodecs } from '~/composables/useUrlState';

const repositories = ref(structuredClone(repositories_raw));
const stats = ref<Record<string, any>>({});

const { sortKey, sortOrder } = useUrlState({
  sortKey: {
    ...urlCodecs.string(''),
    key: 'sort',
  },
  sortOrder: {
    ...urlCodecs.enum(['asc', 'desc'] as const, 'asc'),
    key: 'order',
  },
});

const sortedRepositories = computed(() => {
  if (!sortKey.value) return repositories.value;

  return [...repositories.value].sort((a, b) => {
    let valA: any = 0;
    let valB: any = 0;

    switch (sortKey.value) {
      case 'name':
        valA = a.name; valB = b.name; break;
      case 'repository':
        valA = `${a.owner}/${a.repository}`; valB = `${b.owner}/${b.repository}`; break;
      case 'path':
        valA = a.cone || ''; valB = b.cone || ''; break;
      case 'commits':
        valA = stats.value[a.dirname]?.total_commits || 0; valB = stats.value[b.dirname]?.total_commits || 0; break;
      case 'contributors':
        valA = stats.value[a.dirname]?.total_contributors || 0; valB = stats.value[b.dirname]?.total_contributors || 0; break;
      case 'driver_1':
        valA = stats.value[a.dirname]?.top_organizations?.[0] || ''; valB = stats.value[b.dirname]?.top_organizations?.[0] || ''; break;
      case 'reviewers':
        valA = a.reviewers ? 1 : 0; valB = b.reviewers ? 1 : 0; break;
      case 'treemap':
        valA = a.treemap ? 1 : 0; valB = b.treemap ? 1 : 0; break;
      case 'last_commit':
        valA = stats.value[a.dirname]?.last_commit || ''; valB = stats.value[b.dirname]?.last_commit || ''; break;
    }

    if (valA < valB) return sortOrder.value === 'asc' ? -1 : 1;
    if (valA > valB) return sortOrder.value === 'asc' ? 1 : -1;
    return 0;
  });
});

function sortBy(key: string) {
  if (sortKey.value === key) {
    sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc';
  } else {
    sortKey.value = key;
    sortOrder.value = ['commits', 'contributors', 'reviewers', 'treemap', 'last_commit'].includes(key) ? 'desc' : 'asc';
  }
}

const loadError = ref<string | null>(null);

const loadStats = async () => {
  loadError.value = null;
  try {
    stats.value = await fetchJson('/data/repositories_stats.json', { cache: true });
  } catch (e) {
    console.error('Failed to fetch stats:', e);
    loadError.value = formatFetchError(e, 'Failed to load repository statistics.');
  }
};

onMounted(loadStats);

function formatMetadata(dirname: string) {
  const dateStr = stats.value[dirname]?.last_commit;
  if (!dateStr) return null;

  const date = new Date(dateStr);
  const now = new Date();
  const diffTime = Math.abs(now.getTime() - date.getTime());
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  return {
    date: date.toLocaleDateString(),
    days: diffDays
  };
}

function getStateClass(dirname: string) {
  const meta = formatMetadata(dirname);
  if (!meta) return 'is-light';
  if (meta.days < 2) return 'is-success';
  if (meta.days < 7) return 'is-warning';
  return 'is-danger';
}

function getContrastColor(hexColor: string) {
  if (!hexColor) return '#000';
  const r = parseInt(hexColor.slice(1, 3), 16);
  const g = parseInt(hexColor.slice(3, 5), 16);
  const b = parseInt(hexColor.slice(5, 7), 16);
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness > 128 ? '#000' : '#fff';
}

function formatNumber(num: number | undefined) {
  if (num === undefined) return 'N/A';
  return new Intl.NumberFormat().format(num);
}

</script>

<style scoped>
.table th {
  vertical-align: middle;
  white-space: nowrap;
}
.tag {
  font-weight: bold;
}
.has-tooltip-dotted {
  cursor: help;
}
.is-clickable {
  cursor: pointer;
  user-select: none;
}
.is-clickable:hover {
  background-color: rgba(0,0,0,0.02);
}
.last-commit {
  white-space: nowrap;
}
.last-commit .tag {
  margin-left: var(--space-8);
}
.has-left-border {
  border-left: 2px solid hsl(0, 0%, 86%);
}
</style>
