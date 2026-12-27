import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeFitDimensions,
  computeRevealDelta,
  resolveRevealScale,
  computeFocusPan,
  computeFocusScale,
  parseViewBox,
  projectNodeRect,
} from '../src/components/mdx/architecture/diagram-geometry.ts';
import { PROJECT_DIAGRAMS } from '../src/components/mdx/architecture/diagram-configs.ts';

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

describe('Navigation in real diagram views', () => {
  for (const view of Object.values(PROJECT_DIAGRAMS).flatMap(config => config.views)) {
    it(`fits every ${view.id} node at each requested zoom`, () => {
      const viewBox = parseViewBox(view.viewBox);
      for (const [stageWidth, stageHeight, baseWidth] of [
        [316, Math.round(620 * viewBox.height / viewBox.width), 620],
        [340, 422, 336],
        [778, 164, Math.floor(160 * viewBox.width / viewBox.height)],
      ]) {
        const baseHeight = Math.round(baseWidth * viewBox.height / viewBox.width);
        for (const node of view.nodes) {
          const layout = { viewBox, node, stageWidth, stageHeight, baseWidth, baseHeight };
          for (const zoom of [0.65, 1, 1.2, 1.6, 2.4]) {
            const focusScale = resolveRevealScale(zoom, layout);
            assert.ok(focusScale <= zoom && focusScale >= 0.65);
            const params = { ...layout, focusScale };
            const pan = computeFocusPan(params);
            const r = projectNodeRect({ ...params, pan });
            assert.ok(Math.min(r.left, stageWidth - r.right, r.top, stageHeight - r.bottom) >= -1,
              `${node.id} at ${zoom}: ${JSON.stringify(r)}`);
          }
        }
      }
    });
  }

  it('moves only the overflowing edge and centers oversized targets', () => {
    assert.equal(computeRevealDelta(10, 40, 100), 0);
    assert.equal(computeRevealDelta(-10, 40, 100), 18);
    assert.equal(computeRevealDelta(10, 109, 130), 0);
    assert.equal(computeRevealDelta(36, 109, 100), -17);
    assert.equal(computeRevealDelta(-5, 125, 100), -10);
  });

  it('handles scrolling, degenerate boxes and targets too large even at minimum zoom', () => {
    const params = {
      viewBox: parseViewBox('0 0 620 250'),
      node: { x: 500, y: 30, w: 110, h: 50 },
      stageWidth: 316, stageHeight: 250, baseWidth: 620, baseHeight: 250,
    };
    const left = 145;
    const r = projectNodeRect({ ...params, focusScale: 1, pan: { x: 0, y: 0 } });
    const dx = computeRevealDelta(r.left - left, r.right - left, params.stageWidth);
    assert.equal(left - dx, 302);
    assert.equal(resolveRevealScale(1.2, { ...params, stageHeight: 0 }), 1.2);
    assert.equal(resolveRevealScale(1.6, { ...params, stageWidth: 40 }), 0.65);
    const fit = computeFitDimensions({ stageWidth: 320, stageHeight: 64, viewBoxWidth: 840,
      viewBoxHeight: 356, paddingY: 4, constrainHeight: true });
    assert.ok(fit.height > 0 && fit.height <= 60);
  });

  it('uses the real origin and leaves unmeasured boxes alone', () => {
    const params = {
      viewBox: parseViewBox('10 20 840 356'),
      node: { x: 366, y: 46, w: 246, h: 72 },
      stageWidth: 316, stageHeight: 263, baseWidth: 620, baseHeight: 263,
      originX: 130, originY: 131.5,
    };
    assert.equal(resolveRevealScale(2.4, { ...params, baseWidth: 0 }), 2.4);
    const focusScale = resolveRevealScale(2.4, params);
    assert.equal(focusScale, 1.65);
    const pan = computeFocusPan({ ...params, focusScale });
    const r = projectNodeRect({ ...params, focusScale, pan });
    assert.ok(Math.abs((r.left + r.right) / 2 - params.stageWidth / 2) < 1);
  });
});
