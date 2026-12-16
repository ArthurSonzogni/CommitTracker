<template>
  <section v-if="highlights || !failed" class="highlights-section">
    <div class="container">
      <template v-if="highlights">
        <h2 class="highlights-title">{{ monthName }} in Chromium</h2>
        <p class="highlights-lede">
          {{ number(highlights.commits) }} commits
          <span :class="delta >= 0 ? 'is-up' : 'is-down'">({{ delta >= 0 ? "+" : "" }}{{ delta }}%)</span>
          by {{ number(highlights.contributors) }} contributors,
          including {{ highlights.newcomers }} first-time contributors.
        </p>

        <div class="highlights">
          <div class="highlight is-authors">
            <h3>Top authors</h3>
            <ol>
              <li
                v-for="[name, count] in highlights.top_authors"
                :key="name"
                :style="{ '--bar': barWidth(count, highlights.top_authors) }">
                <NuxtLink :to="`/developers/${encodeURIComponent(name)}`">{{ name }}</NuxtLink>
                <span>{{ number(count) }}</span>
              </li>
            </ol>
          </div>

          <div class="highlight is-reviewers">
            <h3>Top reviewers</h3>
            <ol>
              <li
                v-for="[name, count] in highlights.top_reviewers"
                :key="name"
                :style="{ '--bar': barWidth(count, highlights.top_reviewers) }">
                <NuxtLink :to="`/developers/${encodeURIComponent(name)}`">{{ name }}</NuxtLink>
                <span>{{ number(count) }}</span>
              </li>
            </ol>
          </div>

          <div class="highlight is-organizations">
            <h3>Top organizations, {{ quarterName }}</h3>
            <ol>
              <li
                v-for="[name, count] in highlights.top_organizations"
                :key="name"
                :style="{ '--bar': barWidth(count, highlights.top_organizations) }">
                <NuxtLink :to="`/organizations/commits?organizations=${encodeURIComponent(name)}&grouping=quarterly`">{{ name }}</NuxtLink>
                <span>{{ number(count) }}</span>
              </li>
            </ol>
          </div>
        </div>
      </template>
      <template v-else>
        <div class="skeleton" style="height: 1.5rem; width: 14rem; margin-bottom: var(--space-8);" aria-hidden="true" />
        <div class="skeleton" style="height: 1rem; width: 24rem; max-width: 100%; margin-bottom: var(--space-24);" aria-hidden="true" />
        <div class="highlights" aria-hidden="true">
          <div v-for="col in 3" :key="col" class="highlight">
            <div class="skeleton" style="height: 1rem; width: 8rem; margin-bottom: var(--space-12);" />
            <div v-for="row in 5" :key="row" class="skeleton" style="height: 1.65rem; margin-bottom: var(--space-4);" />
          </div>
        </div>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
// Facts about the last complete month, derived at deployment by
// scripts/derive-highlights.mjs.

import { format } from "d3-format";
import { fetchJson } from "~/utils/fetchJson";

type Ranking = [string, number][];
const highlights = ref<{
  month: string;
  commits: number;
  previous_commits: number;
  contributors: number;
  newcomers: number;
  top_authors: Ranking;
  top_reviewers: Ranking;
  quarter: string;
  top_organizations: Ranking;
} | null>(null);

const failed = ref(false);

onMounted(async () => {
  try {
    highlights.value = await fetchJson("/data/highlights.json", { cache: true });
  } catch {
    failed.value = true;
  }
});

const number = format(",d");

const monthName = computed(() =>
  new Date(highlights.value!.month + "-15").toLocaleString("en", { month: "long", year: "numeric" }));

const quarterName = computed(() => highlights.value!.quarter.replace("Q", " Q"));

const delta = computed(() => Math.round(
  100 * (highlights.value!.commits / highlights.value!.previous_commits - 1)));

const barWidth = (count: number, ranking: Ranking) => {
  const max = ranking[0]?.[1] || 1;
  return `${Math.max(2, (count / max) * 100).toFixed(1)}%`;
};
</script>

<style scoped>
.highlights-section {
  padding: 0 var(--gutter) var(--space-64);
}

@media (min-width: 769px) {
  .highlights-section {
    padding: 0 var(--gutter) var(--space-64);
  }
}

.highlights-title {
  color: var(--ink);
  font-size: 1.15rem;
  font-weight: 640;
  letter-spacing: -0.02em;
  margin-bottom: var(--space-4);
}

.highlights-lede {
  color: var(--muted);
  font-size: 0.9rem;
  margin-bottom: var(--space-16);
}

.is-up,
.is-down {
  color: var(--ink-2);
  font-family: var(--font-mono);
  font-size: 0.85em;
  font-weight: 560;
}

.highlights {
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
  overflow: hidden;
}

.highlight {
  --bar-color: color-mix(in srgb, var(--series-1) 13%, transparent);
  background: var(--surface);
  border-bottom: 1px solid var(--line);
  border-right: 1px solid var(--line);
  margin: 0 -1px -1px 0;
  padding: var(--space-16) var(--space-24);
}

.highlight.is-reviewers {
  --bar-color: color-mix(in srgb, var(--series-3) 14%, transparent);
}

.highlight.is-organizations {
  /* Neutral: purple is kept for what is clickable. */
  --bar-color: color-mix(in srgb, var(--ink) 7%, transparent);
}

.highlight h3 {
  color: var(--muted);
  font-size: 0.72rem;
  font-weight: 560;
  letter-spacing: 0.04em;
  margin-bottom: var(--space-8);
  text-transform: uppercase;
}

.highlight ol {
  counter-reset: rank;
   display: flex;
  flex-direction: column;
  gap: var(--space-4);
  list-style: none;
  margin: 0;
  padding: 0;
}

.highlight li {
  align-items: baseline;
  background: linear-gradient(90deg, var(--bar-color) var(--bar, 0%), transparent var(--bar, 0%));
  border-radius: var(--radius-sm);
  counter-increment: rank;
  display: flex;
  gap: var(--space-8);
  padding: var(--space-4) var(--space-8);
}

.highlight li::before {
  color: var(--faint);
  content: counter(rank);
  font-family: var(--font-mono);
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
  width: 1.1rem;
}

.highlight li a {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.highlight li span {
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
}
</style>
