<template>
  <!-- A section whose title folds and unfolds its content, with an anchor
       copying the link to it when clicked. -->
  <section :id="id" class="collapsible-section">
    <h2 class="title is-4">
      <button
        type="button"
        class="collapsible-toggle"
        :aria-expanded="!collapsed"
        @click="emit('toggle')">
        <UiIcon :name="collapsed ? 'chevron-right' : 'chevron-down'" size="small" />
        <span>{{ title }}</span>
      </button>
      <span v-if="note" class="section-note">{{ note }}</span>
      <a
        class="section-link"
        :href="`#${id}`"
        :title="`Copy the link to ${title}`"
        :aria-label="`Copy the link to ${title}`"
        @click.prevent="share()">
        <UiIcon :name="copied ? 'check' : 'link-variant'" size="small" />
      </a>
    </h2>
    <div v-if="!collapsed">
      <slot />
    </div>
  </section>
</template>

<script setup lang="ts">
import { useShareLink } from "~/composables/useShareLink";

const props = defineProps<{
  id: string;
  title: string;
  collapsed: boolean;
  // A short precision next to the title, e.g. what the section covers.
  note?: string;
}>();
const emit = defineEmits(["toggle"]);

// Copies the current page, with its state, scrolled to this section. Like the
// share button of the navbar: shared on touch devices, copied elsewhere.
const { copied, share } = useShareLink({
  url: () => `${location.origin}${location.pathname}${location.search}#${props.id}`,
  title: () => `${props.title} - ${document.title}`,
});
</script>

<style scoped>
.collapsible-section {
  margin-top: var(--space-48);
  scroll-margin-top: 4.5rem;
}

.collapsible-toggle {
  align-items: center;
  background: none;
  border: none;
  color: inherit;
  cursor: pointer;
  display: inline-flex;
  font: inherit;
  gap: var(--space-8);
  padding: 0;
}

.collapsible-toggle:hover span {
  text-decoration: underline;
}

h2 {
  align-items: center;
  display: flex;
  gap: var(--space-4);
}

.section-note {
  background: var(--surface-sunken);
  border-radius: 999px;
  color: var(--ink-2);
  font-size: 0.75rem;
  font-weight: 600;
  margin-left: var(--space-8);
  padding: 0.15rem var(--space-8);
}

.section-link {
  align-items: center;
  background: none;
  border: none;
  border-radius: var(--radius);
  color: var(--muted);
  cursor: pointer;
  display: inline-flex;
  padding: var(--space-4);
}

.section-link:hover {
  background: var(--surface-sunken);
  color: var(--ink);
}
</style>
