import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeFitDimensions,
  computeFocusPan,
  computeFocusScale,
  parseViewBox,
  projectNodeRect,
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

  it('keeps first, middle, and corner nodes 100% inside a 316px mobile inline stage when SVG is min-w-[620px]', () => {
    const vb = parseViewBox('0 0 840 356');
    const stageWidth = 316;
    const stageHeight = 263;
    const baseWidth = 620;
    const baseHeight = 263;
    const focusScale = computeFocusScale(stageWidth, baseWidth, false);
    assert.equal(focusScale, 1.2);

    const testNodes = [
      { label: 'top-left', x: 20, y: 26, w: 148, h: 68 },
      { label: 'center', x: 344, y: 140, w: 156, h: 72 },
      { label: 'bottom-left (oidc)', x: 24, y: 264, w: 162, h: 66 },
      { label: 'bottom-right (bedrock/serilog)', x: 668, y: 256, w: 152, h: 70 },
    ];

    for (const node of testNodes) {
      const pan = computeFocusPan({
        node,
        viewBox: vb,
        baseWidth,
        baseHeight,
        stageWidth,
        stageHeight,
        focusScale,
      });
      const projected = projectNodeRect({
        node,
        viewBox: vb,
        baseWidth,
        baseHeight,
        stageWidth,
        stageHeight,
        focusScale,
        pan,
      });

      assert.ok(
        projected.left >= -1 && projected.right <= stageWidth + 1,
        `${node.label}: projected X [${projected.left}, ${projected.right}] clipped outside [0, ${stageWidth}]`
      );
      assert.ok(
        projected.top >= -1 && projected.bottom <= stageHeight + 1,
        `${node.label}: projected Y [${projected.top}, ${projected.bottom}] clipped outside [0, ${stageHeight}]`
      );
    }
  });
});
