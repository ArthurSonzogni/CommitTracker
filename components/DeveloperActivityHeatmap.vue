<template>
  <section class="developer-activity" aria-label="Activity">
    <div class="activity-header">
      <div class="activity-title-group">
        <h2 class="title">Activity</h2>
        <p v-if="!loading && selectedYear" class="activity-summary">
          {{ summaryText }}
        </p>
      </div>
      <UiSegmented
        v-model="mode"
        :options="modeOptions"
        aria-label="Activity type"
      />
    </div>

    <div v-if="loading" class="activity-loading">Loading activity…</div>

    <div v-else-if="years.length > 0 && selectedYear" class="activity-panel">
      <!-- Per-day GitHub-style calendar heatmap -->
      <div class="activity-block">
        <div class="block-head">
          <div class="block-heading">
            <h3 class="block-title">Per day</h3>
            <span class="block-year">{{ selectedYear }}</span>
          </div>
          <div class="heatmap-legend" aria-hidden="true">
            <span>Less</span>
            <span
              v-for="lvl in LEVELS"
              :key="lvl"
              class="legend-swatch"
              :class="`level-${lvl}`"
            />
            <span>More</span>
          </div>
        </div>

        <div class="svg-scroll">
          <svg
            class="heatmap-svg daily-svg"
            :viewBox="`0 0 ${SVG_WIDTH} ${DAILY_HEIGHT}`"
            :width="SVG_WIDTH"
            :height="DAILY_HEIGHT"
            role="img"
            :aria-label="`Daily activity in ${selectedYear}`"
            @mouseleave="hideTooltip"
          >
            <text
              v-for="m in dailyMonths"
              :key="m.month"
              class="axis-label month-label"
              x="0"
              :y="14"
              :style="{ transform: `translateX(${LEFT_PAD + m.week * STEP}px)` }"
            >
              {{ m.label }}
            </text>

            <text
              v-for="dayIdx in WEEKDAY_LABEL_INDICES"
              :key="dayIdx"
              class="axis-label"
              x="0"
              :y="DAILY_TOP + dayIdx * STEP + 11"
            >
              {{ WEEKDAYS[dayIdx] }}
            </text>

            <rect
              v-for="cell in dailyGrid.cells"
              :key="`${cell.week}-${cell.weekday}`"
              class="heat-cell day-cell"
              :class="`level-${cell.level}`"
              :style="{ '--col': cell.week }"
              :x="LEFT_PAD + cell.week * STEP"
              :y="DAILY_TOP + cell.weekday * STEP"
              :width="CELL"
              :height="CELL"
              rx="3"
              ry="3"
              @mouseenter="showDayTooltip($event, cell)"
              @mousemove="moveTooltip($event)"
            />
          </svg>
        </div>
      </div>

      <!-- Per-week multi-year heatmap -->
      <div class="activity-block activity-block-weekly">
        <div class="block-head">
          <div class="block-heading">
            <h3 class="block-title">Per week</h3>
            <span v-if="years.length > 1" class="block-hint">
              Click a year to view its daily grid
            </span>
          </div>
          <div class="heatmap-legend" aria-hidden="true">
            <span>Less</span>
            <span
              v-for="lvl in LEVELS"
              :key="lvl"
              class="legend-swatch"
              :class="`level-${lvl}`"
            />
            <span>More</span>
          </div>
        </div>

        <div class="svg-scroll">
          <svg
            class="heatmap-svg weekly-svg"
            :viewBox="`0 0 ${SVG_WIDTH} ${weeklyHeight}`"
            :width="SVG_WIDTH"
            :height="weeklyHeight"
            role="img"
            aria-label="Weekly activity by year"
            @mouseleave="hideTooltip"
          >
            <text
              v-for="m in weeklyMonths"
              :key="m.month"
              class="axis-label month-label"
              x="0"
              :y="14"
              :style="{ transform: `translateX(${LEFT_PAD + m.week * STEP}px)` }"
            >
              {{ m.label }}
            </text>

            <g
              v-for="(row, rowIdx) in weeklyData.rows"
              :key="row.year"
              class="week-year-row"
              :class="{ 'is-selected': row.year === selectedYear }"
              :transform="`translate(0, ${WEEKLY_TOP + rowIdx * WEEKLY_ROW_STEP})`"
              @click="selectYear(row.year)"
            >
              <rect
                class="year-row-bg"
                x="0"
                y="-2"
                :width="SVG_WIDTH"
                :height="CELL + 4"
                rx="4"
                ry="4"
              />
              <text
                class="year-label"
                x="2"
                :y="11"
              >
                {{ row.year }}
              </text>
              <rect
                v-for="cell in row.cells"
                :key="cell.week"
                class="heat-cell week-cell"
                :class="`level-${cell.level}`"
                :style="{ '--col': cell.week }"
                :x="LEFT_PAD + cell.week * STEP"
                y="0"
                :width="CELL"
                :height="CELL"
                rx="3"
                ry="3"
                @mouseenter="showWeekTooltip($event, cell)"
                @mousemove="moveTooltip($event)"
              />
            </g>
          </svg>
        </div>
      </div>
    </div>

    <div
      v-if="tooltip.visible"
      class="activity-tooltip"
      :style="{ left: `${tooltip.x}px`, top: `${tooltip.y}px` }"
      role="status"
      aria-live="polite"
    >
      <div class="tooltip-count">{{ tooltip.title }}</div>
      <div v-if="tooltip.breakdown" class="tooltip-breakdown">{{ tooltip.breakdown }}</div>
      <div class="tooltip-date">{{ tooltip.subtitle }}</div>
    </div>
  </section>
