import { afterEach, expect, it, vi } from 'vitest';
import { coreNodes, parseGraph, makeVisibility, defaultFilters } from './graph-data.js';
import { readPalette } from './palette.js';
import { MapRenderer, labelBudget, labelOrder } from './lite-renderer.js';
import { initialLight, preferLight, saveLight } from './map-mode.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.removeItem('wordroom.map.light');
});

it('detects constrained devices and remembers an explicit choice', () => {
  expect(preferLight({deviceMemory: 2})).toBe(true);
  expect(preferLight({hardwareConcurrency: 4})).toBe(true);
  expect(preferLight({connection:{saveData:true}})).toBe(true);
  expect(preferLight({})).toBe(false);
  saveLight(true);
  expect(initialLight()).toBe(true);
  saveLight(false);
  expect(initialLight()).toBe(false);
});

it('coalesces updates, caps the backing store and respects masks and selection without WebGL', () => {
  const ctx = {setTransform:vi.fn(), fillRect:vi.fn(), beginPath:vi.fn(), moveTo:vi.fn(), lineTo:vi.fn(),
    stroke:vi.fn(), arc:vi.fn(), fill:vi.fn(), measureText:()=>({width:42}), fillText:vi.fn()};
  const getContext = vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(ctx);
  const frames = [];
  vi.stubGlobal('requestAnimationFrame',fn=>frames.push(fn));
  vi.stubGlobal('cancelAnimationFrame',vi.fn());
  const container = document.createElement('div');
  Object.defineProperties(container,{clientWidth:{value:2400}, clientHeight:{value:1600}});
  const g = parseGraph({nodes:[['A1:one',0,0,2,0],['B1:two',10,10,2,2]],edges:[[0,1,0]]});
  const map = new MapRenderer(container,null,g,readPalette(null),{font:'sans-serif',onHover:vi.fn()});
  expect(getContext).toHaveBeenCalledWith('2d',{alpha:false});
  expect(map.canvas.width*map.canvas.height).toBeLessThan(1610000);
  map.setVisibility(makeVisibility(g,defaultFilters()));
  map.select(0);
  map.setColorMode('level');
  expect(frames).toHaveLength(1);
  frames.shift()();
  expect(ctx.stroke).toHaveBeenCalledOnce();
  expect(frames).toHaveLength(0);
  expect(map.nearest({x:map.px(10),y:map.py(10)},10)).toBe(1);
  map.setVisibility(makeVisibility(g,{...defaultFilters(),levels:new Set(['A1'])}));
  frames.shift()();
  expect(ctx.stroke).toHaveBeenCalledOnce();
  expect(map.nearest({x:map.px(10),y:map.py(10)},10)).toBe(-1);
  map.focusNode(0);
  map.zoomIn();
  frames.shift()();
  expect(map.nearest({x:1200,y:800},10)).toBe(0);
  map.kill();
  expect(container.children.length).toBe(0);
  expect(map.abort.signal.aborted).toBe(true);
});

it('spreads word labels over the whole canvas instead of the top rows', () => {
  const cells = [];
  for (let y = 0; y < 900; y += 10) for (let x = 0; x < 1200; x += 12) cells.push({ i: cells.length, x, y, size: (x * 7 + y * 13) % 5 });
  const first = labelOrder(cells).slice(0, labelBudget(1200, 900));
  const rows = [0, 1, 2].map((r) => first.filter((c) => c.y >= r * 300 && c.y < (r + 1) * 300).length);
  expect(Math.min(...rows)).toBeGreaterThan(25);
  expect(labelBudget(300, 300)).toBe(24);
});

it('frames the dense part of the map, not the far ring of unlinked words', () => {
  const nodes = [];
  for (let i = 0; i < 1000; i++) nodes.push([`A1:w${i}`, Math.cos(i) * (i < 980 ? 10 : 500), Math.sin(i) * (i < 980 ? 10 : 500), 2, 0]);
  const g = parseGraph({ nodes, edges: [] });
  const core = coreNodes(g);
  expect(core.length).toBeGreaterThan(940);
  expect(core.every((i) => i < 980)).toBe(true);
});
