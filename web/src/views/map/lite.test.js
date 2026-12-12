import { afterEach, expect, it, vi } from 'vitest';
import { parseGraph, makeVisibility, defaultFilters } from './graph-data.js';
import { readPalette } from './palette.js';
import { MapRenderer } from './lite-renderer.js';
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
