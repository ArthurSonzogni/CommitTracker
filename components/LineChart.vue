<template>
  <div class="container" ref="container" align="center">
    <!-- Placeholder, until the first data arrives. -->
    <div v-if="!loaded" class="skeleton line-skeleton" aria-hidden="true" />
    <ChartToolbar
      v-if="loaded"
      @export-png="exportSvgAsPng(svgEl, 'chart')"
      @export-svg="exportSvgAsSvg(svgEl, 'chart')"
      @export-csv="exportCsv"
    />
    <svg ref="svgEl">
      <g ref="content">
        <g ref="milestonesGroup" />
        <g ref="endLabelsGroup" />
        <g ref="directLabelsGroup" />
        <g ref="tooltip" />
        <g ref="legend" />
      </g>
      <g ref="xAxis" />
      <g ref="releaseAxis" />
      <g ref="yAxis" />
    </svg>
  </div>
</template>

<script setup lang="ts">

import {axisBottom, axisLeft} from "d3-axis";
import {extent, max} from "d3-array";
import {scaleTime, scaleLinear} from "d3-scale";
import {select} from "d3-selection";
import {line} from "d3-shape";
import {interpolatePath} from "d3-interpolate-path";
import {pointer} from "d3-selection";
import {bisector} from "d3-array";
import "d3-transition";
import {curveMonotoneX} from "d3-shape"
import {curveLinear} from "d3-shape"
import { chromeReleases } from "~/utils/chrome-releases";
import { exportRowsAsCsv, exportSvgAsPng, exportSvgAsSvg } from "~/utils/chartExport";
import { seriesTextColor } from "~/utils/palette";

const { $color } = useNuxtApp();

const container = ref<HTMLElement | null>(null);
const svgEl = ref<SVGSVGElement | null>(null);
const hiddenSeries = ref<Set<string>>(new Set());
const hoveredLabel = ref<string | null>(null);
const xAxis = ref<SVGGElement | null>(null);
const yAxis = ref<SVGGElement | null>(null);
const content = ref<SVGGElement | null>(null);
const tooltip = ref<SVGGElement | null>(null);
const legend = ref<SVGGElement | null>(null);
const milestonesGroup = ref<SVGGElement | null>(null);
const endLabelsGroup = ref<SVGGElement | null>(null);
const directLabelsGroup = ref<SVGGElement | null>(null);
const releaseAxis = ref<SVGGElement | null>(null);

interface Point {
  x: Date;
  y: number | null; // null leaves a gap in the line.
}

interface Data {
  label: string;
  extra_label?: string;
  color?: string;
  dashed?: boolean;
  strokeWidth?: number;
  endLabel?: string;
  values: Array<Point>;
}

const props = defineProps({
  data: { type: Array },
  formatter: {
    type: Function,
    default: null,
  },
  // Hand-picked events explaining the inflection points:
  // { date, label, color?, anchor?: 'start' | 'end', pill?: boolean, yRatio?: number }.
  milestones: { type: Array, default: () => [] },
  animate: { type: Boolean, default: true },
  // Name each line at its end, so the lines can be told apart without color.
  // Only with 2+ lines, on a wide enough chart, and when they fit vertically.
  directLabels: { type: Boolean, default: true },
});

// Direct labels: at most this many characters, and only on charts wide enough.
const DIRECT_LABEL_CHARS = 18;
const DIRECT_LABEL_MIN_WIDTH = 560;
const DIRECT_LABEL_GAP = 13;
// The chart toolbar (PNG, SVG, CSV) covers the top right: labels start below it.
const DIRECT_LABEL_TOP = 30;
const directLabelText = (label: string) =>
  label.length > DIRECT_LABEL_CHARS ? label.slice(0, DIRECT_LABEL_CHARS - 1) + "…" : label;
const formatValue = d => props.formatter ? props.formatter(d) : "" + d;
const milestoneWidthCache = new Map<string, number>();

