<template>
  <div class="bar-chart-wrap">
    <ChartToolbar
      v-if="loaded"
      :has-svg="false"
      :has-csv="true"
      @export-csv="exportCsv"
    />
    <div class="line">
      <div class="left"><strong>{{timeLabel}}</strong></div>
      <div class="right"><strong>{{valueLabel}}</strong></div>
    </div>

    <!-- Placeholder bars, until the first data arrives. -->
    <div v-if="!loaded" class="bar-skeleton" aria-hidden="true">
      <div v-for="i in 12" :key="i" class="skeleton" :style="{ width: (20 + 6 * i) + '%' }" />
    </div>

    <div ref="histogram" class="histogram">
    </div>

    <div ref="tooltip" class="tooltip">
      <div class="tooltip-inner">Test</div>
      <div class="tooltip-arrow"></div>
    </div>
  </div>
</template>

<script setup lang="ts">

import type { PropType } from "vue";
import {easeBackOut} from "d3-ease";
import {easeCircleOut} from "d3-ease";
import {format} from "d3-format";
import {interpolate} from "d3-interpolate";
import {select} from "d3-selection";
import "d3-transition";
import { exportRowsAsCsv } from "~/utils/chartExport";

const props = defineProps({
  timeLabel: {
    type: String,
    default: "",
  },
  valueLabel: {
    type: String,
    default: "Commits",
  },
  data: {
    type: Array as PropType<any[]>
  },
  formatter: {
    type: Function,
    default: format(",d"),
  },
});

const tooltip = ref(null);
const histogram = ref(null);

const formatter_wrap = ref(null);
const loaded = ref(false);

const exportCsv = () => {
  if (!props.data?.length) return;
  const labels = Array.from(
    new Set(props.data.flatMap((row: any) => (row.values || []).map((v: any) => v.label))),
  );
  const headers = [props.timeLabel || "period", "total", ...labels];
  const rows = props.data.map((row: any) => {
    const byLabel = new Map<string, number>();
    let total = 0;
    for (const v of row.values || []) {
      byLabel.set(v.label, v.value);
      total += v.value;
    }
    return [row.label, total, ...labels.map((l) => byLabel.get(l) ?? 0)];
  });
  exportRowsAsCsv(headers, rows, "bar-chart");
};

