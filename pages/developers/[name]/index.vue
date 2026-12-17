<template>
  <div>
    <section class="section">
      <div class="container">

        <div v-if="!loaded" class="profile-loading">Loading…</div>

        <div v-else-if="!entry" class="content">
          <h1 class="title">No developer named “{{ name }}”</h1>
          <p>Search for a developer instead:</p>
          <HomeSearch class="not-found-search" />
        </div>

        <template v-else>
          <header class="profile-header">
            <img
              v-if="avatar"
              class="monogram avatar"
              :src="avatar"
              alt=""
              @error="avatarFailed = true" />
            <div v-else class="monogram" aria-hidden="true">{{ name[0].toUpperCase() }}</div>
            <div class="profile-heading">
              <h1 class="title">{{ name }}</h1>
              <p class="profile-subtitle">
                Contributor to {{ repositories.length }}
                {{ repositories.length > 1 ? "repositories" : "repository" }}
                since {{ firstYear }}
              </p>
              <p v-if="githubLogins.length" class="profile-github">
                <a
                  v-for="login in githubLogins"
                  :key="login"
                  :href="`https://github.com/${login}`"
                  target="_blank"
                  rel="noopener">
                  <UiIcon name="github" size="small" />
                  {{ login }}
                </a>
              </p>
            </div>
            <div class="profile-actions">
              <NuxtLink class="button is-primary" :to="individualsLink(primaryRepository.dirname)">
                Explore in detail
                <UiIcon name="arrow-right" class="ml-1" size="small"></UiIcon>
              </NuxtLink>
              <NuxtLink class="button" :to="`/badges/list?developers=${encodeURIComponent(name)}`">
                Badges
              </NuxtLink>
            </div>
          </header>

          <dl class="profile-stats">
            <div v-for="stat in stats" :key="stat.label" class="profile-stat">
              <dt>{{ stat.label }}</dt>
              <dd>{{ stat.value }}</dd>
            </div>
          </dl>

          <nav class="profile-years" aria-label="Year in review">
            <span class="profile-years-label">Year in review</span>
            <NuxtLink
              v-for="year in activeYears"
              :key="year"
              class="chip"
              :to="`/developers/${encodeURIComponent(name)}/${year}`">
              {{ year }}
            </NuxtLink>
          </nav>

          <!-- Compare with other developers, on the individuals page. -->
          <div class="profile-compare">
            <UiField label="Compare with">
              <DevelopersInput v-model="compare_with" />
            </UiField>
          </div>

          <h2 class="title">Repositories</h2>
          <ul class="profile-repositories">
            <li v-for="repository in repositories" :key="repository.dirname">
              <NuxtLink :to="individualsLink(repository.dirname)" class="profile-repository">
                <span class="repository-name">{{ repository.name }}</span>
                <span class="repository-bar">
                  <span
                    class="bar-author"
                    :style="{ width: barWidth(repository.author) }"
                    :title="`${repository.author} commits`"></span>
                  <span
                    class="bar-review"
                    :style="{ width: barWidth(repository.review) }"
                    :title="`${repository.review} reviews`"></span>
                </span>
                <span class="repository-counts">
                  {{ plural(repository.author, "commit") }} · {{ plural(repository.review, "review") }}
                </span>
                <span class="repository-years">
                  {{ repository.first === repository.last ? repository.first : `${repository.first}–${repository.last}` }}
                </span>
              </NuxtLink>
              <ul v-if="repository.children.length" class="profile-subdirectories">
                <li v-for="child in repository.children" :key="child.dirname">
                  <NuxtLink :to="individualsLink(child.dirname)" class="profile-repository is-child">
                    <span class="repository-name">
                      {{ child.name }}
                      <code class="repository-cone">{{ child.cone }}</code>
                    </span>
                    <span class="repository-bar">
                      <span
                        class="bar-author"
                        :style="{ width: barWidth(child.author) }"
                        :title="`${child.author} commits`"></span>
                      <span
                        class="bar-review"
                        :style="{ width: barWidth(child.review) }"
                        :title="`${child.review} reviews`"></span>
                    </span>
                    <span class="repository-counts">
                      {{ plural(child.author, "commit") }} · {{ plural(child.review, "review") }}
                    </span>
                    <span class="repository-years">
                      {{ child.first === child.last ? child.first : `${child.first}–${child.last}` }}
                    </span>
                  </NuxtLink>
                </li>
              </ul>
            </li>
          </ul>
          <p class="legend">
            <span class="dot bar-author"></span> Commits
            <span class="dot bar-review"></span> Reviews
          </p>

          <template v-if="commitStyle">
            <h2 class="title">Commit style in {{ primaryRepository.name }}</h2>
            <dl class="style-stats">
              <div class="style-stat">
                <dt>Median patch</dt>
                <dd>{{ number(commitStyle.medianLines) }} lines</dd>
                <span class="style-detail">
                  {{ number(commitStyle.medianFiles) }} {{ commitStyle.medianFiles === 1 ? "file" : "files" }} median
                  <template v-if="repoBenchmark?.lines !== null && repoBenchmark?.lines !== undefined">
                    · repo {{ number(repoBenchmark.lines) }} lines
                  </template>
                </span>
              </div>
              <div v-if="commitStyle.medianMsg !== null" class="style-stat">
                <dt>Median description</dt>
                <dd>{{ number(commitStyle.medianMsg) }} chars</dd>
                <span class="style-detail">
                  mean {{ number(Math.round(commitStyle.meanMsg ?? 0)) }}
                  <template v-if="repoBenchmark?.msg !== null && repoBenchmark?.msg !== undefined">
                    · repo {{ number(repoBenchmark.msg) }}
                  </template>
                </span>
              </div>
              <div class="style-stat">
                <dt>Tiny patches (≤ 5 lines)</dt>
                <dd>{{ Math.round(commitStyle.tinyShare * 100) }}%</dd>
                <span class="style-detail">
                  {{ number(commitStyle.tinyCount) }} of {{ number(commitStyle.authoredCount) }} commits
                  <template v-if="repoBenchmark?.tiny !== null && repoBenchmark?.tiny !== undefined">
                    · repo {{ Math.round(repoBenchmark.tiny * 100) }}%
                  </template>
                </span>
              </div>
              <div class="style-stat">
                <dt>Net code</dt>
                <dd>{{ commitStyle.netLines > 0 ? "+" : commitStyle.netLines < 0 ? "−" : "" }}{{ compactNum(Math.abs(commitStyle.netLines)) }}</dd>
                <span class="style-detail">
                  +{{ compactNum(commitStyle.addedLines) }} / −{{ compactNum(commitStyle.deletedLines) }} lines
                </span>
              </div>
              <div v-if="commitStyle.bugs > 0 || commitStyle.reverts > 0" class="style-stat">
                <dt>Bugs &amp; reverts</dt>
                <dd>{{ number(commitStyle.bugs) }} {{ commitStyle.bugs === 1 ? "bug" : "bugs" }}</dd>
                <span class="style-detail">
                  <template v-if="commitStyle.bugsClosed > 0">{{ number(commitStyle.bugsClosed) }} closed · </template>
                  {{ (commitStyle.revertRate * 100).toFixed(1) }}% reverts
                </span>
              </div>
            </dl>
          </template>

          <DeveloperActivityHeatmap
            :commits="allCommits"
            :years="activeYears"
            :loading="!commitsLoaded"
          />

          <h2 class="title">Timeline in {{ primaryRepository.name }}</h2>
          <div class="profile-chart">
            <DeveloperTimelineChart
              chart="line"
              :repositories="[primaryRepository.dirname]"
              :developers="[name]"
              :dates="dates"
              :author="true"
              :review="true"
              :stacked="false"
            />
          </div>

          <h2 class="title">Peers in {{ primaryRepository.name }}</h2>
          <PeersChart
            :repositories="[primaryRepository.dirname]"
            :developers="[name]"
            :dates="dates"
            :author="true"
            :review="true"
            :stacked="false"
            :take_n="15"
          />

          <template v-if="badges.length">
            <h2 class="title">Badges</h2>
            <div class="profile-badges">
              <NuxtLink
                v-for="badge in badges.slice(0, 12)"
                :key="badge.name"
                class="profile-badge"
                :to="`/badges/details?developer=${encodeURIComponent(name)}&badge=${encodeURIComponent(badge.name)}`">
                <img :src="badge.image" :alt="badge.name" loading="lazy" />
                <span>{{ badge.name }}</span>
              </NuxtLink>
            </div>
            <p v-if="badges.length > 12">
              <NuxtLink :to="`/badges/list?developers=${encodeURIComponent(name)}`">
                All {{ badges.length }} badges
              </NuxtLink>
            </p>
          </template>
        </template>

      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import repositories_json from '~/utils/repositories';
