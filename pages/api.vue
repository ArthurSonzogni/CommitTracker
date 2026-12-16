<template>
  <div>
    <section class="section">
      <div class="container content">
        <h1 class="title">API</h1>
        <p>
          This is a static server. All the responses are static JSON files. They
          are refreshed every week by a bot running on Github actions.
        </p>

        <p>
          Those responses are giving informations about the emails, usernames
          and organizations of the contributors.
        </p>

        <h2>
          Endpoints
        </h2>

        <ul>
          <li> <a href="/data/repositories.json">
              <code>/data/repositories.json</code>
            </a>: The list of repositories that we want to track.
          </li>

          <li> <a href="/data/repositories_stats.json">
              <code>/data/repositories_stats.json</code>
            </a>: Global statistics for each repository (commits, contributors, top organizations).
          </li>

          <li>
            <ul>
              <li>
                <a href="/data/chromium/emails.json">
                  <code>/data/${repo}/emails.json</code>
                </a>
              </li>

              <li>
                <a href="/data/chromium/emails/arthursonzogni@chromium.org.json">
                  <code>/data/${repo}/emails/${email}.json</code>
                </a>
              </li>
            </ul>
          </li>

          <li>
            <ul>
              <li> <a href="/data/chromium/usernames.json">
                  <code>/data/${repo}/usernames.json</code>
                </a>
              </li>

              <li> <a href="/data/chromium/usernames/arthursonzogni.json">
                  <code>/data/${repo}/usernames/${username}.json</code>
                </a>
              </li>

              <li>
                <a href="/data/chromium/usernames_summary_commit_yearly_author.json">
                  <code>/data/${repo}/usernames_summary_${metric}_${user_group_by}_${user_side}.json</code>
                </a>
              </li>
            </ul>
          </li>

          <li>
            <ul>

              <li>
                <a href="/data/chromium/organizations.json">
                  <code>/data/${repo}/organizations.json</code>
                </a>
              </li>

              <li>
                <a href="/data/chromium/organizations_summary_commit_yearly_author.json">
                  <code>/data/${repo}/organizations_summary_commit_${group_by}_{side}.json</code>
                </a>
              </li>

              <li>
                <a href="/data/chromium/organizations_summary_contributor_yearly_author.json">
                  <code>/data/${repo}/organizations_summary_contributor_${group_by}_{side}.json</code>
                </a>
              </li>

            </ul>
          </li>
        </ul>

        <h2>Other Data Files</h2>
        <ul>
          <li>
            <a href="/cve/data.json"><code>/cve/data.json</code></a>:
            Aggregated CVE data for all tracked repositories.
          </li>
          <li>
            <a href="/fuzz-test/data.json"><code>/fuzz-test/data.json</code></a>:
            Fuzzing data for the tracked repositories.
          </li>
          <li>
            <a href="/community-map/chromium_forever.svg"><code>/community-map/${repo}_${time_range}.svg</code></a>:
            SVG visualizations of the developer community structure.
          </li>
        </ul>

        <h2>Params</h2>
        <ul>
          <li>
            <code>repo</code> is one of:
            <span class="tags" style="display: inline-flex; flex-wrap: wrap; gap: var(--space-8); vertical-align: middle; margin-left: var(--space-8);">
              <span class="tag" v-for="repo in sortedRepos" :key="repo">{{ repo }}</span>
            </span>
          </li>
          <li>
            <code>email</code> is an email address.
          </li>
          <li>
            <code>username</code> is a contributor username.
          </li>
          <li>
            <code>metric</code> (usernames) is one of:
            <span class="tag">commit</span> <span class="tag">lines</span> <span class="tag">added_lines</span> <span class="tag">deleted_lines</span>
          </li>
          <li>
            <code>user_group_by</code> is one of:
            <span class="tag">yearly</span> <span class="tag">monthly</span>
          </li>
          <li>
            <code>user_side</code> is one of:
            <span class="tag">author</span> <span class="tag">review</span>
          </li>
          <li>
            <code>group_by</code> (organizations) is one of:
            <span class="tag">forever</span> <span class="tag">decennial</span> <span class="tag">yearly</span> <span class="tag">quarterly</span> <span class="tag">monthly</span>
          </li>
          <li>
            <code>side</code> (organizations) is one of:
            <span class="tag">author</span> <span class="tag">review</span> <span class="tag">both</span>
          </li>
          <li>
            <code>time_range</code> is one of:
            <span class="tag">1m</span> <span class="tag">3m</span> <span class="tag">6m</span> <span class="tag">1y</span> <span class="tag">forever</span> ...
          </li>
        </ul>

        <h2>Guarantees</h2>
        <p>
          There are no guarantees about how long the API will stay in the
          current shape. Please let me know when you start relying on it, so
          that I can consider not to change it anymore, or to provide a better
          service.
        </p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import repositories_raw from '~/utils/repositories'

const sortedRepos = computed(() => {
  return repositories_raw.map(r => r.dirname).sort((a, b) => a.localeCompare(b));
});
</script>

<style scoped>
/* Let long URLs wrap on narrow screens. */
code {
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>