const step = async () => {
  if (!props.data || !histogram.value || !formatter_wrap.value) {
    return;
  }
  if (props.data.length) {
    loaded.value = true;
  }
  formatter_wrap.value.formatter = props.formatter;
  const row_width = []
  for(const row of props.data) {
    let width = 0;
    for(const value of row.values) {
      width += value.value;
    }
    row_width.push(width);
  }

  let row_max_width = 0;
  for(const width of row_width) {
    row_max_width = Math.max(row_max_width, width);
  }

  let min_value = row_max_width;
  for(const row of props.data) {
    for(const value of row.values) {
      if (value.value> 0) {
        min_value = Math.min(min_value, value.value);
      }
    }
  }
  min_value = Math.max(min_value, 0.000001);

  const updateCenter = center => {
    center
      .transition()
      .duration(_d => 450)
      .ease(easeBackOut)
      .style("width", (_year, i) => (70 * row_width[i] / row_max_width) + "%")
  };

  const updateBox = repository => {
    repository
      .transition()
      .duration(450)
      .ease(easeCircleOut)
      .style("flex-grow", d => {
        if (d.value === 0) {
          return 0;
        }
        return Math.max(1.0, d.value / min_value)
      })
      .style("background-color", d => d.color)
  };

  const updateRight = async right => {
    right
      .transition()
      .duration(_d => 350)
      .textTween(function(this: any, _year, index) {
        const next = row_width[index];
        const previous = this._current;
        this._current = next;

        const formatter = formatter_wrap.value.formatter;
        if (previous === undefined) {
          return _t => formatter(next);
        }

        if (previous <= 1 && next >= 1) {
          return _t => formatter(next);
        }

        if (previous >= 1 && next <= 1) {
          return _t => formatter(next);
        }

        const interpolator = interpolate(
          previous,
          row_width[index],
        );
        return t => formatter(interpolator(t));
      })
  };

  select(histogram.value)
    .selectAll(".line")
    .data(props.data, (d: any) => d.label)
    .join(
      enter => {
        const div = enter.append("div");
        div.classed("line", true);
        div
          .style("filter", "blur(4px)")
          .style("height", "0px")
          .style("opacity", 0.3)
          .style("transform", "translate(-32px, 0)")

          .transition()
          .duration((_d,i) => 450 + 30*Math.sqrt(i))
          .ease(easeBackOut)
          .style("height", "24px")
          .style("transform", "translate(0px, 0)")
          .style("filter", "blur(0px)")

          .transition()
          .duration(_d => 450)
          .ease(easeBackOut)
          .style("filter", "none")
          .style("opacity", 1.0)
          .style("filter", "none")

        const left = div.append("div")
        left.classed("left", true)
        left.text(d => d.label);

        const center = div.append("div")
        center.classed("center", true);
        updateCenter(center);

        const right = div.append("div")
        right.classed("right", true)
        right.text(0)
        right.property("_current", _d => 0);
        updateRight(right);

        return div;
      },
      update => {
        const center = update.select(".center")
        updateCenter(center);
        const right = update.select(".right")
        updateRight(right);
        return update;
      },
      exit => {
        exit
          .transition()
          .duration((_d,_i) => 350)
          .delay((_d,i) => 500-30*Math.sqrt(i))
          .ease(easeCircleOut)
          .style("opacity", "0.2")
          .style("filter", "blur(3px)")
          .transition()
          .duration((_d,_i) => 150)
          .ease(easeCircleOut)
          .style("transform", "translate(64px, 0)")
          .style("height", "0px")
          .style("opacity", "0")
          .remove()
      }
    )
    .select(".center")
    .selectAll(".repository")
    .data((row: any) => row.values, (d: any) => d.label)
    .join(
      enter => {
        const repository = enter.append("div")
        repository
          .classed("repository", true)
          .style("flex-grow", 0);
        updateBox(repository);
        repository.on("mouseover", function(_event, d: any) {
          const box = select(this).node().getBoundingClientRect();
          const tooltip_inner = select(tooltip.value).select(".tooltip-inner");
          select(tooltip.value)
            .transition()
            .duration(200)
            .ease(easeCircleOut)
            .style("opacity", 1.0)
            .style("left", (box.left + box.width / 2) + "px")
            .style("top", (box.top) + "px")

          const formatter = formatter_wrap.value.formatter;
          tooltip_inner.text(d.label+ ": " + formatter(d.value));
        })
        return repository;
      },
      update => {
        updateBox(update);
        return update;
      },
      exit => {
        return exit
          .transition()
          .duration(450)
          .ease(easeCircleOut)
          .style("flex-grow", 0)
          .remove();
      },
    )
};

watch(() => props.data, step);

onMounted(() => {
  select(histogram.value).on("mouseout", () => {
    select(tooltip.value)
      .transition()
      .duration(600)
      .delay(1000)
      .style("opacity", 0)
  });
  formatter_wrap.value = {
    formatter: props.formatter,
  }
  step();
});


</script>

<style scoped>
.bar-skeleton {
  display: flex;
  flex-direction: column;
  gap: var(--space-8);
  padding: var(--space-8) 0;
}

.bar-skeleton .skeleton {
  height: 1.25rem;
}

.line,
.histogram :deep(.line) {
  display: flex;
  justify-content: flex-start;
  align-items: stretch;
  gap: var(--space-4);
  padding: 1px;
  overflow: hidden;
}

.bar-chart-wrap {
  position: relative;
}

.left,
.histogram :deep(.left) {
  text-align: right;
  width: 72px;
}

.histogram :deep(.center) {
  display: flex;
  justify-content: flex-start;
  align-items: stretch;
  border-radius: 5px;
  background: rgb(0, 128, 255);
  overflow: hidden;
  opacity: 0.3;
  border: 1px solid var(--line-strong);
}

.tooltip {
  position: fixed;
  color: white;
  text-align: center;
  border-radius: 6px;
  font-size: 12px;
  z-index: 10;
  transform: translate(-50%, -125%);
  opacity: 0;
  pointer-events: none;
}

.tooltip-inner {
  margin: 0;
  padding: var(--space-12);
  font-size: 1rem;
  background-color: var(--tooltip-bg, #333);
  color: var(--tooltip-ink, #fff);
  border-radius: 8px;
}

.tooltip-arrow {
  width: 0;
  height: 0;
  border-style: solid;
  margin: 0;
  padding: 0;
  border-width: 10px;
  border-color: var(--tooltip-bg, #333) transparent transparent transparent;
  transform: translateX(-50%);
  position: absolute;
  top: 98%;
  left: 50%;
  z-index: 9;
}

.histogram {
  margin-bottom: var(--space-16);
}
</style>