import { fetchResolvedDeveloperBadges, shardOf } from '~/utils/badges';
import { formatDeveloperDescription, formatDeveloperTitle } from '~/utils/pageMeta';
import { COMMIT_FLAGS, MSG_EXCLUDE_MASK, medianOf, meanOf } from '~/utils/commitFlags';
import { fetchJson as fetchJsonRaw } from '~/utils/fetchJson';
import type { DeveloperCommit } from '~/plugins/chromiumData';

const route = useRoute();
const { $chromiumData } = useNuxtApp();
const name = computed(() => String(route.params.name));

// scripts/derive-developers.mjs:
// {repository: [commits authored, reviews, first year, last year, GitHub login?]}
const entry = shallowRef<Record<string, (number | string)[]> | null>(null);
const badges = shallowRef<{ name: string, image: string }[]>([]);
const primaryCommits = shallowRef<DeveloperCommit[]>([]);
const allCommits = shallowRef<DeveloperCommit[]>([]);
const commitsLoaded = ref(false);
const repoBenchmark = shallowRef<{ lines: number | null; msg: number | null; tiny: number | null } | null>(null);
const loaded = ref(false);

const dates = [new Date("2000-01-01"), new Date()];
const number = new Intl.NumberFormat("en").format;
const compactNum = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : number(n);
const plural = (count: number, word: string) =>
  `${number(count)} ${word}${count === 1 ? "" : "s"}`;