</template>

<script setup lang="ts">
import {
  WEEKDAYS,
  bucketCommitsByDay,
  buildDailyGrid,
  buildWeeklyRows,
  computeLevelThresholds,
  countForMode,
  monthLabelsForYear,
  type ActivityCommit,
  type ActivityMode,
  type DayCell,
  type WeekCell,
} from "~/utils/activityHeatmap";

const props = defineProps<{
  commits: ActivityCommit[];
  years: number[];
  loading?: boolean;
}>();

const mode = ref<ActivityMode>("both");
const modeOptions = {
  both: "Both",
  author: "Authored",
  review: "Reviewed",
};

const selectedYear = ref<number | null>(null);

watch(
  () => props.years,
  (yrs) => {
    if (yrs.length === 0) {
      selectedYear.value = null;
      return;
    }
    if (selectedYear.value === null || !yrs.includes(selectedYear.value)) {
      selectedYear.value = yrs[0]!;
    }
  },
  { immediate: true },
);

const selectYear = (year: number) => {
  selectedYear.value = year;
};

const LEVELS = [0, 1, 2, 3, 4] as const;
const WEEKDAY_LABEL_INDICES = [0, 1, 2, 3, 4, 5, 6] as const;

// Shared horizontal geometry so daily and weekly grids align column-for-column.
const LEFT_PAD = 42;
const CELL = 14;
const STEP = 17;
const MAX_WEEKS = 54;
const SVG_WIDTH = LEFT_PAD + MAX_WEEKS * STEP + 4;

const DAILY_TOP = 24;
const DAILY_HEIGHT = DAILY_TOP + 7 * STEP + 4;

const WEEKLY_TOP = 24;
const WEEKLY_ROW_STEP = 18;

const numberFmt = new Intl.NumberFormat("en");
const plural = (count: number, singular: string, pluralWord = `${singular}s`) =>
  `${numberFmt.format(count)} ${count === 1 ? singular : pluralWord}`;

const perYearBuckets = computed(() => bucketCommitsByDay(props.commits));

// Compute daily thresholds across all years so color intensity stays comparable
// when switching between years.
const dailyThresholds = computed(() => {
  const nonZero: number[] = [];
  for (const yearMap of perYearBuckets.value.values()) {
    for (const counts of yearMap.values()) {
      const v = countForMode(counts, mode.value);
      if (v > 0) nonZero.push(v);
    }
  }
  return computeLevelThresholds(nonZero);
});

