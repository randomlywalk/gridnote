import React, { useMemo, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  Highlighter,
  MapPin,
  MousePointer,
  PenTool,
  RotateCcw,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  compileExpression,
  numericalDerivative,
  numericalSecondDerivative,
} from '../lib/calculusEngine';
import type {
  GraphMarker,
  IntervalTrend,
  MarkerKind,
  ShadedInterval,
  SketchPoint,
  SketchStroke,
} from '../types/calculus';

export type CanvasTool = 'sketch' | 'marker' | 'interval' | 'inspect';

interface GraphPaperCanvasProps {
  expression: string;
  studentDerivativeExpr: string;
  initialBounds: { xMin: number; xMax: number; yMin: number; yMax: number };
  strokes: SketchStroke[];
  markers: GraphMarker[];
  shadedIntervals: ShadedInterval[];
  onChangeStrokes: (strokes: SketchStroke[]) => void;
  onChangeMarkers: (markers: GraphMarker[]) => void;
  onChangeIntervals: (intervals: ShadedInterval[]) => void;
  showActualCurve: boolean;
  onToggleActualCurve: () => void;
}

const SVG_WIDTH = 760;
const SVG_HEIGHT = 480;

const STROKE_COLORS = [
  { id: '#1D4ED8', label: 'f(x) 스케치 (잉크 블루)', bgClass: 'bg-[#1D4ED8]' },
  { id: '#047857', label: "f'(x) 추론 (에메랄드)", bgClass: 'bg-[#047857]' },
  { id: '#64748B', label: '점근선 · 보조선', bgClass: 'bg-[#64748B]' },
];

const MARKER_META: Record<
  MarkerKind,
  { label: string; color: string; textClass: string; symbol: string }
> = {
  max: { label: '극대', color: '#B91C1C', textClass: 'text-[#B91C1C]', symbol: '▲' },
  min: { label: '극소', color: '#1D4ED8', textClass: 'text-[#1D4ED8]', symbol: '▼' },
  inflection: { label: '변곡점', color: '#B45309', textClass: 'text-[#B45309]', symbol: '◆' },
  asymptote: { label: '점근선', color: '#475569', textClass: 'text-[#475569]', symbol: '┆' },
};

const INTERVAL_META: Record<IntervalTrend, { label: string; fill: string; text: string }> = {
  inc: { label: '▲ 증가', fill: 'rgba(4, 120, 87, 0.14)', text: '#047857' },
  dec: { label: '▼ 감소', fill: 'rgba(185, 28, 28, 0.12)', text: '#B91C1C' },
  concave_up: { label: '◡ 아래로 볼록', fill: 'rgba(29, 78, 216, 0.12)', text: '#1D4ED8' },
  concave_down: { label: '◠ 위로 볼록', fill: 'rgba(180, 83, 9, 0.13)', text: '#B45309' },
};

function buildFunctionPaths(
  evalFn: (x: number) => number,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  width: number,
  height: number
): string[] {
  const samples = 360;
  const paths: string[] = [];
  let currentSegments: string[] = [];
  let prevPy: number | null = null;

  const toPx = (x: number) => ((x - xMin) / (xMax - xMin)) * width;
  const toPy = (y: number) => ((yMax - y) / (yMax - yMin)) * height;

  const ySpan = yMax - yMin;

  for (let i = 0; i <= samples; i++) {
    const x = xMin + ((xMax - xMin) * i) / samples;
    const y = evalFn(x);

    if (!Number.isFinite(y) || y < yMin - ySpan * 1.5 || y > yMax + ySpan * 1.5) {
      if (currentSegments.length > 1) {
        paths.push(currentSegments.join(' '));
      }
      currentSegments = [];
      prevPy = null;
      continue;
    }

    const px = toPx(x);
    const py = toPy(y);

    if (prevPy !== null && Math.abs(py - prevPy) > height * 0.65) {
      if (currentSegments.length > 1) {
        paths.push(currentSegments.join(' '));
      }
      currentSegments = [];
    }

    currentSegments.push(`${currentSegments.length === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`);
    prevPy = py;
  }

  if (currentSegments.length > 1) {
    paths.push(currentSegments.join(' '));
  }
  return paths;
}

function niceStep(range: number): number {
  const rough = range / 8;
  const pow10 = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / pow10;
  if (norm < 1.5) return pow10;
  if (norm < 3.5) return 2 * pow10;
  if (norm < 7.5) return 5 * pow10;
  return 10 * pow10;
}