const fetchJson = (url: string) =>
  fetchJsonRaw<any>(url, { cache: true }).catch(() => null);

const fetchDevOutput = () => fetchJson("/data/developer-output.json");

let requestId = 0;

const load = async () => {
  const id = ++requestId;
  const devName = name.value;
  loaded.value = false;
  commitsLoaded.value = false;
  badges.value = [];
  primaryCommits.value = [];
  allCommits.value = [];
  repoBenchmark.value = null;

  const shard = await fetchJson(`/data/developers/${shardOf(devName)}.json`);
  if (id !== requestId) return;
  entry.value = shard?.[devName] ?? null;
  loaded.value = true;

  const topRepos = repositories.value;
  const primary = primaryRepository.value;
  const [resolved, commitsByRepo, devOutput] = await Promise.all([
    fetchResolvedDeveloperBadges(devName),
    Promise.all(topRepos.map(r => $chromiumData(r.dirname, devName))),
    primary ? fetchDevOutput() : Promise.resolve(null),
  ]);
  if (id !== requestId) return;
  badges.value = resolved;
  primaryCommits.value = commitsByRepo[0]?.data ?? [];
  allCommits.value = commitsByRepo.flatMap(r => r.data);
  commitsLoaded.value = true;

  if (primary && devOutput?.repositories) {
    const repo = devOutput.repositories.find((r: any) => r.dirname === primary.dirname);
    const all = repo?.groups?.[0];
    if (all) {
      const medianIdx = devOutput.size_quantiles?.indexOf(0.5) ?? 2;
      const lastNonNull = (arr: any[]) => {
        for (let i = (arr?.length ?? 0) - 1; i >= 0; i--) {
          if (arr[i] !== null && arr[i] !== undefined) return arr[i];
        }
        return null;
      };
      const q = lastNonNull(all.size?.q);
      repoBenchmark.value = {
        lines: Array.isArray(q) ? q[medianIdx] ?? null : null,
        msg: lastNonNull(all.msg_window?.p50),
        tiny: lastNonNull(all.size?.tiny),
      };
    }
  }
};
watch(name, load, { immediate: true });
onBeforeUnmount(() => { requestId++; });

