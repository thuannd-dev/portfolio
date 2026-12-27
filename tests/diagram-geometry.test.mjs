import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeFitDimensions,
  computeFocusPan,
  parseViewBox,
} from '../src/components/mdx/architecture/diagram-geometry.ts';

describe('Architecture diagram pure geometry helpers', () => {
  it('parses valid viewBox strings and falls back safely on malformed input', () => {
    assert.deepEqual(parseViewBox('0 0 840 342'), { x: 0, y: 0, width: 840, height: 342 });
    assert.deepEqual(parseViewBox('10 20 900 400'), { x: 10, y: 20, width: 900, height: 400 });
    assert.deepEqual(parseViewBox('invalid'), { x: 0, y: 0, width: 840, height: 356 });
  });

  it('constrains both width and height on short landscape viewports (844x390 fullscreen)', () => {
    const dims = computeFitDimensions({
      stageWidth: 794,
      stageHeight: 154,
      viewBoxWidth: 840,
      viewBoxHeight: 356,
      paddingX: 4,
      paddingY: 4,
      maxWidth: 1160,
      constrainHeight: true,
    });

    assert.ok(dims.height <= 150, `Expected height <= 150px inside 154px stage, got ${dims.height}`);
    assert.ok(dims.width <= 790, `Expected width <= 790px inside 794px stage, got ${dims.width}`);
    const aspectDiff = Math.abs(dims.width / dims.height - 840 / 356);
    assert.ok(aspectDiff < 0.05, `Aspect ratio drifted by ${aspectDiff}`);
  });

  it('fits cleanly on portrait mobile (390x844) and desktop (1366x768) fullscreen stages', () => {
    const portrait = computeFitDimensions({
      stageWidth: 350,
      stageHeight: 540,
      viewBoxWidth: 840,
      viewBoxHeight: 356,
      paddingX: 4,
      paddingY: 4,
      maxWidth: 1160,
      constrainHeight: true,
    });
    assert.ok(portrait.width <= 346, `Portrait width ${portrait.width} exceeded 346`);
    assert.ok(portrait.height <= 536, `Portrait height ${portrait.height} exceeded 536`);

    const desktop = computeFitDimensions({
      stageWidth: 1240,
      stageHeight: 500,
      viewBoxWidth: 840,
      viewBoxHeight: 356,
      paddingX: 4,
      paddingY: 4,
      maxWidth: 1160,
      constrainHeight: true,
    });
    assert.ok(desktop.width <= 1160, `Desktop width ${desktop.width} exceeded maxWidth 1160`);
    assert.ok(desktop.height <= 496, `Desktop height ${desktop.height} exceeded 496`);
  });

  it('computes bounded pan offsets for corner and center nodes during Locate', () => {
    const vb = parseViewBox('0 0 840 356');
    const centerPan = computeFocusPan({
      node: { x: 370, y: 148, w: 100, h: 60 },
      viewBox: vb,
      baseWidth: 760,
      baseHeight: 322,
      stageWidth: 800,
      stageHeight: 400,
      focusScale: 1.6,
    });
    assert.ok(Math.abs(centerPan.x) <= 2, `Center node X pan should be ~0, got ${centerPan.x}`);
    assert.ok(Math.abs(centerPan.y) <= 2, `Center node Y pan should be ~0, got ${centerPan.y}`);

    const topLeftPan = computeFocusPan({
      node: { x: 18, y: 30, w: 150, h: 72 },
      viewBox: vb,
      baseWidth: 760,
      baseHeight: 322,
      stageWidth: 800,
      stageHeight: 400,
      focusScale: 1.6,
    });
    assert.ok(topLeftPan.x > 0, `Top-left node should pan right (x > 0), got ${topLeftPan.x}`);
    assert.ok(topLeftPan.y > 0, `Top-left node should pan down (y > 0), got ${topLeftPan.y}`);

    const bottomRightPan = computeFocusPan({
      node: { x: 660, y: 250, w: 150, h: 72 },
      viewBox: vb,
      baseWidth: 760,
      baseHeight: 322,
      stageWidth: 800,
      stageHeight: 400,
      focusScale: 1.6,
    });
    assert.ok(bottomRightPan.x < 0, `Bottom-right node should pan left (x < 0), got ${bottomRightPan.x}`);
    assert.ok(bottomRightPan.y < 0, `Bottom-right node should pan up (y < 0), got ${bottomRightPan.y}`);
  });
});
