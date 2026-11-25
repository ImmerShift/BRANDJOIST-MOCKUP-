import { jsPDF } from 'jspdf';
import {
  computeTruthHistorySummary,
  computeTruthYDomain,
  type TruthHistoryFilter,
  type TruthHistoryPoint,
  type TruthScaleMode,
  type TruthSeriesVisibility,
} from './truthHistory';
import type { FloorId } from './types';

export interface TruthHistoryPdfInput {
  brandName: string;
  tagline?: string;
  earnedFloor: FloorId;
  heartVersion: number;
  currentTruthIndex: number;
  currentIbeScore: number;
  points: TruthHistoryPoint[];
  visibility: TruthSeriesVisibility;
  actorFilter: TruthHistoryFilter;
  scaleMode: TruthScaleMode;
  exportedAtIso?: string;
}

/**
 * Normalize Unicode punctuation to WinAnsi-safe ASCII for built-in PDF Type1 fonts
 * so exported PDFs never render garbled glyphs across PDF viewers.
 */
export function sanitizePdfText(raw: string): string {
  return String(raw || '')
    .replace(/\u2192/g, '->')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00B7/g, ' | ')
    .replace(/\u2026/g, '...')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildTruthPdfFilename(brandName: string, heartVersion: number): string {
  const slug =
    brandName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'brand-heart';
  const ver = Math.max(1, Math.floor(Number.isFinite(heartVersion) ? heartVersion : 1));
  return `${slug}-truth-check-v${ver}.pdf`;
}

function formatSigned(value: number, suffix = ''): string {
  if (value > 0) return `+${value.toFixed(1)}${suffix}`;
  if (value < 0) return `${value.toFixed(1)}${suffix}`;
  return `0.0${suffix}`;
}

function getVisibilityLabel(v: TruthSeriesVisibility): string {
  if (v === 'truth') return 'Truth Index Only';
  if (v === 'ibe') return 'IBE Score Only';
  return 'Truth Index & IBE Score';
}

function getActorFilterLabel(f: TruthHistoryFilter): string {
  if (f === 'owner') return 'Owner Only';
  if (f === 'helper') return 'Helper Only';
  return 'All Contributors';
}

function getFloorDisplayName(floor: FloorId): string {
  if (floor === 'sprout') return 'Sprout Floor';
  if (floor === 'star') return 'Star Floor';
  if (floor === 'superbrand') return 'Superbrand Floor';
  return 'Seed Floor';
}