const commitStyle = computed(() => {
  const authored = primaryCommits.value.filter(c => c.kind === "author");
  if (authored.length < 3) return null;
  const sizes: number[] = [];
  const files: number[] = [];
  const msgs: number[] = [];
  let addedLines = 0;
  let deletedLines = 0;
  let tinyCount = 0;
  let reverts = 0;
  const bugs = new Set<number>();
  const bugsClosed = new Set<number>();
  for (const c of authored) {
    const add = c.additions ?? 0;
    const del = c.deletions ?? 0;
    const changed = add + del;
    sizes.push(changed);
    files.push(c.files ?? 0);
    addedLines += add;
    deletedLines += del;
    if (changed <= 5) tinyCount++;
    const f = c.flags ?? 0;
    if (f & COMMIT_FLAGS.REVERT) reverts++;
    if (typeof c.msg === "number" && (f & MSG_EXCLUDE_MASK) === 0) {
      msgs.push(c.msg);
    }
    if (c.bug != null) {
      bugs.add(c.bug);
      if (f & COMMIT_FLAGS.FIX) bugsClosed.add(c.bug);
    }
  }
  return {
    authoredCount: authored.length,
    medianLines: medianOf(sizes) ?? 0,
    medianFiles: medianOf(files) ?? 0,
    medianMsg: medianOf(msgs),
    meanMsg: meanOf(msgs),
    tinyCount,
    tinyShare: tinyCount / authored.length,
    addedLines,
    deletedLines,
    netLines: addedLines - deletedLines,
    bugs: bugs.size,
    bugsClosed: bugsClosed.size,
    reverts,
    revertRate: reverts / authored.length,
  };
});

const byActivity = (a, b) => (b.author + b.review) - (a.author + a.review);

// The GitHub accounts, from the repositories hosted on GitHub.
const githubLogins = computed(() => [...new Set(Object.values(entry.value ?? {})
  .map(values => values[4])
  .filter((login): login is string => typeof login === 'string'))]);

// The GitHub avatar, when the GitHub account is known. The monogram otherwise,
// or when it fails to load.
const avatarFailed = ref(false);
watch(name, () => { avatarFailed.value = false; });
const avatar = computed(() => githubLogins.value.length && !avatarFailed.value
  ? `https://github.com/${encodeURIComponent(githubLogins.value[0])}.png?size=144`
  : null);

const allRepositories = computed(() => Object.entries(entry.value ?? {})
  .map(([dirname, values]) => {
    const [author, review, first, last] = values as [number, number, number, number];
    const repository = repositories_json.find(repo => repo.dirname === dirname);
    return {
      dirname,
      name: repository?.name ?? dirname,
      // Some repositories are a directory of another one, e.g. blink in
      // chromium. Their commits are also counted in the parent.
      parent: repository?.parent?.toLowerCase(),
      cone: repository?.cone,
      author,
      review,
      first,
      last,
    };
  }));

// The top-level repositories, with their sub-directories as children.
const repositories = computed(() => {
  const dirnames = new Set(allRepositories.value.map(r => r.dirname));
  return allRepositories.value
    .filter(r => !r.parent || !dirnames.has(r.parent))
    .map(r => ({
      ...r,
      children: allRepositories.value
        .filter(child => child.parent === r.dirname)
        .sort(byActivity),
    }))
    .sort(byActivity);
});

