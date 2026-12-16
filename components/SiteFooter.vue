<template>
  <footer class="site-footer">
    <span v-if="updated" :title="updated.toISOString()">
      Data updated {{ ago }} ({{ updated.toISOString().slice(0, 10) }})
    </span>
    <nav class="footer-links" aria-label="Footer">
      <NuxtLink to="/api">API</NuxtLink>
      <NuxtLink to="/repo-info">Tracked repos</NuxtLink>
      <NuxtLink to="/page-view">Page views</NuxtLink>
      <a href="https://github.com/ArthurSonzogni/CommitTracker">Source on GitHub</a>
    </nav>
  </footer>
</template>

<script setup lang="ts">
// The date of the data shown by the page: the last update of the data branch
// it comes from, written by pull-data.sh.
import { fetchJson } from "~/utils/fetchJson";

const BRANCHES: [RegExp, string][] = [
  [/^\/treemap/, "treemap"],
  [/^\/cve/, "cve"],
  [/^\/communities/, "community-map"],
  [/^\/fuzz-test/, "fuzz-test"],
  [/^\/accretion/, "accretion"],
];

const route = useRoute();
const dates = ref<Record<string, string>>({});
onMounted(async () => {
  try {
    dates.value = await fetchJson<Record<string, string>>("/data_updated.json", { cache: true });
  } catch {}
});

const updated = computed(() => {
  const branch = BRANCHES.find(([path]) => path.test(route.path))?.[1] ?? "data";
  const date = dates.value[branch];
  return date ? new Date(date) : null;
});

const ago = computed(() => {
  const days = Math.floor((Date.now() - updated.value!.getTime()) / 86400000);
  if (days <= 0) return "today";
  if (days == 1) return "yesterday";
  return `${days} days ago`;
});
</script>

<style scoped>
.site-footer {
  border-top: 1px solid var(--line);
  color: var(--muted);
  display: flex;
  flex-wrap: wrap;
  font-size: 0.8rem;
  gap: var(--space-8) var(--space-24);
  justify-content: space-between;
  margin-top: var(--space-32);
  padding: var(--space-24) var(--gutter);
}

.footer-links {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-8) var(--space-24);
}

.site-footer a {
  color: var(--muted);
}

.site-footer a:hover {
  color: var(--ink);
}
</style>