export function buildTruthHistoryPdfBytes(input: TruthHistoryPdfInput): Uint8Array {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: false,
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2; // 178mm
  const exportedDate = (input.exportedAtIso || new Date().toISOString()).slice(0, 10);

  const points = input.points;
  const summary = computeTruthHistorySummary(points);
  const yDomain = computeTruthYDomain(points, input.scaleMode, input.visibility);
  const showTruth = input.visibility === 'both' || input.visibility === 'truth';
  const showIbe = input.visibility === 'both' || input.visibility === 'ibe';

  let cursorY = 18;

  // 1. Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 113, 188); // #0071BC
  doc.text('BRANDJOIST  |  TRUTH CHECK HISTORICAL REPORT', marginX, cursorY);

  doc.setFont('courier', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(85, 84, 122); // #55547A
  doc.text(
    sanitizePdfText(`Exported ${exportedDate} | Brand Heart v${input.heartVersion}`),
    pageWidth - marginX,
    cursorY,
    { align: 'right' }
  );

  cursorY += 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(23, 22, 63); // #17163F
  doc.text(sanitizePdfText(`${input.brandName} - Truth Index & IBE Score`), marginX, cursorY);

  cursorY += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(85, 84, 122);
  const subtitle = input.tagline
    ? `${input.tagline} | ${getFloorDisplayName(input.earnedFloor)}`
    : getFloorDisplayName(input.earnedFloor);
  const subtitleLines = doc.splitTextToSize(sanitizePdfText(subtitle), contentWidth);
  doc.text(subtitleLines.slice(0, 2), marginX, cursorY);
  cursorY += Math.min(2, subtitleLines.length) * 4.5 + 1.5;

  doc.setFont('courier', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(85, 84, 122);
  doc.text(
    sanitizePdfText(
      `View: ${getVisibilityLabel(input.visibility)} | Filter: ${getActorFilterLabel(input.actorFilter)} | Scale: ${input.scaleMode === 'zoom' ? `Zoom (${yDomain[0]}-${yDomain[1]})` : '0-100'}`
    ),
    marginX,
    cursorY
  );
  cursorY += 5;

  // 2. Hairline-Separated 4-Column Historical Summary Strip
  doc.setDrawColor(217, 217, 231); // #D9D9E7
  doc.setLineWidth(0.3);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);

  const kpiTop = cursorY + 5.5;
  const colW = contentWidth / 4;
  const kpis: Array<{
    label: string;
    value: string;
    sub: string;
    color: [number, number, number];
  }> = [
    {
      label: 'Truth Index movement',
      value:
        points.length > 0
          ? `${summary.startTruthIndex.toFixed(1)}% -> ${summary.currentTruthIndex.toFixed(1)}%`
          : `${input.currentTruthIndex.toFixed(1)}%`,
      sub:
        points.length > 1
          ? `${formatSigned(summary.netDelta, '%')} verified`
          : 'Baseline recorded',
      color: [22, 122, 77],
    },
    {
      label: 'IBE Score movement',
      value:
        points.length > 0
          ? `${summary.startIbeScore.toFixed(1)} -> ${summary.currentIbeScore.toFixed(1)}`
          : input.currentIbeScore.toFixed(1),
      sub:
        points.length > 1
          ? `${formatSigned(summary.netIbeDelta, ' pts')} net`
          : 'Baseline recorded',
      color: [27, 20, 100],
    },
    {
      label: 'Recorded peaks',
      value:
        points.length > 0
          ? `${summary.peakTruthIndex.toFixed(1)}% | ${summary.peakIbeScore.toFixed(1)}`
          : '--',
      sub:
        points.length > 0
          ? `Low ${summary.lowestTruthIndex.toFixed(1)}% Truth | ${summary.lowestIbeScore.toFixed(1)} IBE`
          : 'Waiting for records',
      color: [23, 22, 63],
    },
    {
      label: 'History records',
      value: `${summary.count} ${summary.count === 1 ? 'record' : 'records'}`,
      sub: summary.spanDays > 0 ? `${summary.spanDays}d timeline span` : 'Same-day log',
      color: [23, 22, 63],
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = marginX + idx * colW;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(85, 84, 122);
    doc.text(sanitizePdfText(kpi.label), x, kpiTop);

    doc.setFont('courier', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(kpi.color[0], kpi.color[1], kpi.color[2]);
    doc.text(sanitizePdfText(kpi.value), x, kpiTop + 6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(85, 84, 122);
    doc.text(sanitizePdfText(kpi.sub), x, kpiTop + 11);
  });

  cursorY = kpiTop + 15.5;
  doc.setDrawColor(217, 217, 231);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  cursorY += 7;

  // 3. Vector Line Chart Container
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(23, 22, 63);
  doc.text('Historical Evolution Line Chart', marginX, cursorY);

  // Legend on right side of chart title row
  let legendX = pageWidth - marginX;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  if (showIbe) {
    const ibeLabel = 'IBE Score (0-100)';
    const w = doc.getTextWidth(ibeLabel);
    doc.setTextColor(27, 20, 100);
    doc.text(ibeLabel, legendX, cursorY, { align: 'right' });
    legendX -= w + 2;
    doc.setDrawColor(27, 20, 100);
    doc.setLineWidth(0.65);
    doc.setLineDashPattern([1.6, 1.2], 0);
    doc.line(legendX - 7, cursorY - 1, legendX, cursorY - 1);
    doc.setLineDashPattern([], 0);
    legendX -= 12;
  }
  if (showTruth) {
    const truthLabel = 'Truth Index (0-100%)';
    const w = doc.getTextWidth(truthLabel);
    doc.setTextColor(22, 122, 77);
    doc.text(truthLabel, legendX, cursorY, { align: 'right' });
    legendX -= w + 2;
    doc.setDrawColor(22, 122, 77);
    doc.setLineWidth(0.8);
    doc.setLineDashPattern([], 0);
    doc.line(legendX - 7, cursorY - 1, legendX, cursorY - 1);
  }

  cursorY += 4;

  const chartBoxH = 74;
  doc.setFillColor(250, 250, 253); // #FAFAFD
  doc.setDrawColor(217, 217, 231);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, cursorY, contentWidth, chartBoxH, 2.5, 2.5, 'FD');

  if (points.length === 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(85, 84, 122);
    doc.text(
      'No Brand Heart history records matched the selected filter.',
      marginX + contentWidth / 2,
      cursorY + chartBoxH / 2,
      { align: 'center' }
    );
  } else {
    const plotLeft = marginX + 15;
    const plotRight = marginX + contentWidth - 8;
    const plotTop = cursorY + 8;
    const plotBottom = cursorY + chartBoxH - 13;
    const plotW = plotRight - plotLeft;
    const plotH = plotBottom - plotTop;

    const [yMin, yMax] = yDomain;
    const ySpan = Math.max(1, yMax - yMin);

    const mapY = (val: number) => {
      const clamped = Math.max(yMin, Math.min(yMax, val));
      return plotBottom - ((clamped - yMin) / ySpan) * plotH;
    };

    const mapX = (index: number) => {
      if (points.length === 1) return plotLeft + plotW / 2;
      return plotLeft + (index / (points.length - 1)) * plotW;
    };

    // Horizontal gridlines & Y-axis ticks (5 steps)
    const tickCount = 4;
    for (let i = 0; i <= tickCount; i++) {
      const val = Math.round(yMin + (ySpan * i) / tickCount);
      const y = mapY(val);
      doc.setDrawColor(232, 232, 242);
      doc.setLineWidth(0.25);
      doc.setLineDashPattern([], 0);
      doc.line(plotLeft, y, plotRight, y);

      doc.setFont('courier', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(85, 84, 122);
      const tickLabel = input.visibility === 'truth' ? `${val}%` : `${val}`;
      doc.text(tickLabel, plotLeft - 2.5, y + 1, { align: 'right' });
    }

    // 50-point guide line if within domain
    if (50 >= yMin && 50 <= yMax) {
      const y50 = mapY(50);
      doc.setDrawColor(179, 178, 206);
      doc.setLineWidth(0.35);
      doc.setLineDashPattern([2, 2], 0);
      doc.line(plotLeft, y50, plotRight, y50);
      doc.setLineDashPattern([], 0);

      doc.setFont('courier', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(85, 84, 122);
      doc.text('50 guide', plotRight, y50 - 1.5, { align: 'right' });
    }

    // X-axis baseline
    doc.setDrawColor(200, 199, 220);
    doc.setLineWidth(0.3);
    doc.line(plotLeft, plotBottom, plotRight, plotBottom);

    // X-axis tick labels (thin cleanly if > 7 points)
    const maxLabels = 7;
    const step = points.length > maxLabels ? Math.ceil(points.length / maxLabels) : 1;
    doc.setFont('courier', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(85, 84, 122);
    points.forEach((pt, idx) => {
      const isEdge = idx === 0 || idx === points.length - 1;
      if (!isEdge && idx % step !== 0) return;
      const x = mapX(idx);
      doc.setDrawColor(200, 199, 220);
      doc.line(x, plotBottom, x, plotBottom + 1.5);
      const align = idx === 0 && points.length > 1 ? 'left' : idx === points.length - 1 && points.length > 1 ? 'right' : 'center';
      doc.text(sanitizePdfText(pt.dateLabel), x, plotBottom + 5.5, { align });
    });

    // Plot IBE Score line (dashed navy)
    if (showIbe) {
      if (points.length >= 2) {
        doc.setDrawColor(27, 20, 100); // #1B1464
        doc.setLineWidth(0.65);
        doc.setLineDashPattern([2.2, 1.6], 0);
        for (let i = 0; i < points.length - 1; i++) {
          doc.line(
            mapX(i),
            mapY(points[i].ibeScore),
            mapX(i + 1),
            mapY(points[i + 1].ibeScore)
          );
        }
        doc.setLineDashPattern([], 0);
      }
      points.forEach((pt, idx) => {
        const cx = mapX(idx);
        const cy = mapY(pt.ibeScore);
        doc.setFillColor(27, 20, 100);
        doc.setDrawColor(255, 255, 255);
        doc.setLineWidth(0.45);
        doc.circle(cx, cy, 1.35, 'FD');
      });
    }

    // Plot Truth Index line (solid emerald)
    if (showTruth) {
      if (points.length >= 2) {
        doc.setDrawColor(22, 122, 77); // #167A4D
        doc.setLineWidth(0.8);
        doc.setLineDashPattern([], 0);
        for (let i = 0; i < points.length - 1; i++) {
          doc.line(
            mapX(i),
            mapY(points[i].truthIndex),
            mapX(i + 1),
            mapY(points[i + 1].truthIndex)
          );
        }
      }
      points.forEach((pt, idx) => {
        const cx = mapX(idx);
        const cy = mapY(pt.truthIndex);
        doc.setFillColor(22, 122, 77);
        doc.setDrawColor(255, 255, 255);
        doc.setLineWidth(0.45);
        doc.circle(cx, cy, 1.5, 'FD');
      });
    }
  }

  cursorY += chartBoxH + 9;

  // 4. Historical Data Summary Table
  const drawTableHeader = (y: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(23, 22, 63);
    doc.text(`Historical Brand Heart Records (${points.length})`, marginX, y);

    const headTop = y + 3.5;
    doc.setFillColor(245, 245, 250);
    doc.setDrawColor(217, 217, 231);
    doc.setLineWidth(0.25);
    doc.rect(marginX, headTop, contentWidth, 7, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(85, 84, 122);
    const ty = headTop + 4.8;
    doc.text('Ver', marginX + 2, ty);
    doc.text('Date', marginX + 14, ty);
    doc.text('Actor', marginX + 36, ty);
    doc.text('Truth Index', marginX + 54, ty);
    doc.text('IBE Score', marginX + 82, ty);
    doc.text('Milestone Summary', marginX + 107, ty);
    return headTop + 7;
  };

  cursorY = drawTableHeader(cursorY);

  if (points.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(85, 84, 122);
    doc.text('No history entries recorded for this view.', marginX + 2, cursorY + 6);
  } else {
    const summaryColW = contentWidth - 109;
    for (const pt of points) {
      const wrappedSummary = doc.splitTextToSize(sanitizePdfText(pt.summary), summaryColW);
      const lineCount = Math.max(1, Math.min(3, wrappedSummary.length));
      const rowHeight = Math.max(7.5, lineCount * 4 + 3.5);

      if (cursorY + rowHeight > pageHeight - 18) {
        doc.addPage();
        cursorY = drawTableHeader(18);
      }

      const textY = cursorY + 4.8;
      doc.setFont('courier', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(23, 22, 63);
      doc.text(`v${pt.version}`, marginX + 2, textY);

      doc.setFont('courier', 'normal');
      doc.setTextColor(85, 84, 122);
      doc.text(pt.isoDate, marginX + 14, textY);

      doc.setFont('helvetica', 'normal');
      doc.text(pt.actor === 'helper' ? 'Helper' : 'Owner', marginX + 36, textY);

      doc.setFont('courier', 'bold');
      doc.setTextColor(22, 122, 77);
      const truthCell =
        pt.deltaFromPrev !== null
          ? `${pt.truthIndex.toFixed(1)}% (${formatSigned(pt.deltaFromPrev)})`
          : `${pt.truthIndex.toFixed(1)}%`;
      doc.text(truthCell, marginX + 54, textY);

      doc.setTextColor(27, 20, 100);
      const ibeCell =
        pt.ibeDeltaFromPrev !== null
          ? `${pt.ibeScore.toFixed(1)} (${formatSigned(pt.ibeDeltaFromPrev)})`
          : pt.ibeScore.toFixed(1);
      doc.text(ibeCell, marginX + 82, textY);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(38, 37, 74);
      doc.text(wrappedSummary.slice(0, 3), marginX + 107, textY);

      cursorY += rowHeight;
      doc.setDrawColor(236, 236, 245);
      doc.setLineWidth(0.2);
      doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
    }
  }

  // 5. Consistent Footer on Every Page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(217, 217, 231);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(85, 84, 122);
    doc.text(
      'BrandJoist Brand Heart - Deterministic Truth Index & IBE Score history snapshot.',
      marginX,
      pageHeight - 8.5
    );
    doc.setFont('courier', 'normal');
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, {
      align: 'right',
    });
  }

  const arrBuf = doc.output('arraybuffer');
  return new Uint8Array(arrBuf);
}