const visibleSeries = computed<Data[]>(() => {
  if (!props.data || props.data.length === 0) return [];
  const list = props.data as Data[];
  const visible = list.filter((s) => !hiddenSeries.value.has(s.label));
  return visible.length ? visible : list;
});

const dateExtent = computed(() => {
  const list = visibleSeries.value;
  if (list.length === 0) return [new Date(), new Date()];
  const allValues = list.map(e => e.values).flat();
  if (allValues.length === 0) return [new Date(), new Date()];
  return extent(allValues.map(d => d.x));
});
const patchExtent = computed(() => {
  const list = visibleSeries.value;
  if (list.length === 0) return [0, 0];
  const allValues = list.map(e => e.values).flat();
  if (allValues.length === 0) return [0, 0];
  return [0, max(allValues.map(d => d.y))];
});

const exportCsv = () => {
  const list = visibleSeries.value;
  if (!list.length) return;
  const dateMap = new Map<string, Record<string, number | null>>();
  for (const s of list) {
    for (const pt of s.values) {
      const key = pt.x instanceof Date ? pt.x.toISOString().slice(0, 10) : String(pt.x);
      let row = dateMap.get(key);
      if (!row) {
        row = {};
        dateMap.set(key, row);
      }
      row[s.label] = pt.y;
    }
  }
  const dates = Array.from(dateMap.keys()).sort();
  const headers = ["date", ...list.map((s) => s.label)];
  const rows = dates.map((d) => [d, ...list.map((s) => dateMap.get(d)?.[s.label] ?? "")]);
  exportRowsAsCsv(headers, rows, "line-chart");
};

const applyHoverHighlight = () => {
  if (!content.value) return;
  const target = hoveredLabel.value;
  select(content.value)
    .selectAll<SVGPathElement, Data>(".line")
    .style("opacity", (d) => {
      if (hiddenSeries.value.has(d.label)) return 0;
      if (!target) return 1;
      return d.label === target ? 1 : 0.15;
    })
    .attr("stroke-width", (d) => {
      const base = d.strokeWidth || (d.dashed ? 2 : 1.75);
      return target && d.label === target ? base + 0.9 : base;
    });
};

const toggleSeries = (label: string) => {
  const list = (props.data as Data[]) || [];
  if (list.length <= 1) return;
  const next = new Set(hiddenSeries.value);
  if (next.has(label)) {
    next.delete(label);
  } else if (next.size < list.length - 1) {
    next.add(label);
  } else {
    next.clear();
  }
  hiddenSeries.value = next;
  render();
};

const isolateSeries = (label: string) => {
  const list = (props.data as Data[]) || [];
  if (list.length <= 1) return;
  const allOthersHidden = list.every((s) => s.label === label || hiddenSeries.value.has(s.label));
  if (allOthersHidden) {
    hiddenSeries.value = new Set();
  } else {
    hiddenSeries.value = new Set(list.filter((s) => s.label !== label).map((s) => s.label));
  }
  render();
};