export const GraphPaperCanvas: React.FC<GraphPaperCanvasProps> = ({
  expression,
  studentDerivativeExpr,
  initialBounds,
  strokes,
  markers,
  shadedIntervals,
  onChangeStrokes,
  onChangeMarkers,
  onChangeIntervals,
  showActualCurve,
  onToggleActualCurve,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [bounds, setBounds] = useState(initialBounds);
  const [prevExprKey, setPrevExprKey] = useState(`${expression}:${initialBounds.xMin}:${initialBounds.xMax}`);
  if (`${expression}:${initialBounds.xMin}:${initialBounds.xMax}` !== prevExprKey) {
    setPrevExprKey(`${expression}:${initialBounds.xMin}:${initialBounds.xMax}`);
    setBounds(initialBounds);
  }

  const [tool, setTool] = useState<CanvasTool>('sketch');
  const [strokeColor, setStrokeColor] = useState<string>(STROKE_COLORS[0].id);
  const [markerKind, setMarkerKind] = useState<MarkerKind>('max');
  const [intervalTrend, setIntervalTrend] = useState<IntervalTrend>('inc');

  const [showDerivOverlay, setShowDerivOverlay] = useState(false);
  const [showSecondDerivOverlay, setShowSecondDerivOverlay] = useState(false);
  const [showStudentDerivPlot, setShowStudentDerivPlot] = useState(false);
  const [showTangent, setShowTangent] = useState(true);

  const [activeStroke, setActiveStroke] = useState<SketchPoint[] | null>(null);
  const [intervalDragStartX, setIntervalDragStartX] = useState<number | null>(null);
  const [intervalDragCurrentX, setIntervalDragCurrentX] = useState<number | null>(null);
  const [hoverMath, setHoverMath] = useState<SketchPoint | null>(null);
  const [tangentX, setTangentX] = useState<number>(
    Number(((initialBounds.xMin + initialBounds.xMax) / 2).toFixed(2))
  );

  const compiledF = useMemo(() => compileExpression(expression).fn, [expression]);
  const compiledStudentD = useMemo(
    () => (studentDerivativeExpr.trim() ? compileExpression(studentDerivativeExpr).fn : null),
    [studentDerivativeExpr]
  );

  const toPx = (x: number) => ((x - bounds.xMin) / (bounds.xMax - bounds.xMin)) * SVG_WIDTH;
  const toPy = (y: number) => ((bounds.yMax - y) / (bounds.yMax - bounds.yMin)) * SVG_HEIGHT;

  const clientToMath = (clientX: number, clientY: number): SketchPoint | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    const x = bounds.xMin + nx * (bounds.xMax - bounds.xMin);
    const y = bounds.yMax - ny * (bounds.yMax - bounds.yMin);
    return { x, y };
  };

  const fPaths = useMemo(() => {
    if (!compiledF || !showActualCurve) return [];
    return buildFunctionPaths(
      compiledF,
      bounds.xMin,
      bounds.xMax,
      bounds.yMin,
      bounds.yMax,
      SVG_WIDTH,
      SVG_HEIGHT
    );
  }, [compiledF, showActualCurve, bounds]);

  const fPrimePaths = useMemo(() => {
    if (!compiledF || !showDerivOverlay) return [];
    return buildFunctionPaths(
      (x) => numericalDerivative(compiledF, x),
      bounds.xMin,
      bounds.xMax,
      bounds.yMin,
      bounds.yMax,
      SVG_WIDTH,
      SVG_HEIGHT
    );
  }, [compiledF, showDerivOverlay, bounds]);

  const fDoublePrimePaths = useMemo(() => {
    if (!compiledF || !showSecondDerivOverlay) return [];
    return buildFunctionPaths(
      (x) => numericalSecondDerivative(compiledF, x),
      bounds.xMin,
      bounds.xMax,
      bounds.yMin,
      bounds.yMax,
      SVG_WIDTH,
      SVG_HEIGHT
    );
  }, [compiledF, showSecondDerivOverlay, bounds]);

  const studentDerivPaths = useMemo(() => {
    if (!compiledStudentD || !showStudentDerivPlot) return [];
    return buildFunctionPaths(
      compiledStudentD,
      bounds.xMin,
      bounds.xMax,
      bounds.yMin,
      bounds.yMax,
      SVG_WIDTH,
      SVG_HEIGHT
    );
  }, [compiledStudentD, showStudentDerivPlot, bounds]);

  const tangentInfo = useMemo(() => {
    if (!compiledF) return null;
    const fx = compiledF(tangentX);
    const dfx = numericalDerivative(compiledF, tangentX);
    const d2fx = numericalSecondDerivative(compiledF, tangentX);
    if (!Number.isFinite(fx) || !Number.isFinite(dfx)) return null;
    const dx = (bounds.xMax - bounds.xMin) * 0.16;
    return {
      x: tangentX,
      y: fx,
      slope: dfx,
      concavity: d2fx,
      x1: tangentX - dx,
      y1: fx - dfx * dx,
      x2: tangentX + dx,
      y2: fx + dfx * dx,
    };
  }, [compiledF, tangentX, bounds]);

  const xGrid = useMemo(() => {
    const step = niceStep(bounds.xMax - bounds.xMin);
    const start = Math.ceil(bounds.xMin / step) * step;
    const ticks: number[] = [];
    for (let v = start; v <= bounds.xMax + 1e-9; v += step) {
      ticks.push(Number(v.toFixed(4)));
    }
    return { step, ticks };
  }, [bounds]);

  const yGrid = useMemo(() => {
    const step = niceStep(bounds.yMax - bounds.yMin);
    const start = Math.ceil(bounds.yMin / step) * step;
    const ticks: number[] = [];
    for (let v = start; v <= bounds.yMax + 1e-9; v += step) {
      ticks.push(Number(v.toFixed(4)));
    }
    return { step, ticks };
  }, [bounds]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = clientToMath(e.clientX, e.clientY);
    if (!pt) return;

    if (tool === 'sketch') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setActiveStroke([pt]);
    } else if (tool === 'marker') {
      const snappedX = Math.round(pt.x * 20) / 20;
      const snappedY = Math.round(pt.y * 20) / 20;
      const newMarker: GraphMarker = {
        id: `m-${Date.now()}`,
        x: snappedX,
        y: snappedY,
        kind: markerKind,
        label: `${MARKER_META[markerKind].label} (${snappedX.toFixed(2)}, ${snappedY.toFixed(2)})`,
      };
      onChangeMarkers([...markers.slice(-19), newMarker]);
    } else if (tool === 'interval') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setIntervalDragStartX(pt.x);
      setIntervalDragCurrentX(pt.x);
    } else if (tool === 'inspect') {
      setTangentX(Number(pt.x.toFixed(2)));
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = clientToMath(e.clientX, e.clientY);
    if (!pt) return;
    setHoverMath(pt);

    if (tool === 'sketch' && activeStroke) {
      const last = activeStroke[activeStroke.length - 1];
      const dist = Math.hypot(pt.x - last.x, pt.y - last.y);
      if (dist > (bounds.xMax - bounds.xMin) * 0.008) {
        setActiveStroke([...activeStroke, pt]);
      }
    } else if (tool === 'interval' && intervalDragStartX !== null) {
      setIntervalDragCurrentX(pt.x);
    } else if (tool === 'inspect' && e.buttons === 1) {
      setTangentX(Number(pt.x.toFixed(2)));
    }
  };

  const handlePointerUp = () => {
    if (tool === 'sketch' && activeStroke && activeStroke.length >= 2) {
      const newStroke: SketchStroke = {
        id: `s-${Date.now()}`,
        color: strokeColor,
        points: activeStroke,
      };
      onChangeStrokes([...strokes.slice(-29), newStroke]);
    }
    setActiveStroke(null);

    if (
      tool === 'interval' &&
      intervalDragStartX !== null &&
      intervalDragCurrentX !== null &&
      Math.abs(intervalDragCurrentX - intervalDragStartX) > (bounds.xMax - bounds.xMin) * 0.02
    ) {
      const startX = Number(Math.min(intervalDragStartX, intervalDragCurrentX).toFixed(2));
      const endX = Number(Math.max(intervalDragStartX, intervalDragCurrentX).toFixed(2));
      const newInterval: ShadedInterval = {
        id: `i-${Date.now()}`,
        startX,
        endX,
        trend: intervalTrend,
      };
      onChangeIntervals([...shadedIntervals.slice(-14), newInterval]);
    }
    setIntervalDragStartX(null);
    setIntervalDragCurrentX(null);
  };

  const handleUndo = () => {
    if (tool === 'marker' && markers.length > 0) {
      onChangeMarkers(markers.slice(0, -1));
    } else if (tool === 'interval' && shadedIntervals.length > 0) {
      onChangeIntervals(shadedIntervals.slice(0, -1));
    } else if (strokes.length > 0) {
      onChangeStrokes(strokes.slice(0, -1));
    } else if (markers.length > 0) {
      onChangeMarkers(markers.slice(0, -1));
    } else if (shadedIntervals.length > 0) {
      onChangeIntervals(shadedIntervals.slice(0, -1));
    }
  };

  const handleZoom = (factor: number) => {
    const cx = (bounds.xMin + bounds.xMax) / 2;
    const cy = (bounds.yMin + bounds.yMax) / 2;
    const hw = ((bounds.xMax - bounds.xMin) / 2) * factor;
    const hh = ((bounds.yMax - bounds.yMin) / 2) * factor;
    setBounds({
      xMin: Number((cx - hw).toFixed(2)),
      xMax: Number((cx + hw).toFixed(2)),
      yMin: Number((cy - hh).toFixed(2)),
      yMax: Number((cy + hh).toFixed(2)),
    });
  };

  const axisX = toPx(0);
  const axisY = toPy(0);

  return (
    <div className="bg-white border border-[#E2DFD5] rounded-xl overflow-hidden flex flex-col">
      {/* Primary Canvas Toolbar */}
      <div className="px-4 py-3 border-b border-[#E2DFD5] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 bg-[#EFECE3] p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setTool('sketch')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tool === 'sketch'
                ? 'bg-white text-[#1C2127] shadow-xs'
                : 'text-[#57606A] hover:text-[#1C2127]'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            펜 스케치
          </button>
          <button
            type="button"
            onClick={() => setTool('marker')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tool === 'marker'
                ? 'bg-white text-[#1C2127] shadow-xs'
                : 'text-[#57606A] hover:text-[#1C2127]'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            점 마커
          </button>
          <button
            type="button"
            onClick={() => setTool('interval')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tool === 'interval'
                ? 'bg-white text-[#1C2127] shadow-xs'
                : 'text-[#57606A] hover:text-[#1C2127]'
            }`}
          >
            <Highlighter className="w-3.5 h-3.5" />
            구간 표시
          </button>
          <button
            type="button"
            onClick={() => setTool('inspect')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tool === 'inspect'
                ? 'bg-white text-[#1C2127] shadow-xs'
                : 'text-[#57606A] hover:text-[#1C2127]'
            }`}
          >
            <MousePointer className="w-3.5 h-3.5" />
            접선 탐색
          </button>
        </div>

        {/* Tool Sub-Options + Undo/Clear */}
        <div className="flex items-center gap-2 flex-wrap">
          {tool === 'sketch' && (
            <div className="flex items-center gap-1">
              {STROKE_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setStrokeColor(c.id)}
                  className={`px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    strokeColor === c.id
                      ? 'border-[#1C2127] bg-white font-medium text-[#1C2127]'
                      : 'border-transparent text-[#57606A] hover:bg-white/70'
                  }`}
                >
                  <span
                    className={`inline-block w-2.5 h-2.5 rounded-xs mr-1.5 align-middle ${c.bgClass}`}
                  />
                  {c.label.split(' ')[0]}
                </button>
              ))}
            </div>
          )}

          {tool === 'marker' && (
            <div className="flex items-center gap-1">
              {(Object.keys(MARKER_META) as MarkerKind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setMarkerKind(k)}
                  className={`px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    markerKind === k
                      ? 'border-[#1C2127] bg-white font-medium text-[#1C2127]'
                      : 'border-transparent text-[#57606A] hover:bg-white/70'
                  }`}
                >
                  <span className={`mr-1 ${MARKER_META[k].textClass}`}>
                    {MARKER_META[k].symbol}
                  </span>
                  {MARKER_META[k].label}
                </button>
              ))}
            </div>
          )}

          {tool === 'interval' && (
            <div className="flex items-center gap-1">
              {(Object.keys(INTERVAL_META) as IntervalTrend[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setIntervalTrend(t)}
                  className={`px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    intervalTrend === t
                      ? 'border-[#1C2127] bg-white font-medium text-[#1C2127]'
                      : 'border-transparent text-[#57606A] hover:bg-white/70'
                  }`}
                >
                  {INTERVAL_META[t].label}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-1 border-l border-[#E2DFD5] pl-2">
            <button
              type="button"
              onClick={handleUndo}
              title="마지막 작업 되돌리기"
              className="p-1.5 text-[#57606A] hover:text-[#1C2127] hover:bg-[#EFECE3] rounded-md transition-colors"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeStrokes([]);
                onChangeMarkers([]);
                onChangeIntervals([]);
              }}
              title="캔버스 스케치 모두 지우기"
              className="p-1.5 text-[#57606A] hover:text-[#B91C1C] hover:bg-[#EFECE3] rounded-md transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(0.8)}
              title="확대"
              className="p-1.5 text-[#57606A] hover:text-[#1C2127] hover:bg-[#EFECE3] rounded-md transition-colors"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(1.25)}
              title="축소"
              className="p-1.5 text-[#57606A] hover:text-[#1C2127] hover:bg-[#EFECE3] rounded-md transition-colors"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setBounds(initialBounds)}
              title="좌표 범위 초기화"
              className="p-1.5 text-[#57606A] hover:text-[#1C2127] hover:bg-[#EFECE3] rounded-md transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Curve Reveal Controls */}
      <div className="px-4 py-2 border-b border-[#E2DFD5] bg-white flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onToggleActualCurve}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              showActualCurve
                ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                : 'bg-[#FAF9F5] text-[#1C2127] border-[#D6D2C4] hover:border-[#1D4ED8]'
            }`}
          >
            {showActualCurve ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            {showActualCurve ? '실제 f(x) 곡선 표시 중' : '실제 f(x) 비교하기 (예측 후 공개)'}
          </button>

          <button
            type="button"
            onClick={() => setShowDerivOverlay((v) => !v)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              showDerivOverlay
                ? 'bg-[#047857]/10 text-[#047857] border-[#047857]/40'
                : 'bg-white text-[#57606A] border-[#E2DFD5] hover:text-[#1C2127]'
            }`}
          >
            실제 f&apos;(x) 곡선
          </button>

          <button
            type="button"
            onClick={() => setShowSecondDerivOverlay((v) => !v)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              showSecondDerivOverlay
                ? 'bg-[#B45309]/10 text-[#B45309] border-[#B45309]/40'
                : 'bg-white text-[#57606A] border-[#E2DFD5] hover:text-[#1C2127]'
            }`}
          >
            f&apos;&apos;(x) 이계도함수
          </button>

          {compiledStudentD && (
            <button
              type="button"
              onClick={() => setShowStudentDerivPlot((v) => !v)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                showStudentDerivPlot
                  ? 'bg-[#7C3AED]/10 text-[#6D28D9] border-[#7C3AED]/40'
                  : 'bg-white text-[#57606A] border-[#E2DFD5] hover:text-[#1C2127]'
              }`}
            >
              내가 구한 f&apos;(x) 그리기
            </button>
          )}
        </div>

        <label className="inline-flex items-center gap-1.5 text-xs text-[#57606A] cursor-pointer whitespace-nowrap shrink-0">
          <input
            type="checkbox"
            checked={showTangent}
            onChange={(e) => setShowTangent(e.target.checked)}
            className="accent-[#1D4ED8] rounded"
          />
          접선 기울기 표시
        </label>
      </div>

      {/* Main Graph Paper SVG Stage */}
      <div className="relative bg-[#FAF9F5] select-none">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => setHoverMath(null)}
          className={`w-full h-auto block touch-none ${
            tool === 'sketch'
              ? 'cursor-crosshair'
              : tool === 'marker'
              ? 'cursor-cell'
              : tool === 'interval'
              ? 'cursor-ew-resize'
              : 'cursor-pointer'
          }`}
        >
          {/* Graph Paper Minor & Major Grid */}
          {xGrid.ticks.map((tx) => {
            const px = toPx(tx);
            return (
              <g key={`xg-${tx}`}>
                <line
                  x1={px}
                  y1={0}
                  x2={px}
                  y2={SVG_HEIGHT}
                  stroke="#E5E1D6"
                  strokeWidth={1}
                />
                {Math.abs(tx) > 1e-6 && (
                  <text
                    x={px + 3}
                    y={
                      axisY > 18 && axisY < SVG_HEIGHT - 14
                        ? axisY + 13
                        : SVG_HEIGHT - 6
                    }
                    fontSize={11}
                    fontFamily="IBM Plex Mono, monospace"
                    fill="#64748B"
                  >
                    {Number(tx.toFixed(2))}
                  </text>
                )}
              </g>
            );
          })}

          {yGrid.ticks.map((ty) => {
            const py = toPy(ty);
            return (
              <g key={`yg-${ty}`}>
                <line
                  x1={0}
                  y1={py}
                  x2={SVG_WIDTH}
                  y2={py}
                  stroke="#E5E1D6"
                  strokeWidth={1}
                />
                {Math.abs(ty) > 1e-6 && (
                  <text
                    x={axisX > 28 && axisX < SVG_WIDTH - 24 ? axisX + 5 : 6}
                    y={py - 4}
                    fontSize={11}
                    fontFamily="IBM Plex Mono, monospace"
                    fill="#64748B"
                  >
                    {Number(ty.toFixed(2))}
                  </text>
                )}
              </g>
            );
          })}

          {/* Principal Axes */}
          {axisX >= 0 && axisX <= SVG_WIDTH && (
            <line
              x1={axisX}
              y1={0}
              x2={axisX}
              y2={SVG_HEIGHT}
              stroke="#64748B"
              strokeWidth={1.5}
            />
          )}
          {axisY >= 0 && axisY <= SVG_HEIGHT && (
            <line
              x1={0}
              y1={axisY}
              x2={SVG_WIDTH}
              y2={axisY}
              stroke="#64748B"
              strokeWidth={1.5}
            />
          )}

          {/* Shaded Intervals */}
          {shadedIntervals.map((iv) => {
            const x1 = toPx(iv.startX);
            const x2 = toPx(iv.endX);
            const meta = INTERVAL_META[iv.trend];
            return (
              <g key={iv.id}>
                <rect
                  x={Math.min(x1, x2)}
                  y={0}
                  width={Math.abs(x2 - x1)}
                  height={SVG_HEIGHT}
                  fill={meta.fill}
                />
                <text
                  x={(x1 + x2) / 2}
                  y={22}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={600}
                  fill={meta.text}
                >
                  {meta.label}
                </text>
              </g>
            );
          })}

          {/* Interval Drag Preview */}
          {tool === 'interval' && intervalDragStartX !== null && intervalDragCurrentX !== null && (
            <rect
              x={toPx(Math.min(intervalDragStartX, intervalDragCurrentX))}
              y={0}
              width={Math.abs(toPx(intervalDragCurrentX) - toPx(intervalDragStartX))}
              height={SVG_HEIGHT}
              fill={INTERVAL_META[intervalTrend].fill}
              stroke={INTERVAL_META[intervalTrend].text}
              strokeDasharray="4 4"
              strokeWidth={1.5}
            />
          )}

          {/* Actual Curves (when toggled) */}
          {fDoublePrimePaths.map((d, idx) => (
            <path
              key={`f2-${idx}`}
              d={d}
              fill="none"
              stroke="#B45309"
              strokeWidth={2}
              strokeDasharray="6 4"
            />
          ))}
          {fPrimePaths.map((d, idx) => (
            <path
              key={`f1-${idx}`}
              d={d}
              fill="none"
              stroke="#047857"
              strokeWidth={2.2}
            />
          ))}
          {studentDerivPaths.map((d, idx) => (
            <path
              key={`sd-${idx}`}
              d={d}
              fill="none"
              stroke="#6D28D9"
              strokeWidth={2}
              strokeDasharray="5 3"
            />
          ))}
          {fPaths.map((d, idx) => (
            <path
              key={`f-${idx}`}
              d={d}
              fill="none"
              stroke="#1D4ED8"
              strokeWidth={2.8}
              strokeLinecap="round"
            />
          ))}

          {/* Tangent Line when actual f(x) is shown */}
          {showActualCurve && showTangent && tangentInfo && (
            <g>
              <line
                x1={toPx(tangentInfo.x1)}
                y1={toPy(tangentInfo.y1)}
                x2={toPx(tangentInfo.x2)}
                y2={toPy(tangentInfo.y2)}
                stroke="#B91C1C"
                strokeWidth={2}
              />
              <circle
                cx={toPx(tangentInfo.x)}
                cy={toPy(tangentInfo.y)}
                r={5.5}
                fill="#FFFFFF"
                stroke="#B91C1C"
                strokeWidth={2.5}
              />
            </g>
          )}

          {/* Student Hand-Drawn Sketch Strokes */}
          {strokes.map((st) => {
            const d = st.points
              .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${toPx(pt.x).toFixed(1)},${toPy(pt.y).toFixed(1)}`)
              .join(' ');
            return (
              <path
                key={st.id}
                d={d}
                fill="none"
                stroke={st.color}
                strokeWidth={2.8}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={0.92}
              />
            );
          })}

          {activeStroke && activeStroke.length > 1 && (
            <path
              d={activeStroke
                .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${toPx(pt.x).toFixed(1)},${toPy(pt.y).toFixed(1)}`)
                .join(' ')}
              fill="none"
              stroke={strokeColor}
              strokeWidth={2.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Placed Student Markers */}
          {markers.map((m) => {
            const px = toPx(m.x);
            const py = toPy(m.y);
            const meta = MARKER_META[m.kind];
            return (
              <g key={m.id}>
                {m.kind === 'asymptote' ? (
                  <line
                    x1={0}
                    y1={py}
                    x2={SVG_WIDTH}
                    y2={py}
                    stroke={meta.color}
                    strokeWidth={1.5}
                    strokeDasharray="6 4"
                  />
                ) : null}
                <circle
                  cx={px}
                  cy={py}
                  r={5.5}
                  fill="#FFFFFF"
                  stroke={meta.color}
                  strokeWidth={2.5}
                />
                <rect
                  x={px + 8}
                  y={py - 18}
                  width={Math.max(58, m.label.length * 6.5)}
                  height={20}
                  rx={4}
                  fill="#FFFFFF"
                  stroke="#E2DFD5"
                />
                <text
                  x={px + 13}
                  y={py - 4}
                  fontSize={11}
                  fontWeight={600}
                  fill={meta.color}
                >
                  {meta.symbol} {meta.label} ({m.x.toFixed(1)})
                </text>
              </g>
            );
          })}
        </svg>

        {!showActualCurve && strokes.length === 0 && markers.length === 0 && (
          <div className="pointer-events-none absolute bottom-3 left-4 bg-white/90 border border-[#E2DFD5] rounded-lg px-3 py-2 text-xs text-[#57606A]">
            오른쪽 1단계에서 <span className="font-medium text-[#1C2127]">f&apos;(x)</span>를 먼저 구한 뒤, 이 모눈종이 위에 예상 개형을 직접 스케치하고 극값·변곡점 마커를 찍어 보세요.
          </div>
        )}
      </div>

      {/* Tangent Slider & Coordinate Telemetry Bar */}
      <div className="px-4 py-3 border-t border-[#E2DFD5] bg-white flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-1 min-w-[240px]">
          <label className="text-xs font-medium text-[#57606A] whitespace-nowrap">
            접선 위치 x ={' '}
            <span className="font-mono tabular-nums text-[#1C2127] font-semibold">
              {tangentX.toFixed(2)}
            </span>
          </label>
          <input
            type="range"
            min={bounds.xMin}
            max={bounds.xMax}
            step={0.05}
            value={tangentX}
            onChange={(e) => setTangentX(Number(e.target.value))}
            className="flex-1 accent-[#1D4ED8] cursor-pointer"
          />
        </div>

        <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-[#57606A] flex-wrap">
          {hoverMath && (
            <span>
              커서 ({hoverMath.x.toFixed(2)}, {hoverMath.y.toFixed(2)})
            </span>
          )}
          {showActualCurve && tangentInfo ? (
            <>
              <span className="text-[#1D4ED8]">
                f(x)={tangentInfo.y.toFixed(2)}
              </span>
              <span className={tangentInfo.slope >= 0 ? 'text-[#047857]' : 'text-[#B91C1C]'}>
                f&apos;(x)={tangentInfo.slope.toFixed(2)}{' '}
                {Math.abs(tangentInfo.slope) < 0.04
                  ? '◆ 기울기≈0'
                  : tangentInfo.slope > 0
                  ? '▲ 증가'
                  : '▼ 감소'}
              </span>
              {Number.isFinite(tangentInfo.concavity) && (
                <span className="text-[#B45309]">
                  f&apos;&apos;(x)={tangentInfo.concavity.toFixed(2)}{' '}
                  {Math.abs(tangentInfo.concavity) < 0.05
                    ? '◆ 변곡 후보'
                    : tangentInfo.concavity > 0
                    ? '◡ 아래로 볼록'
                    : '◠ 위로 볼록'}
                </span>
              )}
            </>
          ) : (
            <span>스케치 {strokes.length}선 · 마커 {markers.length}개 · 구간 {shadedIntervals.length}개</span>
          )}
        </div>
      </div>
    </div>
  );
};

