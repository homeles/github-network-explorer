import { useEffect, useRef } from 'react';
import * as d3 from 'd3';

interface TimeSeriesPoint {
  date: string;
  additions: number;
  deletions: number;
  commitCount: number;
}

interface Props {
  data: TimeSeriesPoint[];
}

export default function CodeFrequencyChart({ data }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!svgRef.current || !containerRef.current || data.length === 0) return;

    const container = containerRef.current;
    const width = container.clientWidth;
    const height = 380;
    const margin = { top: 12, right: 16, bottom: 36, left: 60 };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();
    svg.attr('width', width).attr('height', height);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const parsed = data.map((d) => ({
      ...d,
      // Parse as local midnight so d3.timeFormat shows the correct local date
      date: new Date(d.date + 'T00:00:00'),
    }));

    const maxVal = d3.max(parsed, (d) => Math.max(d.additions, d.deletions)) ?? 1;

    // One bar per day: additions above the zero line, deletions below.
    // Bars (not an interpolated area) so days without commits read as empty, not as a slope.
    const extent = d3.extent(parsed, (d) => d.date) as [Date, Date];
    const dayMs = 86400000;
    const xScale = d3
      .scaleTime()
      .domain([new Date(extent[0].getTime() - dayMs / 2), new Date(extent[1].getTime() + dayMs / 2)])
      .range([0, innerWidth]);
    const spanDaysAll = Math.max(1, (extent[1].getTime() - extent[0].getTime()) / dayMs + 1);
    const dayWidth = innerWidth / spanDaysAll;
    const barWidth = Math.max(2, Math.min(28, dayWidth * 0.8));

    const yScale = d3
      .scaleLinear()
      .domain([-maxVal * 1.1, maxVal * 1.1])
      .range([innerHeight, 0])
      .nice();

    // Grid lines
    g.append('g')
      .attr('class', 'grid')
      .call(
        d3.axisLeft(yScale)
          .ticks(6)
          .tickSize(-innerWidth)
          .tickFormat(() => '')
      )
      .call((gg) => {
        gg.select('.domain').remove();
        gg.selectAll('.tick line').attr('stroke', '#21262d');
      });

    const bars = g.append('g');
    bars
      .selectAll('rect.add')
      .data(parsed.filter((d) => d.additions > 0))
      .join('rect')
      .attr('class', 'add')
      .attr('x', (d) => xScale(d.date) - barWidth / 2)
      .attr('width', barWidth)
      .attr('y', (d) => yScale(d.additions))
      .attr('height', (d) => Math.max(1, yScale(0) - yScale(d.additions)))
      .attr('rx', Math.min(2, barWidth / 3))
      .attr('fill', '#3fb950');

    bars
      .selectAll('rect.del')
      .data(parsed.filter((d) => d.deletions > 0))
      .join('rect')
      .attr('class', 'del')
      .attr('x', (d) => xScale(d.date) - barWidth / 2)
      .attr('width', barWidth)
      .attr('y', yScale(0))
      .attr('height', (d) => Math.max(1, yScale(-d.deletions) - yScale(0)))
      .attr('rx', Math.min(2, barWidth / 3))
      .attr('fill', '#f85149');

    // Zero line
    g.append('line')
      .attr('x1', 0)
      .attr('x2', innerWidth)
      .attr('y1', yScale(0))
      .attr('y2', yScale(0))
      .attr('stroke', '#3d444d')
      .attr('stroke-width', 1);

    // X axis
    const spanDays = parsed.length > 1
      ? (parsed[parsed.length - 1].date.getTime() - parsed[0].date.getTime()) / 86400000
      : 0;

    // Adaptive tick format and count based on date span and available width
    let tickFmt: string;
    let tickCount: number;
    if (spanDays <= 14) {
      tickFmt = '%b %d';
      tickCount = Math.min(parsed.length, 14);
    } else if (spanDays <= 60) {
      tickFmt = '%b %d';
      tickCount = Math.min(Math.ceil(spanDays / 7), 9); // ~weekly ticks
    } else if (spanDays <= 180) {
      tickFmt = '%b %d';
      tickCount = Math.min(Math.ceil(spanDays / 14), 8); // ~biweekly ticks
    } else {
      tickFmt = '%b %Y';
      tickCount = Math.min(Math.ceil(spanDays / 30), 12); // ~monthly ticks
    }
    tickCount = Math.max(2, Math.min(tickCount, Math.floor(innerWidth / 80)));

    g.append('g')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(
        d3.axisBottom(xScale)
          .ticks(tickCount)
          .tickSize(0)
          .tickPadding(10)
          .tickFormat((d) => d3.timeFormat(tickFmt)(d as Date))
      )
      .call((gg) => {
        gg.select('.domain').remove();
        gg.selectAll('.tick text')
          .attr('fill', '#9198a1')
          .attr('font-size', '12px');
      });

    // Y axis
    g.append('g')
      .call(
        d3.axisLeft(yScale)
          .ticks(6)
          .tickSize(0)
          .tickPadding(8)
          .tickFormat((d) => {
            const v = Number(d);
            const abs = d3.format('~s')(Math.abs(v));
            return v < 0 ? `-${abs}` : v > 0 ? `+${abs}` : '0';
          })
      )
      .call((gg) => {
        gg.select('.domain').remove();
        gg.selectAll('.tick text').attr('fill', '#9198a1').attr('font-size', '12px');
      });

    // Y axis label
    g.append('text')
      .attr('transform', 'rotate(-90)')
      .attr('x', -innerHeight / 2)
      .attr('y', -46)
      .attr('text-anchor', 'middle')
      .attr('fill', '#9198a1')
      .attr('font-size', '12px')
      .text('Lines changed');

    // Hover guide
    const guide = g
      .append('rect')
      .attr('y', 0)
      .attr('height', innerHeight)
      .attr('width', Math.max(barWidth + 4, 6))
      .attr('rx', 3)
      .attr('fill', 'rgba(177, 186, 196, 0.08)')
      .attr('pointer-events', 'none')
      .style('opacity', '0');

    // Tooltip
    const tooltip = d3.select(container).append('div').attr('class', 'gx-tooltip');

    // Overlay for mouse events
    const bisect = d3.bisector((d: (typeof parsed)[0]) => d.date).left;

    g.append('rect')
      .attr('width', innerWidth)
      .attr('height', innerHeight)
      .attr('fill', 'transparent')
      .on('mousemove', (event: MouseEvent) => {
        const [mx] = d3.pointer(event);
        const x0 = xScale.invert(mx);
        const idx = bisect(parsed, x0, 1);
        const d0 = parsed[idx - 1];
        const d1 = parsed[idx];
        const d = !d1 || (x0.getTime() - d0.date.getTime() < d1.date.getTime() - x0.getTime()) ? d0 : d1;
        if (!d) return;
        const net = d.additions - d.deletions;
        const gw = Math.max(barWidth + 4, 6);
        guide.attr('x', xScale(d.date) - gw / 2).style('opacity', '1');
        const tipX = event.offsetX + 16;
        tooltip
          .style('opacity', '1')
          .style('left', `${tipX > width - 220 ? event.offsetX - 200 : tipX}px`)
          .style('top', `${event.offsetY - 8}px`)
          .html(
            `<div style="font-weight:600;margin-bottom:4px">${d3.timeFormat('%a, %b %d, %Y')(d.date)}</div>` +
            `<div style="color:#3fb950">+${d.additions.toLocaleString()} additions</div>` +
            `<div style="color:#f85149">-${d.deletions.toLocaleString()} deletions</div>` +
            `<div style="color:${net >= 0 ? '#3fb950' : '#f85149'}">net ${net >= 0 ? '+' : ''}${net.toLocaleString()}</div>` +
            `<div style="color:#9198a1">${d.commitCount} commit${d.commitCount !== 1 ? 's' : ''}</div>`
          );
      })
      .on('mouseleave', () => {
        tooltip.style('opacity', '0');
        guide.style('opacity', '0');
      });

    return () => {
      tooltip.remove();
    };
  }, [data]);

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      <svg ref={svgRef} style={{ display: 'block' }} />
      {data.length === 0 && (
        <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          No time series data available
        </div>
      )}
    </div>
  );
}