const primaryRepository = computed(() => repositories.value[0]);
const firstYear = computed(() => Math.min(...repositories.value.map(r => r.first)));
const lastYear = computed(() => Math.max(...repositories.value.map(r => r.last)));
const totalAuthor = computed(() => repositories.value.reduce((sum, r) => sum + r.author, 0));
const totalReview = computed(() => repositories.value.reduce((sum, r) => sum + r.review, 0));

// Newest first.
const activeYears = computed(() => Array.from(
  { length: lastYear.value - firstYear.value + 1 },
  (_, i) => lastYear.value - i));

const stats = computed(() => [
  { label: "Commits", value: number(totalAuthor.value) },
  { label: "Reviews", value: number(totalReview.value) },
  { label: "Repositories", value: repositories.value.length },
  { label: "Years active", value: lastYear.value - firstYear.value + 1 },
]);

const maxCount = computed(() =>
  Math.max(1, ...repositories.value.flatMap(r => [r.author, r.review])));
const barWidth = (count: number) => `${100 * count / maxCount.value}%`;

const compare_with = ref<string[]>([]);
watch(compare_with, others => {
  if (others.length == 0) {
    return;
  }
  const developers = [name.value, ...others].map(encodeURIComponent).join(",");
  navigateTo(`/individuals?developers=${developers}&repositories=${primaryRepository.value.dirname}`);
});

const individualsLink = (repository: string) =>
  `/individuals?developers=${encodeURIComponent(name.value)}&repositories=${repository}`;

// Also written into the generated HTML by scripts/static-meta.mjs.
useSeoMeta({
  title: () => formatDeveloperTitle(name.value),
  ogTitle: () => formatDeveloperTitle(name.value),
  description: () => entry.value
    ? formatDeveloperDescription(
        name.value,
        totalAuthor.value,
        totalReview.value,
        repositories.value.length,
        firstYear.value,
      )
    : `Contributions of ${name.value} to the web platform.`,
});
</script>

<style scoped>

.profile-years {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-8);
  margin: calc(-1 * var(--space-24)) 0 var(--space-32);
}

.profile-years-label {
  color: var(--muted);
  font-size: 0.85rem;
  margin-right: var(--space-8);
}

.profile-compare {
  margin-bottom: var(--space-32);
  max-width: 28rem;
}

.profile-loading {
  color: var(--muted);
  padding: var(--space-64) 0;
}

.not-found-search {
  margin-top: var(--space-16);
}

.profile-header {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-24);
  margin-bottom: var(--space-32);
}

.monogram {
  align-items: center;
  background: linear-gradient(135deg, var(--accent), #3b82f6);
  border-radius: 22px;
  color: #fff;
  display: flex;
  flex: 0 0 auto;
  font-size: 2.2rem;
  font-weight: 650;
  height: 4.5rem;
  justify-content: center;
  width: 4.5rem;
}

.monogram.avatar {
  background: var(--surface-sunken);
  object-fit: cover;
}

.profile-heading {
  flex: 1 1 14rem;
  min-width: 0;
}

.profile-heading .title {
  margin-bottom: var(--space-4);
  overflow-wrap: anywhere;
}

.profile-subtitle {
  color: var(--muted);
}

.profile-github {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-12);
  margin-top: var(--space-4);
}

.profile-github a {
  display: inline-flex;
  align-items: center;
  gap: var(--space-4);
}

.profile-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-8);
}

/* On phones, the main button takes the rest of the row. */
@media (max-width: 600px) {
  .profile-actions {
    width: 100%;
  }

  .profile-actions .button.is-primary {
    flex: 1;
    justify-content: center;
  }
}

.profile-stats {
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin-bottom: var(--space-48);
  overflow: hidden;
}

.style-stats {
  display: grid;
  gap: var(--space-12);
  grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
  margin: 0 0 2.5rem;
}