const dailyGrid = computed(() => {
  const year = selectedYear.value;
  if (!year) return { cells: [], total: 0 };
  return buildDailyGrid(year, perYearBuckets.value, mode.value, dailyThresholds.value);
});

const dailyMonths = computed(() =>
  selectedYear.value ? monthLabelsForYear(selectedYear.value) : [],
);

const weeklyData = computed(() =>
  buildWeeklyRows(props.years, perYearBuckets.value, mode.value),
);

const weeklyMonths = computed(() =>
  monthLabelsForYear(selectedYear.value ?? props.years[0] ?? 2026),
);

const weeklyHeight = computed(
  () => WEEKLY_TOP + Math.max(1, props.years.length) * WEEKLY_ROW_STEP + 4,
);

const countLabel = (total: number) => {
  if (mode.value === "author") return plural(total, "authored commit");
  if (mode.value === "review") return plural(total, "review");
  return plural(total, "contribution");
};

const summaryText = computed(() => {
  if (!selectedYear.value) return "";
  return `${countLabel(dailyGrid.value.total)} in ${selectedYear.value}`;
});

const tooltip = reactive({
  visible: false,
  x: 0,
  y: 0,
  title: "",
  breakdown: "",
  subtitle: "",
});

const formatBreakdown = (author: number, review: number) => {
  if (mode.value !== "both" || author + review === 0) return "";
  return `${plural(author, "commit")} · ${plural(review, "review")}`;
};

const updateTooltipPosition = (event: MouseEvent) => {
  const pad = 14;
  const maxX = typeof window !== "undefined" ? window.innerWidth - 220 : event.clientX;
  tooltip.x = Math.min(Math.max(8, event.clientX + pad), Math.max(8, maxX));
  tooltip.y = Math.max(8, event.clientY - 64);
};

const showDayTooltip = (event: MouseEvent, cell: DayCell) => {
  tooltip.title = cell.total === 0 ? "No activity" : countLabel(cell.total);
  tooltip.breakdown = formatBreakdown(cell.author, cell.review);
  tooltip.subtitle = cell.dateStr;
  tooltip.visible = true;
  updateTooltipPosition(event);
};

const showWeekTooltip = (event: MouseEvent, cell: WeekCell) => {
  tooltip.title = cell.total === 0 ? "No activity" : countLabel(cell.total);
  tooltip.breakdown = formatBreakdown(cell.author, cell.review);
  const range =
    cell.startLabel === cell.endLabel
      ? `${cell.startLabel}, ${cell.year}`
      : `${cell.startLabel} – ${cell.endLabel}, ${cell.year}`;
  tooltip.subtitle = `Week ${cell.week + 1} · ${range}`;
  tooltip.visible = true;
  updateTooltipPosition(event);
};

const moveTooltip = (event: MouseEvent) => {
  if (!tooltip.visible) return;
  updateTooltipPosition(event);
};

const hideTooltip = () => {
  tooltip.visible = false;
};
</script>

<style scoped>
.developer-activity {
  margin-bottom: var(--space-48);
}

.activity-header {
  align-items: flex-end;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-12) var(--space-24);
  justify-content: space-between;
  margin-bottom: var(--space-16);
}

.activity-title-group .title {
  margin-bottom: 0.15rem;
}

.activity-summary {
  color: var(--muted);
  font-size: 0.88rem;
  font-variant-numeric: tabular-nums;
  margin: 0;
}

.activity-loading {
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  color: var(--muted);
  padding: var(--space-24);
}

.activity-panel {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  display: flex;
  flex-direction: column;
  gap: var(--space-24);
  padding: var(--space-16) var(--space-24);
}

.activity-block-weekly {
  border-top: 1px solid var(--line);
  padding-top: var(--space-16);
}

.block-head {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-8) var(--space-16);
  justify-content: space-between;
  margin-bottom: var(--space-8);
}

.block-heading {
  align-items: baseline;
  display: flex;
  gap: var(--space-8);
}

.block-title {
  color: var(--ink);
  font-size: 0.85rem;
  font-weight: 600;
  margin: 0;
}