interface MiniSketchPreviewProps {
  expression: string;
  bounds: { xMin: number; xMax: number; yMin: number; yMax: number };
  strokes: SketchStroke[];
  markers: GraphMarker[];
  shadedIntervals: ShadedInterval[];
  showReferenceCurve: boolean;
}

export const MiniSketchPreview: React.FC<MiniSketchPreviewProps> = ({
  expression,
  bounds,
  strokes,
  markers,
  shadedIntervals,
  showReferenceCurve,
}) => {
  const W = 380;
  const H = 200;
  const toPx = (x: number) => ((x - bounds.xMin) / (bounds.xMax - bounds.xMin)) * W;
  const toPy = (y: number) => ((bounds.yMax - y) / (bounds.yMax - bounds.yMin)) * H;

  const refPaths = useMemo(() => {
    if (!showReferenceCurve) return [];
    const fn = compileExpression(expression).fn;
    if (!fn) return [];
    return buildFunctionPaths(fn, bounds.xMin, bounds.xMax, bounds.yMin, bounds.yMax, W, H);
  }, [expression, bounds, showReferenceCurve]);

  const axisX = toPx(0);
  const axisY = toPy(0);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto bg-[#FAF9F5] border border-[#E2DFD5] rounded-lg block"
    >
      {/* Subtle 8x5 grid */}
      {[1, 2, 3, 4, 5, 6, 7].map((i) => (
        <line
          key={`mx-${i}`}
          x1={(W * i) / 8}
          y1={0}
          x2={(W * i) / 8}
          y2={H}
          stroke="#EBE7DC"
          strokeWidth={1}
        />
      ))}
      {[1, 2, 3, 4].map((i) => (
        <line
          key={`my-${i}`}
          x1={0}
          y1={(H * i) / 5}
          x2={W}
          y2={(H * i) / 5}
          stroke="#EBE7DC"
          strokeWidth={1}
        />
      ))}
      {axisX >= 0 && axisX <= W && (
        <line x1={axisX} y1={0} x2={axisX} y2={H} stroke="#94A3B8" strokeWidth={1.2} />
      )}
      {axisY >= 0 && axisY <= H && (
        <line x1={0} y1={axisY} x2={W} y2={axisY} stroke="#94A3B8" strokeWidth={1.2} />
      )}

      {shadedIntervals.map((iv) => {
        const x1 = toPx(iv.startX);
        const x2 = toPx(iv.endX);
        return (
          <rect
            key={iv.id}
            x={Math.min(x1, x2)}
            y={0}
            width={Math.abs(x2 - x1)}
            height={H}
            fill={INTERVAL_META[iv.trend].fill}
          />
        );
      })}

      {refPaths.map((d, i) => (
        <path
          key={`ref-${i}`}
          d={d}
          fill="none"
          stroke="#94A3B8"
          strokeWidth={1.6}
          strokeDasharray="4 3"
        />
      ))}

      {strokes.map((st) => (
        <path
          key={st.id}
          d={st.points
            .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${toPx(p.x).toFixed(1)},${toPy(p.y).toFixed(1)}`)
            .join(' ')}
          fill="none"
          stroke={st.color}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}

      {markers.map((m) => (
        <g key={m.id}>
          <circle
            cx={toPx(m.x)}
            cy={toPy(m.y)}
            r={4}
            fill="#FFFFFF"
            stroke={MARKER_META[m.kind].color}
            strokeWidth={2}
          />
          <text
            x={toPx(m.x) + 6}
            y={toPy(m.y) - 4}
            fontSize={9.5}
            fontWeight={600}
            fill={MARKER_META[m.kind].color}
          >
            {MARKER_META[m.kind].label}
          </text>
        </g>
      ))}
    </svg>
  );
};