.style-stat {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: var(--space-12) var(--space-16);
}

.style-stat dt {
  color: var(--muted);
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.style-stat dd {
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: 1.35rem;
  font-variant-numeric: tabular-nums;
  font-weight: 500;
  margin: 0;
}

.style-detail {
  color: var(--muted);
  font-size: 0.78rem;
  font-variant-numeric: tabular-nums;
}

@media (min-width: 769px) {
  .profile-stats {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

.profile-stat {
  border-bottom: 1px solid var(--line);
  border-right: 1px solid var(--line);
  margin: 0 -1px -1px 0;
  padding: var(--space-16) var(--space-24);
}

.profile-stat dt {
  color: var(--muted);
  font-size: 0.75rem;
  font-weight: 520;
}

.profile-stat dd {
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: 1.6rem;
  font-variant-numeric: tabular-nums;
  font-weight: 550;
  letter-spacing: -0.03em;
  margin: 0.15rem 0 0;
}

.profile-repositories {
  list-style: none;
  margin: 0 0 var(--space-12);
}

.profile-repository {
  align-items: center;
  border-radius: var(--radius);
  color: var(--ink-2);
  display: grid;
  gap: var(--space-4) var(--space-16);
  grid-template-columns: 9rem minmax(0, 1fr) auto auto;
  padding: var(--space-8) var(--space-8);
}

.profile-repository:hover {
  background: var(--surface-sunken);
  color: var(--ink);
}

@media (max-width: 768px) {
  .profile-repository {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .repository-bar {
    grid-column: 1 / -1;
    grid-row: 2;
  }
  .repository-counts {
    grid-row: 3;
  }
}

.repository-name {
  font-weight: 560;
  min-width: 0;
}

/* Sub-directories of a repository, e.g. blink in chromium. */
.profile-subdirectories {
  border-left: 1px solid var(--line);
  list-style: none;
  margin: 0 0 var(--space-4) var(--space-16);
}

@media (min-width: 769px) {
  /* Keep the bars aligned with the parent's, despite the indentation. */
  .profile-repository.is-child {
    grid-template-columns: 7.9rem minmax(0, 1fr) auto auto;
  }
}

.is-child .repository-name {
  color: var(--muted);
  font-weight: 520;
}

.repository-cone {
  background: none;
  color: var(--faint);
  display: block;
  font-size: 0.68rem;
  overflow: hidden;
  padding: 0;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.repository-bar {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.repository-bar > span {
  border-radius: 3px;
  display: block;
  height: 6px;
  min-width: 2px;
}

.bar-author {
  background: var(--series-1);
}

.bar-review {
  background: var(--series-3);
}

.repository-counts {
  color: var(--muted);
  font-size: 0.85rem;
  font-variant-numeric: tabular-nums;
}

.repository-years {
  color: var(--faint);
  font-family: var(--font-mono);
  font-size: 0.8rem;
}

.legend {
  align-items: center;
  color: var(--muted);
  display: flex;
  font-size: 0.8rem;
  gap: var(--space-8);
  margin-bottom: var(--space-48);
}

.legend .dot {
  border-radius: 50%;
  display: inline-block;
  height: 0.55rem;
  margin-left: var(--space-8);
  width: 0.55rem;
}

.legend .dot:first-child {
  margin-left: 0;
}

.profile-chart {
  height: 22rem;
  margin-bottom: var(--space-48);
}

.profile-badges {
  display: grid;
  gap: var(--space-16);
  grid-template-columns: repeat(auto-fill, minmax(7rem, 1fr));
  margin-bottom: var(--space-16);
}

.profile-badge {
  align-items: center;
  color: var(--ink-2);
  display: flex;
  flex-direction: column;
  font-size: 0.8rem;
  gap: var(--space-8);
  text-align: center;
}

.profile-badge img {
  aspect-ratio: 1;
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  object-fit: cover;
  width: 100%;
}
</style>