const render = () => {
  if (!props.data || props.data.length === 0) return;
  const seriesList = props.data as Data[];
  const activeSeriesList = seriesList.filter((s) => !hiddenSeries.value.has(s.label));
  const margin = {
    top: 10,
    right: 32,
    bottom: 44,
    left: 60,
  };

  const width = lastWidth || container.value?.clientWidth || 0;
  const height = lastHeight || container.value?.clientHeight || 0;
  const showDirectLabels = props.directLabels
    && activeSeriesList.length >= 2
    && width >= DIRECT_LABEL_MIN_WIDTH
    && activeSeriesList.length * DIRECT_LABEL_GAP <= height - margin.top - margin.bottom - DIRECT_LABEL_TOP;
  if (showDirectLabels) {
    // Room on the right for the longest name (11px semibold, ~6.6px a letter).
    const longest = max(activeSeriesList, d => directLabelText(d.label).length) ?? 0;
    margin.right = Math.max(margin.right, 12 + Math.ceil(longest * 6.6));
  }
  const innerWidth = Math.max(0, width - margin.left - margin.right);
  const innerHeight = Math.max(0, height - margin.top - margin.bottom);

  select(content.value)
    .attr("transform", `translate(${margin.left}, ${margin.top})`);
  select(xAxis.value)
    .attr("transform", `translate(${margin.left}, ${margin.top + innerHeight})`);
  select(yAxis.value)
    .attr("transform", `translate(${margin.left}, ${margin.top})`);

  const x = scaleTime()
    .range([0, innerWidth])
    .domain(dateExtent.value as [Date, Date]);

  const y = scaleLinear()
    .range([innerHeight, 0])
    .domain(patchExtent.value as [number, number]);

  const bottomAxis = axisBottom(x).ticks(7);
  const leftAxis = axisLeft(y);
  if (props.formatter) leftAxis.tickFormat((d) => props.formatter!(Number(d)));

  if (props.animate) {
    select(xAxis.value)
      .transition()
      .duration(500)
      .call(bottomAxis);
    select(yAxis.value)
      .transition()
      .duration(500)
      .call(leftAxis);
  } else {
    select(xAxis.value).interrupt().call(bottomAxis);
    select(yAxis.value).interrupt().call(leftAxis);
  }

  // Chrome releases, every 10 milestones, under the years. Labels without
  // room are skipped.
  let lastLabel = -Infinity;
  const releases = chromeReleases
    .filter(release => release.milestone % 10 == 0)
    .map(release => ({ ...release, x: x(release.date) }))
    .filter(release => {
      if (release.x < 0 || release.x > innerWidth || release.x - lastLabel < 40) {
        return false;
      }
      lastLabel = release.x;
      return true;
    });
  select(releaseAxis.value)
    .attr("transform", `translate(${margin.left}, ${margin.top + innerHeight + 34})`)
    .selectAll<SVGTextElement, typeof releases[number]>("text")
    .data(releases, release => release.milestone)
    .join("text")
    .attr("x", release => release.x)
    .attr("text-anchor", "middle")
    .attr("font-size", "10px")
    .style("fill", "var(--faint)")
    .text(release => `M${release.milestone}`);

  // The milestones: a dashed line, labeled near the bottom (or at yRatio for
  // callout pills), in lanes avoiding overlaps.
  interface MilestoneInput {
    date: string | Date;
    label: string;
    color?: string;
    pill?: boolean;
    anchor?: "start" | "end";
    yRatio?: number;
  }
  interface PlacedMilestone extends MilestoneInput {
    x: number;
  }
  const milestones: PlacedMilestone[] = (props.milestones as MilestoneInput[])
    .map(m => ({ ...m, x: x(new Date(m.date)) }))
    .filter(m => m.x >= 0 && m.x <= innerWidth);
  select(milestonesGroup.value)
    .selectAll<SVGGElement, PlacedMilestone>(".milestone")
    .data(milestones, m => `${m.date}:${m.label}`)
    .join(enter => {
      const group = enter.append("g").attr("class", "milestone");
      group.append("line");
      group.append("rect").attr("class", "milestone-pill");
      group.append("text").attr("font-size", "11px");
      return group;
    })
    .call(group => {
      group.select<SVGLineElement>("line")
        .attr("x1", m => m.x)
        .attr("x2", m => m.x)
        .attr("y1", 0)
        .attr("y2", innerHeight)
        .style("stroke", m => m.color || "var(--faint)")
        .attr("stroke-width", m => m.pill ? 1.75 : (m.color ? 1.3 : 1))
        .attr("stroke-dasharray", m => m.pill ? "5 3" : "3 3");

      const texts = group.select<SVGTextElement>("text")
        .text(m => m.label)
        .attr("font-style", m => m.pill ? "normal" : "italic")
        .attr("font-weight", m => m.pill ? "650" : (m.color ? "560" : "normal"))
        .style("fill", m => m.color || "var(--muted)");

      const widths = texts.nodes().map((node, i) => {
        const key = `${milestones[i].pill ? "P:" : ""}${milestones[i].label}`;
        let w = milestoneWidthCache.get(key);
        if (w === undefined || w === 0) {
          w = node?.getComputedTextLength() || milestones[i].label.length * 6.2;
          milestoneWidthCache.set(key, w);
        }
        return w;
      });

      const placement = labelLanes(milestones.map((m, i) => ({
        x: m.x,
        width: widths[i] + (m.pill ? 12 : 0),
        preferredAnchor: m.anchor,
      })), innerWidth, 5);

      const textPos = milestones.map((m, i) => {
        const anchor = m.anchor || placement[i].anchor;
        const pad = m.pill ? 9 : 4;
        const tx = anchor === "start" ? m.x + pad : m.x - pad;
        const ty = typeof m.yRatio === "number"
          ? Math.max(18, Math.min(innerHeight - 10, Math.round(innerHeight * m.yRatio)))
          : innerHeight - 6 - placement[i].lane * 15;
        return { anchor, tx, ty, w: widths[i] };
      });

      texts
        .attr("text-anchor", (_, i) => textPos[i].anchor)
        .attr("x", (_, i) => textPos[i].tx)
        .attr("y", (_, i) => textPos[i].ty);

      group.select<SVGRectElement>("rect.milestone-pill")
        .attr("display", m => m.pill ? null : "none")
        .attr("x", (_, i) => textPos[i].anchor === "start" ? textPos[i].tx - 5 : textPos[i].tx - textPos[i].w - 5)
        .attr("y", (_, i) => textPos[i].ty - 12)
        .attr("width", (_, i) => textPos[i].w + 10)
        .attr("height", 17)
        .attr("rx", 4)
        .style("fill", "var(--surface)")
        .style("stroke", m => m.color || "var(--line-strong)")
        .attr("stroke-width", 1)
        .attr("opacity", 0.96);
    });

  const max_curve_length = seriesList.reduce((acc, d) => Math.max(acc, d.values.length), 0);

  const defined = (d: Point) => d.y !== null;
  const smoothLine = line<Point>()
    .defined(defined)
    .x(d => x(d.x))
    .y(d => y(d.y))
    .curve(max_curve_length < 400 ? curveMonotoneX : curveLinear);
  const straightLine = line<Point>()
    .defined(defined)
    .x(d => x(d.x))
    .y(d => y(d.y))
    .curve(curveLinear);
  const pathFor = (d: Data) => d.dashed ? straightLine(d.values) : smoothLine(d.values);
  const strokeWidthFor = (d: Data) => d.strokeWidth || (d.dashed ? 2 : 1.75);
  const colorFor = (d: { label: string; color?: string }) => d.color || $color(d.label);

  const valueZero = line<Point>()
    .defined(defined)
    .x(d => x(d.x))
    .y(() => y(0));

  select(container.value)
    .on("pointerenter pointermove", event => {
      const bisectDate = bisector((d: Point) => d.x).left;
      const date = x.invert(pointer(event)[0] - margin.left);

      const references = activeSeriesList
        .map(d => {
          const i = bisectDate(d.values, date);
          if (i <= 0 || i >= d.values.length || d.values[i].y === null) {
            return null;
          }
          return {
            label: d.label,
            color: d.color,
            x: d.values[i].x,
            y: d.values[i].y,
          };
        })
        .filter((d): d is NonNullable<typeof d> => d !== null);

      select(tooltip.value)
        .selectAll<SVGGElement, typeof references[number]>(".tooltipData")
        .data(references, reference => reference.label)
        .join(
          enter => {
            const group = enter
              .append("g")
              .attr("class", "tooltipData")
              .attr("transform", d => `translate(${x(d.x)}, ${y(d.y)})`);

            group
              .attr("opacity", 0)
              .transition()
              .duration(300)
              .attr("opacity", 1);

            group
              .append("text")
              .attr("font-size", "12px")
              .attr("font-weight", "bold")
              .attr("x", d => x(d.x) < 140 ? 6 : -6)
              .attr("y", -6)
              .attr("text-anchor", d => x(d.x) < 140 ? "start" : "end")
              .attr("alignment-baseline", "bottom")
              .style("fill", d => seriesTextColor(colorFor(d)))
              .text(d => d.label + ":  " + formatValue(d.y));

            group.append("circle")
              .attr("r", 3.2)
              .style("fill", d => colorFor(d));
            return group;
          },

          update => {
            update
              .attr("transform", d => `translate(${x(d.x)}, ${y(d.y)})`);
            update
              .select("text")
              .attr("x", d => x(d.x) < 140 ? 6 : -6)
              .attr("text-anchor", d => x(d.x) < 140 ? "start" : "end")
              .style("fill", d => seriesTextColor(colorFor(d)))
              .text(d => d.label + ":  " + formatValue(d.y));
            update
              .select("circle")
              .style("fill", d => colorFor(d));
            return update;
          },
          exit => exit
            .attr("opacity", 1)
            .transition()
            .duration(200)
            .attr("opacity", 0)
            .remove()
        );
    })
    .on("pointerleave", event => {
      // On touch screens, keep the tooltip of the last tap.
      if (event.pointerType === "touch") {
        return;
      }
      select(tooltip.value)
        .selectAll(".tooltipData")
        .transition()
        .duration(500)
        .attr("opacity", 0)
        .remove();
    });

  select(content.value)
    .selectAll(".line")
    .data(activeSeriesList, d => (d as Data).label)
    .join(
      enter => {
        const path = enter
          .insert("path", ":first-child")
          .attr("class", "line")
          .attr("fill", "none")
          .style("stroke", d => colorFor(d))
          .attr("stroke-dasharray", d => d.dashed ? "6 4" : null);
        if (!props.animate) {
          path
            .attr("stroke-width", d => strokeWidthFor(d))
            .attr("d", d => pathFor(d));
          return path;
        }
        path
          .attr("stroke-width", 0)
          .attr("d", d => valueZero(d.values))
          .transition()
          .duration(500)
          .attr("d", d => pathFor(d))
          .attr("stroke-width", d => strokeWidthFor(d));
        return path;
      },

      update => {
        update
          .style("stroke", d => colorFor(d))
          .attr("stroke-dasharray", d => d.dashed ? "6 4" : null);
        if (!props.animate) {
          return update
            .interrupt()
            .attr("stroke-width", d => strokeWidthFor(d))
            .attr("d", d => pathFor(d));
        }
        return update
          .transition()
          .duration(500)
          .attr("stroke-width", d => strokeWidthFor(d))
          .attrTween('d', function (d) {
            const previous = select(this).attr('d');
            const current = pathFor(d) || "";
            return interpolatePath(previous, current);
          });
      },

      exit => props.animate
        ? exit
          .transition()
          .duration(500)
          .attr("d", (d: Data) => valueZero(d.values))
          .remove()
        : exit.remove()
    );

  // Optional end-of-line callout pills (e.g. projected 0-crossing ETA on dashed trend lines).
  const endLabeled = seriesList
    .filter(d => d.endLabel && d.values.length > 0)
    .map(d => {
      const lastPt = d.values[d.values.length - 1];
      return {
        key: d.label,
        text: d.endLabel!,
        color: colorFor(d),
        px: x(lastPt.x),
        py: y(lastPt.y),
      };
    });

  select(endLabelsGroup.value)
    .selectAll(".end-callout")
    .data(endLabeled, (d: any) => d.key)
    .join(enter => {
      const g = enter.append("g").attr("class", "end-callout");
      g.append("circle").attr("r", 3.5);
      g.append("rect").attr("rx", 4);
      g.append("text")
        .attr("font-size", "11px")
        .attr("font-weight", "650");
      return g;
    })
    .call(g => {
      g.select("circle")
        .attr("cx", d => d.px)
        .attr("cy", d => d.py)
        .style("fill", d => d.color);

      const texts = g.select("text")
        .text(d => d.text)
        .style("fill", d => seriesTextColor(d.color));

      const boxPos = endLabeled.map((d, i) => {
        const node = texts.nodes()[i] as SVGTextElement | undefined;
        const w = (node && node.getComputedTextLength()) || d.text.length * 6.4;
        const anchorEnd = d.px > innerWidth * 0.45;
        const tx = anchorEnd ? d.px - 8 : d.px + 8;
        const ty = Math.min(innerHeight - 10, Math.max(16, d.py - 8));
        return { anchor: anchorEnd ? "end" : "start", tx, ty, w };
      });

      texts
        .attr("text-anchor", (_, i) => boxPos[i].anchor)
        .attr("x", (_, i) => boxPos[i].tx)
        .attr("y", (_, i) => boxPos[i].ty);

      g.select("rect")
        .attr("x", (_, i) => boxPos[i].anchor === "end" ? boxPos[i].tx - boxPos[i].w - 5 : boxPos[i].tx - 5)
        .attr("y", (_, i) => boxPos[i].ty - 12)
        .attr("width", (_, i) => boxPos[i].w + 10)
        .attr("height", 17)
        .style("fill", "var(--surface)")
        .style("stroke", d => d.color)
        .attr("stroke-width", 1)
        .attr("opacity", 0.96);
    });

  // Direct labels, pushed apart vertically so that they never overlap.
  const direct = showDirectLabels
    ? activeSeriesList
      .map(d => {
        const last = [...d.values].reverse().find(defined);
        return last && { key: d.label, text: directLabelText(d.label), color: colorFor(d), px: x(last.x), py: y(last.y as number) };
      })
      .filter((d): d is NonNullable<typeof d> => !!d)
      .sort((a, b) => a.py - b.py)
      .map(d => ({ ...d, ty: Math.max(d.py, DIRECT_LABEL_TOP) }))
    : [];
  for (let i = 1; i < direct.length; i++) {
    direct[i].ty = Math.max(direct[i].ty, direct[i - 1].ty + DIRECT_LABEL_GAP);
  }
  for (let i = direct.length - 1; i >= 0; i--) {
    const limit = i === direct.length - 1 ? innerHeight : direct[i + 1].ty - DIRECT_LABEL_GAP;
    direct[i].ty = Math.min(direct[i].ty, limit);
  }

  select(directLabelsGroup.value)
    .selectAll<SVGGElement, (typeof direct)[number]>(".direct-label")
    .data(direct, d => d.key)
    .join(enter => {
      const g = enter.append("g").attr("class", "direct-label");
      g.append("path").attr("fill", "none").attr("stroke-width", 1);
      g.append("text").attr("font-size", "11px").attr("font-weight", "600");
      return g;
    })
    .call(g => {
      g.select("path")
        .attr("d", d => `M${d.px + 2},${d.py}L${innerWidth + 4},${d.ty}`)
        .style("stroke", d => d.color)
        .attr("opacity", 0.6);
      g.select("text")
        .attr("x", innerWidth + 6)
        .attr("y", d => d.ty + 4)
        .text(d => d.text)
        .style("fill", d => seriesTextColor(d.color));
    });

  const legendItems = select(legend.value)
    .selectAll<SVGGElement, Data>(".legend")
    .data(seriesList, (d: Data) => (d.label + (d.extra_label || "")))
    .join(
      enter => {
        const group = enter
          .append("g")
          .attr("class", "legend")
          .style("cursor", seriesList.length > 1 ? "pointer" : "default");

        group.append("title")
          .text(seriesList.length > 1 ? "Click to hide · Double-click to isolate" : "");

        if (props.animate) {
          group
            .attr("opacity", 0)
            .attr("transform", (d, i) => `translate(100, ${i * 19})`)
            .transition()
            .duration(500)
            .attr("transform", (d, i) => `translate(10, ${i * 19})`)
            .attr("opacity", d => hiddenSeries.value.has(d.label) ? 0.35 : 1);
        } else {
          group
            .attr("opacity", d => hiddenSeries.value.has(d.label) ? 0.35 : 1)
            .attr("transform", (d, i) => `translate(10, ${i * 19})`);
        }

        group
          .append("line")
          .attr("class", "legend-swatch")
          .attr("x1", 0)
          .attr("x2", 13)
          .attr("y1", -4)
          .attr("y2", -4)
          .attr("stroke-width", 2.2)
          .attr("stroke-dasharray", d => d.dashed ? "4 2.5" : null)
          .style("stroke", d => colorFor(d));

        group
          .append("text")
          .attr("x", 18)
          .attr("font-size", "12px")
          .attr("font-weight", "bold")
          .style("fill", d => seriesTextColor(colorFor(d)))
          .style("text-decoration", d => hiddenSeries.value.has(d.label) ? "line-through" : null)
          .text(d => d.label + (d.extra_label || ""));
        return group;
      },
      update => {
        update
          .style("cursor", seriesList.length > 1 ? "pointer" : "default");
        update.select("line.legend-swatch")
          .attr("stroke-dasharray", d => d.dashed ? "4 2.5" : null)
          .style("stroke", d => colorFor(d));
        update.select("text")
          .style("fill", d => seriesTextColor(colorFor(d)))
          .style("text-decoration", d => hiddenSeries.value.has(d.label) ? "line-through" : null)
          .text(d => d.label + (d.extra_label || ""));
        if (!props.animate) {
          return update
            .interrupt()
            .attr("transform", (d, i) => `translate(10, ${i * 19})`)
            .attr("opacity", d => hiddenSeries.value.has(d.label) ? 0.35 : 1);
        }
        update
          .transition()
          .duration(500)
          .attr("transform", (d, i) => `translate(10, ${i * 19})`)
          .attr("opacity", d => hiddenSeries.value.has(d.label) ? 0.35 : 1);
        return update;
      },
      exit => {
        if (!props.animate) {
          return exit.remove();
        }
        return exit
          .transition()
          .duration(500)
          .attr("transform", (d, i) => `translate(100, ${i * 19})`)
          .attr("opacity", 0)
          .remove();
      }
    );

  legendItems
    .on("pointerenter", (_event, d) => {
      if (seriesList.length <= 1 || hiddenSeries.value.has(d.label)) return;
      hoveredLabel.value = d.label;
      applyHoverHighlight();
    })
    .on("pointerleave", () => {
      if (!hoveredLabel.value) return;
      hoveredLabel.value = null;
      applyHoverHighlight();
    })
    .on("click", (event, d) => {
      event.stopPropagation();
      toggleSeries(d.label);
    })
    .on("dblclick", (event, d) => {
      event.stopPropagation();
      isolateSeries(d.label);
    });

};