.block-year {
  color: var(--accent-ink);
  font-family: var(--font-mono);
  font-size: 0.82rem;
  font-weight: 600;
}

.block-hint {
  color: var(--faint);
  font-size: 0.78rem;
}

.heatmap-legend {
  align-items: center;
  color: var(--muted);
  display: flex;
  font-size: 0.75rem;
  gap: var(--space-4);
}

.legend-swatch {
  border: 1px solid color-mix(in srgb, var(--ink) 8%, transparent);
  border-radius: 3px;
  display: inline-block;
  height: 11px;
  width: 11px;
}

.svg-scroll {
  overflow-x: auto;
}

.heatmap-svg {
  display: block;
  height: auto;
  min-width: 720px;
  width: 100%;
}

.axis-label {
  fill: var(--muted);
  font-size: 11px;
  user-select: none;
}

.month-label {
  transition: transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
}

.year-label {
  fill: var(--muted);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
  transition: fill 180ms ease;
  user-select: none;
}

.week-year-row {
  cursor: pointer;
}

.year-row-bg {
  fill: transparent;
  transition: fill 180ms ease;
}

.week-year-row:hover .year-row-bg {
  fill: color-mix(in srgb, var(--ink) 4%, transparent);
}

.week-year-row.is-selected .year-row-bg {
  fill: color-mix(in srgb, var(--accent) 8%, transparent);
}

.week-year-row.is-selected .year-label {
  fill: var(--accent-ink);
  font-weight: 700;
}

.heat-cell {
  stroke: color-mix(in srgb, var(--ink) 6%, transparent);
  stroke-width: 0.75;
  transform-box: fill-box;
  transform-origin: center;
  animation: cell-pop 320ms cubic-bezier(0.22, 1, 0.36, 1) backwards;
  animation-delay: calc(var(--col, 0) * 5ms);
  transition:
    fill 260ms ease calc(var(--col, 0) * 3ms),
    transform 120ms ease,
    stroke 80ms ease;
}

.heat-cell:hover {
  stroke: var(--ink);
  stroke-width: 1.5;
  transform: scale(1.18);
}

@keyframes cell-pop {
  from {
    opacity: 0;
    transform: scale(0.6);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes tooltip-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* 5-level GitHub-style intensity ramp, theme-aware via CSS custom properties. */
.level-0 {
  fill: var(--surface-sunken);
  background-color: var(--surface-sunken);
}

.level-1 {
  fill: color-mix(in srgb, var(--heat-high) 26%, var(--surface-sunken));
  background-color: color-mix(in srgb, var(--heat-high) 26%, var(--surface-sunken));
}

.level-2 {
  fill: color-mix(in srgb, var(--heat-high) 50%, var(--surface-sunken));
  background-color: color-mix(in srgb, var(--heat-high) 50%, var(--surface-sunken));
}

.level-3 {
  fill: color-mix(in srgb, var(--heat-high) 75%, var(--surface-sunken));
  background-color: color-mix(in srgb, var(--heat-high) 75%, var(--surface-sunken));
}

.level-4 {
  fill: var(--heat-high);
  background-color: var(--heat-high);
}

.activity-tooltip {
  animation: tooltip-in 120ms ease-out;
  background: var(--tooltip-bg);
  border-radius: var(--radius);
  box-shadow: var(--shadow-lg);
  color: var(--tooltip-ink);
  font-size: 0.78rem;
  line-height: 1.35;
  padding: var(--space-8) var(--space-12);
  pointer-events: none;
  position: fixed;
  white-space: nowrap;
  z-index: 60;
}

@media (prefers-reduced-motion: reduce) {
  .heat-cell,
  .month-label,
  .year-row-bg,
  .year-label,
  .activity-tooltip {
    animation: none;
    transition: none;
  }

  .heat-cell:hover {
    transform: none;
  }
}

.tooltip-count {
  font-weight: 650;
}

.tooltip-breakdown {
  font-size: 0.73rem;
  opacity: 0.85;
}

.tooltip-date {
  font-size: 0.72rem;
  opacity: 0.72;
}
</style>