let lastWidth = 0;
let lastHeight = 0;
let resizeObserver: ResizeObserver | null = null;

onMounted(() => {
  lastWidth = container.value?.clientWidth || 0;
  lastHeight = container.value?.clientHeight || 0;
  render();
  if (container.value) {
    resizeObserver = new ResizeObserver(() => {
      const w = container.value?.clientWidth || 0;
      const h = container.value?.clientHeight || 0;
      if (w <= 0 || h <= 0 || (w === lastWidth && h === lastHeight)) return;
      lastWidth = w;
      lastHeight = h;
      render();
    });
    resizeObserver.observe(container.value);
  }
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
});

watch(() => [props.data, props.milestones, props.formatter], render);

const loaded = ref(false);
watchEffect(() => {
  if (props.data?.length) {
    loaded.value = true;
  }
});

</script>

<style scoped>
.container {
  height: 100%;
  position: relative;
  width: 100%;
}

.line-skeleton {
  inset: 0;
  min-height: 12rem;
  position: absolute;
}

svg {
  width: 100%;
  height: 100%;
  touch-action: pan-y;
}

svg :deep(.tooltipData text),
svg :deep(.legend text),
svg :deep(.milestone text) {
  paint-order: stroke;
  stroke: var(--surface);
  stroke-width: 3.2px;
  stroke-linejoin: round;
}
</style>
