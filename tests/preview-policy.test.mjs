import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createPreviewCoordinator,
  DESKTOP_RETENTION_MEDIA,
  MIN_DESKTOP_DEVICE_MEMORY_GIB,
  MIN_DESKTOP_HARDWARE_CONCURRENCY,
  parseBuildPreviewMode,
  resolvePreviewMode,
} from '../src/components/three/devices/preview-policy.ts';
import { createPreviewPool } from '../src/components/three/devices/device-resources.ts';

function createFakeMediaQuery(initialMatches) {
  const listeners = new Set();
  let matches = initialMatches;
  let addCount = 0;
  let removeCount = 0;
  return {
    query: {
      get matches() {
        return matches;
      },
      addEventListener(_type, listener) {
        addCount += 1;
        listeners.add(listener);
      },
      removeEventListener(_type, listener) {
        removeCount += 1;
        listeners.delete(listener);
      },
    },
    setMatches(next) {
      matches = next;
      for (const listener of [...listeners]) listener();
    },
    stats: () => ({ activeListeners: listeners.size, addCount, removeCount }),
  };
}

describe('Preview policy resolution (8.3.1)', () => {
  it('parses build-time mode values and flags unknown values as invalid with economy fallback', () => {
    assert.equal(DESKTOP_RETENTION_MEDIA, '(min-width: 1024px) and (hover: hover) and (pointer: fine)');
    assert.equal(MIN_DESKTOP_DEVICE_MEMORY_GIB, 4);
    assert.equal(MIN_DESKTOP_HARDWARE_CONCURRENCY, 4);

    assert.deepEqual(parseBuildPreviewMode(undefined), { mode: 'auto', valid: true, raw: '' });
    assert.deepEqual(parseBuildPreviewMode(''), { mode: 'auto', valid: true, raw: '' });
    assert.deepEqual(parseBuildPreviewMode('  auto  '), { mode: 'auto', valid: true, raw: 'auto' });
    assert.deepEqual(parseBuildPreviewMode('economy'), { mode: 'economy', valid: true, raw: 'economy' });
    assert.deepEqual(parseBuildPreviewMode('desktop'), { mode: 'economy', valid: false, raw: 'desktop' });
    assert.deepEqual(parseBuildPreviewMode('bogus'), { mode: 'economy', valid: false, raw: 'bogus' });
  });

  it('resolves desktop vs economy across 1023/1024 media, hardware thresholds, missing/invalid signals, and build switches', () => {
    // Capable desktop with auto/unset build mode
    assert.equal(
      resolvePreviewMode({ buildMode: 'auto', desktopMedia: true, deviceMemory: 8, hardwareConcurrency: 8 }),
      'desktop'
    );
    assert.equal(
      resolvePreviewMode({ buildMode: '', desktopMedia: true, deviceMemory: 4, hardwareConcurrency: 4 }),
      'desktop'
    );

    // 1023px / coarse / non-hover -> desktopMedia false -> economy
    assert.equal(
      resolvePreviewMode({ buildMode: 'auto', desktopMedia: false, deviceMemory: 16, hardwareConcurrency: 16 }),
      'economy'
    );

    // Low valid hardware metrics downgrade to economy
    assert.equal(
      resolvePreviewMode({ buildMode: 'auto', desktopMedia: true, deviceMemory: 2, hardwareConcurrency: 8 }),
      'economy'
    );
    assert.equal(
      resolvePreviewMode({ buildMode: 'auto', desktopMedia: true, deviceMemory: 8, hardwareConcurrency: 2 }),
      'economy'
    );
    assert.equal(
      resolvePreviewMode({ buildMode: 'auto', desktopMedia: true, deviceMemory: 3.9, hardwareConcurrency: 4 }),
      'economy'
    );
    assert.equal(
      resolvePreviewMode({ buildMode: 'auto', desktopMedia: true, deviceMemory: 4, hardwareConcurrency: 3 }),
      'economy'
    );

    // Missing or invalid (NaN, 0, negative, Infinity) hardware signals fall back to media query
    assert.equal(resolvePreviewMode({ buildMode: 'auto', desktopMedia: true }), 'desktop');
    assert.equal(
      resolvePreviewMode({
        buildMode: 'auto',
        desktopMedia: true,
        deviceMemory: Number.NaN,
        hardwareConcurrency: 0,
      }),
      'desktop'
    );
    assert.equal(
      resolvePreviewMode({
        buildMode: 'auto',
        desktopMedia: true,
        deviceMemory: -4,
        hardwareConcurrency: Number.POSITIVE_INFINITY,
      }),
      'desktop'
    );

    // Build-time economy or unknown value always chooses economy
    assert.equal(
      resolvePreviewMode({ buildMode: 'economy', desktopMedia: true, deviceMemory: 16, hardwareConcurrency: 16 }),
      'economy'
    );
    assert.equal(
      resolvePreviewMode({ buildMode: 'invalid-mode', desktopMedia: true, deviceMemory: 16, hardwareConcurrency: 16 }),
      'economy'
    );

    // Session forcedEconomy lock overrides capable desktop
    assert.equal(
      resolvePreviewMode({
        buildMode: 'auto',
        desktopMedia: true,
        deviceMemory: 16,
        hardwareConcurrency: 16,
        forcedEconomy: true,
      }),
      'economy'
    );
  });
});

describe('Preview pool limits, batching, tie-breaking, and reentrancy (8.3.1)', () => {
  it('defaults to limit 2, supports limit 3, handles 4th card, and keeps stable tie-breaking', () => {
    const pool = createPreviewPool();
    assert.equal(pool.getLimit(), 2);
    const events = [];
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((name) =>
      pool((granted) => events.push((granted ? '+' : '-') + name))
    );

    a(true, false);
    b(true, false);
    c(true, false);
    assert.deepEqual(events, ['+a', '+b']);
    assert.equal(pool.getGrantedCount(), 2);

    // Upgrade 2 -> 3 immediately grants waiting 3rd card without any card changing state
    pool.setLimit(3);
    assert.equal(pool.getLimit(), 3);
    assert.deepEqual(events.slice(2), ['+c']);
    assert.equal(pool.getGrantedCount(), 3);

    // 4th offscreen card stays queued; making 4th visible preempts lowest-priority offscreen owner in order
    d(true, false);
    assert.deepEqual(events.slice(3), []);
    d(true, true);
    assert.deepEqual(events.slice(3), ['-c', '+d']);
    assert.equal(pool.getGrantedCount(), 3);

    // Downgrade 3 -> 2 revokes excess card immediately while keeping visible + earliest owner
    pool.setLimit(2);
    assert.deepEqual(events.slice(5), ['-b']);
    assert.equal(pool.getGrantedCount(), 2);
  });

  it('batch-removes multiple cards and revokes every loser before granting any new winner', () => {
    const pool = createPreviewPool(3);
    const events = [];
    const liveAtCallback = [];
    let live = 0;

    const make = (name) =>
      pool((granted) => {
        live += granted ? 1 : -1;
        liveAtCallback.push(live);
        events.push((granted ? '+' : '-') + name);
      });

    const a = make('a');
    const b = make('b');
    const c = make('c');
    const d = make('d');

    a(true, true);
    b(true, true);
    c(true, true);
    d(true, false);
    assert.deepEqual(events, ['+a', '+b', '+c']);
    assert.equal(Math.max(...liveAtCallback), 3);

    // Downgrade 3 -> 2 while removing a & b in a single batch and promoting d
    events.length = 0;
    liveAtCallback.length = 0;
    pool.batch(() => {
      pool.setLimit(2);
      a(false, false);
      b(false, false);
      d(true, true);
    });
    assert.deepEqual(events, ['-a', '-b', '+d']);
    assert.ok(Math.max(...liveAtCallback) <= 2, 'Live grants must never exceed downgraded limit 2');
    assert.equal(pool.getGrantedCount(), 2);

    // Idempotent release of already-released cards produces no extra callbacks
    events.length = 0;
    a(false, false);
    a(false, false);
    b(false, false);
    assert.deepEqual(events, []);
  });

  it('handles synchronous reentrant mutations during revoke and grant callbacks without stale grants', () => {
    const pool = createPreviewPool(2);
    const events = [];
    let cReq;
    let dReq;

    const aReq = pool((granted) => {
      events.push((granted ? '+' : '-') + 'a');
      // When a is revoked, synchronously withdraw c before c can be granted!
      if (!granted) cReq(false, false);
    });
    const bReq = pool((granted) => events.push((granted ? '+' : '-') + 'b'));
    cReq = pool((granted) => events.push((granted ? '+' : '-') + 'c'));
    dReq = pool((granted) => {
      events.push((granted ? '+' : '-') + 'd');
      // Synchronous failure during grant must immediately release d without leaving it stuck granted
      if (granted && events.filter((e) => e === '+d').length === 1) {
        dReq(false, false);
      }
    });
    const eReq = pool((granted) => events.push((granted ? '+' : '-') + 'e'));

    aReq(true, false);
    bReq(true, true);
    cReq(true, false);
    dReq(true, false);
    eReq(true, false);
    assert.deepEqual(events, ['+a', '+b']);

    // Release a -> a's revoke withdraws c -> d gets granted and synchronously fails -> e gets granted cleanly!
    events.length = 0;
    aReq(false, false);
    assert.deepEqual(events, ['-a', '+d', '-d', '+e']);
    assert.equal(pool.getGrantedCount(), 2);
  });
});

describe('Shared preview runtime coordinator (8.3.1)', () => {
  it('attaches one media listener on first subscribe, batches mode transitions, and resets to limit 2 on last unsubscribe', async () => {
    const fakeMedia = createFakeMediaQuery(true);
    let hardware = { deviceMemory: 8, hardwareConcurrency: 8 };
    const runtime = createPreviewCoordinator(createPreviewPool(2), {
      buildMode: 'auto',
      matchMedia: () => fakeMedia.query,
      getHardware: () => hardware,
    });

    assert.equal(fakeMedia.stats().activeListeners, 0);
    assert.equal(runtime.getLimit(), 2);

    const events = [];
    const cards = ['graphrag', 'glasses', 'reactivities'].map((slug) => {
      let near = false;
      let visible = false;
      let hasFrame = false;
      let active = false;
      let granted = false;

      const request = runtime.pool((nextGranted) => {
        granted = nextGranted;
        events.push(`${nextGranted ? '+' : '-'}${slug}`);
        if (!nextGranted) {
          hasFrame = false;
          active = false;
        }
      });

      const compute = () => {
        const retained = runtime.getMode() === 'desktop' && hasFrame && granted;
        const eligible = near || retained;
        return { eligible, active: eligible && visible };
      };

      const sub = {
        updateEligibility() {
          const next = compute();
          request(next.eligible, next.active);
        },
        syncDevice() {
          const next = compute();
          active = granted && next.active;
        },
      };

      const unsub = runtime.subscribe(sub);
      return {
        slug,
        setPosition(nextNear, nextVisible) {
          near = nextNear;
          visible = nextVisible;
          sub.updateEligibility();
          sub.syncDevice();
        },
        markReady() {
          assert.equal(granted, true);
          hasFrame = true;
          sub.updateEligibility();
          sub.syncDevice();
        },
        isGranted: () => granted,
        isActive: () => active,
        unsub,
      };
    });

    // Only ONE media listener for all 3 cards, and desktop limit is 3.
    assert.equal(fakeMedia.stats().activeListeners, 1);
    assert.equal(fakeMedia.stats().addCount, 1);
    assert.equal(runtime.getMode(), 'desktop');
    assert.equal(runtime.getLimit(), 3);

    // Visit all 3 cards sequentially and scroll away from each: desktop retains all 3 with 0 active when offscreen.
    for (const card of cards) {
      card.setPosition(true, true);
      card.markReady();
      card.setPosition(false, false);
    }
    assert.equal(runtime.getGrantedCount(), 3);
    assert.deepEqual(cards.map((c) => c.isGranted()), [true, true, true]);
    assert.deepEqual(cards.map((c) => c.isActive()), [false, false, false]);

    // Downgrade desktop -> economy (1024 -> 1023) while all 3 are offscreen: revokes ALL 3 in one batch!
    events.length = 0;
    fakeMedia.setMatches(false);
    assert.equal(runtime.getMode(), 'economy');
    assert.equal(runtime.getLimit(), 2);
    assert.equal(runtime.getGrantedCount(), 0);
    assert.deepEqual(events, ['-graphrag', '-glasses', '-reactivities']);

    // Upgrade back to desktop (1023 -> 1024): offscreen cards without hasFrame are NOT loaded!
    events.length = 0;
    fakeMedia.setMatches(true);
    assert.equal(runtime.getMode(), 'desktop');
    assert.equal(runtime.getLimit(), 3);
    assert.equal(runtime.getGrantedCount(), 0);
    assert.deepEqual(events, []);

    // All 3 visible simultaneously -> downgrade to economy caps strictly at 2!
    for (const card of cards) {
      card.setPosition(true, true);
      card.markReady();
    }
    assert.equal(runtime.getGrantedCount(), 3);
    events.length = 0;
    runtime.lockEconomy();
    assert.equal(runtime.isEconomyLocked(), true);
    assert.equal(runtime.getMode(), 'economy');
    assert.equal(runtime.getLimit(), 2);
    assert.equal(runtime.getGrantedCount(), 2);
    assert.deepEqual(events, ['-reactivities']);

    // Unsubscribe is idempotent; last unsubscribe removes the single listener, resets limit to 2 and clears lock.
    cards[0].unsub();
    cards[0].unsub();
    assert.equal(fakeMedia.stats().activeListeners, 1);
    cards[1].unsub();
    cards[2].unsub();
    cards[2].unsub();
    assert.equal(fakeMedia.stats().activeListeners, 0);
    assert.equal(fakeMedia.stats().removeCount, 1);
    assert.equal(runtime.getLimit(), 2);
    assert.equal(runtime.isEconomyLocked(), false);

    // Low hardware on fresh subscribe picks economy even when media matches desktop.
    hardware = { deviceMemory: 2, hardwareConcurrency: 8 };
    const unsubLow = runtime.subscribe({ updateEligibility() {}, syncDevice() {} });
    assert.equal(runtime.getMode(), 'economy');
    assert.equal(runtime.getLimit(), 2);
    unsubLow();

    // Context slot waiter blocks over-limit acquisition while a context is draining and wakes on loss.
    let lost = false;
    const listeners = new Set();
    const fakeCtx = {
      isContextLost: () => lost,
      canvas: {
        addEventListener(_type, fn) {
          listeners.add(fn);
        },
      },
    };
    const fakeCtx2 = { isContextLost: () => false, canvas: null };
    runtime.registerContext(fakeCtx);
    runtime.registerContext(fakeCtx2);
    runtime.releaseContext(fakeCtx, true); // draining, not lost yet -> live count still 2 == limit 2
    assert.equal(runtime.getLiveContextCount(), 2);

    const waitPromise = runtime.acquireContextSlot(new AbortController().signal);
    lost = true;
    for (const fn of listeners) fn();
    const reservation = await waitPromise;
    assert.ok(reservation && reservation.isValid());
    assert.equal(runtime.getReservedSlotCount(), 1);
    assert.equal(runtime.getLiveContextCount(), 1);
    assert.equal(runtime.getTotalBudgetUsage(), 2);
    reservation.release();
    assert.equal(runtime.getReservedSlotCount(), 0);
  });
});

function createTrackedFakeContext() {
  let lost = false;
  const listeners = new Set();
  return {
    ctx: {
      isContextLost: () => lost,
      canvas: {
        addEventListener(_type, fn) {
          listeners.add(fn);
        },
      },
    },
    lose() {
      if (lost) return;
      lost = true;
      for (const fn of [...listeners]) {
        listeners.delete(fn);
        fn();
      }
    },
  };
}

const flushMacrotask = () => new Promise((r) => setTimeout(r, 20));

describe('WebGL context slot reservation, limit downgrade convergence & Home session lock (8.3.1)', () => {
  it('strictly wakes 1 FIFO waiter per freed slot without oversubscribing active + draining + reserved', async () => {
    const pool = createPreviewPool(2);
    const runtime = createPreviewCoordinator(pool);
    const d1 = createTrackedFakeContext();
    const d2 = createTrackedFakeContext();
    runtime.registerContext(d1.ctx);
    runtime.registerContext(d2.ctx);
    runtime.releaseContext(d1.ctx, true);
    runtime.releaseContext(d2.ctx, true);
    assert.equal(runtime.getDrainingContextCount(), 2);
    assert.equal(runtime.getTotalBudgetUsage(), 2);

    let r1 = null;
    let r2 = null;
    const p1 = runtime.acquireContextSlot(new AbortController().signal).then((res) => {
      r1 = res;
      return res;
    });
    const p2 = runtime.acquireContextSlot(new AbortController().signal).then((res) => {
      r2 = res;
      return res;
    });

    // Free only d1 -> ONLY waiter 1 wakes with a sync reservation; waiter 2 remains pending.
    d1.lose();
    await flushMacrotask();
    assert.ok(r1 && r1.isValid());
    assert.equal(r2, null);
    assert.equal(runtime.getDrainingContextCount(), 1);
    assert.equal(runtime.getReservedSlotCount(), 1);
    assert.equal(runtime.getTotalBudgetUsage(), 2);

    // Waiter 1 claims its real context -> total remains 2, waiter 2 still pending.
    const n1 = createTrackedFakeContext();
    assert.equal(r1.claim(n1.ctx), true);
    await flushMacrotask();
    assert.equal(r2, null);
    assert.equal(runtime.getActiveContextCount(), 1);
    assert.equal(runtime.getDrainingContextCount(), 1);
    assert.equal(runtime.getReservedSlotCount(), 0);
    assert.equal(runtime.getTotalBudgetUsage(), 2);

    // Free d2 -> waiter 2 wakes now and claims cleanly.
    d2.lose();
    await p1;
    await p2;
    assert.ok(r2 && r2.isValid());
    const n2 = createTrackedFakeContext();
    assert.equal(r2.claim(n2.ctx), true);
    assert.equal(runtime.getActiveContextCount(), 2);
    assert.equal(runtime.getTotalBudgetUsage(), 2);
  });

  it('wakes the second waiter immediately when the first waiter aborts after wakeup or releases idempotently', async () => {
    const pool = createPreviewPool(2);
    const runtime = createPreviewCoordinator(pool);
    const d1 = createTrackedFakeContext();
    const d2 = createTrackedFakeContext();
    runtime.registerContext(d1.ctx);
    runtime.registerContext(d2.ctx);
    runtime.releaseContext(d1.ctx, true);
    runtime.releaseContext(d2.ctx, true);

    // Case A: abort waiter 1 in the same tick right after d1 wakes it (before claim).
    const ac1 = new AbortController();
    let r2 = null;
    const p1 = runtime.acquireContextSlot(ac1.signal);
    const p2 = runtime.acquireContextSlot(new AbortController().signal).then((res) => {
      r2 = res;
      return res;
    });

    d1.lose();
    ac1.abort();
    await flushMacrotask();
    const res1 = await p1;
    assert.ok(res1 && !res1.isValid());
    assert.equal(res1.claim(createTrackedFakeContext().ctx), false);
    assert.ok(r2 && r2.isValid());
    assert.equal(runtime.getReservedSlotCount(), 1);
    assert.equal(runtime.getTotalBudgetUsage(), 2);

    // Case B: idempotent double-release of r2 wakes waiter 3 exactly once (simulating getContext null/throw).
    let r3 = null;
    const p3 = runtime.acquireContextSlot(new AbortController().signal).then((res) => {
      r3 = res;
      return res;
    });
    r2.release();
    r2.release();
    await flushMacrotask();
    await p2;
    await p3;
    assert.ok(r3 && r3.isValid());
    assert.equal(runtime.getReservedSlotCount(), 1);
    assert.equal(runtime.getTotalBudgetUsage(), 2);
    r3.release();
    d2.lose();
    assert.equal(runtime.getTotalBudgetUsage(), 0);
  });

  it('converges safely on limit downgrade 3 -> 2 while 3 active contexts drain asynchronously with zero new allocations', async () => {
    const fakeMedia = createFakeMediaQuery(true);
    const pool = createPreviewPool(2);
    const runtime = createPreviewCoordinator(pool, {
      buildMode: 'auto',
      matchMedia: () => fakeMedia.query,
      getHardware: () => ({ deviceMemory: 8, hardwareConcurrency: 8 }),
    });

    const contexts = [];
    const cards = ['a', 'b', 'c'].map(() => {
      let ownCtx = null;
      const req = runtime.pool((granted) => {
        if (!granted && ownCtx) {
          // Simulate async GPU context loss when revoked by downgrade.
          runtime.releaseContext(ownCtx.ctx, true);
          ownCtx = null;
        }
      });
      const sub = {
        updateEligibility() {
          req(true, true);
        },
        syncDevice() {},
      };
      const unsub = runtime.subscribe(sub);
      return {
        attach(tracked) {
          ownCtx = tracked;
          contexts.push(tracked);
          req(true, true);
          runtime.registerContext(tracked.ctx);
        },
        unsub,
      };
    });

    assert.equal(runtime.getLimit(), 3);
    for (const card of cards) card.attach(createTrackedFakeContext());
    assert.equal(runtime.getActiveContextCount(), 3);
    assert.equal(runtime.getDrainingContextCount(), 0);
    assert.equal(runtime.getReservedSlotCount(), 0);

    // Downgrade limit 3 -> 2 while GPU delays context loss on the revoked 3rd scene.
    let allocatedAfterDowngrade = 0;
    const waiterPromise = runtime.acquireContextSlot(new AbortController().signal).then((res) => {
      if (res) allocatedAfterDowngrade += 1;
      return res;
    });

    fakeMedia.setMatches(false);
    await flushMacrotask();
    assert.equal(runtime.getLimit(), 2);
    assert.equal(runtime.getActiveContextCount(), 2);
    assert.equal(runtime.getDrainingContextCount(), 1);
    assert.equal(runtime.getReservedSlotCount(), 0);
    assert.equal(runtime.getTotalBudgetUsage(), 3);
    assert.equal(allocatedAfterDowngrade, 0);

    // Once the draining context finishes losing, total converges to 2 (still == limit, so still 0 new allocations).
    contexts[2].lose();
    await flushMacrotask();
    assert.equal(runtime.getActiveContextCount(), 2);
    assert.equal(runtime.getDrainingContextCount(), 0);
    assert.equal(runtime.getTotalBudgetUsage(), 2);
    assert.equal(allocatedAfterDowngrade, 0);

    // Only when one active context releases below limit (1 < 2) does the waiter receive 1 reservation.
    contexts[0].lose();
    runtime.releaseContext(contexts[0].ctx, false);
    const grantedWaiter = await waiterPromise;
    assert.ok(grantedWaiter && grantedWaiter.isValid());
    assert.equal(allocatedAfterDowngrade, 1);
    assert.equal(runtime.getTotalBudgetUsage(), 2);

    grantedWaiter.release();
    contexts[1].lose();
    runtime.releaseContext(contexts[1].ctx, false);
    for (const card of cards) card.unsub();
  });

  it('invalidates excess unclaimed reservations on limit drop and tracks abandoned contexts while draining', async () => {
    const pool = createPreviewPool(3);
    const runtime = createPreviewCoordinator(pool);
    const active1 = createTrackedFakeContext();
    const draining1 = createTrackedFakeContext();
    runtime.registerContext(active1.ctx);
    runtime.registerContext(draining1.ctx);
    runtime.releaseContext(draining1.ctx, true);

    const res = await runtime.acquireContextSlot(new AbortController().signal);
    assert.ok(res && res.isValid());
    assert.equal(runtime.getReservedSlotCount(), 1);
    assert.equal(runtime.getTotalBudgetUsage(), 3);

    // Dropping pool limit 3 -> 2 immediately invalidates the unclaimed reservation.
    pool.setLimit(2);
    assert.equal(res.isValid(), false);
    assert.equal(res.claim(createTrackedFakeContext().ctx), false);
    assert.equal(runtime.getReservedSlotCount(), 0);
    assert.equal(runtime.getTotalBudgetUsage(), 2);

    // abandonContext() keeps an asynchronously-losing unclaimed context in drainingContexts
    // BEFORE releasing reservation so queued waiters never wake prematurely.
    draining1.lose(); // total drops to 1 < 2
    const res2 = await runtime.acquireContextSlot(new AbortController().signal);
    assert.ok(res2 && res2.isValid());
    assert.equal(runtime.getTotalBudgetUsage(), 2);

    let prematureWake = false;
    const queued = runtime.acquireContextSlot(new AbortController().signal).then((r) => {
      if (r) prematureWake = true;
      return r;
    });

    const abandoned = createTrackedFakeContext();
    runtime.abandonContext(abandoned.ctx, true, res2);
    await flushMacrotask();
    assert.equal(runtime.getDrainingContextCount(), 1);
    assert.equal(runtime.getReservedSlotCount(), 0);
    assert.equal(runtime.getTotalBudgetUsage(), 2);
    assert.equal(prematureWake, false);

    // Once the abandoned context actually loses, the queued waiter wakes cleanly.
    abandoned.lose();
    const woke = await queued;
    assert.ok(woke && woke.isValid());
    assert.equal(prematureWake, true);
    woke.release();
    active1.lose();
    runtime.releaseContext(active1.ctx, false);
  });

  it('preserves economy lock across full subscribe teardown/re-subscribe on same Home and resets when session unmounts', () => {
    const fakeMedia = createFakeMediaQuery(true);
    const runtime = createPreviewCoordinator(createPreviewPool(2), {
      buildMode: 'auto',
      matchMedia: () => fakeMedia.query,
      getHardware: () => ({ deviceMemory: 8, hardwareConcurrency: 8 }),
    });

    // Simulate 3 mounted DeviceStage instances on Home.
    const releaseSessions = [runtime.retainSession(), runtime.retainSession(), runtime.retainSession()];
    const unsubs = [
      runtime.subscribe({ updateEligibility() {}, syncDevice() {} }),
      runtime.subscribe({ updateEligibility() {}, syncDevice() {} }),
      runtime.subscribe({ updateEligibility() {}, syncDevice() {} }),
    ];

    assert.equal(runtime.getMode(), 'desktop');
    assert.equal(runtime.getLimit(), 3);

    // Context loss while holding 3 locks economy.
    runtime.lockEconomy();
    assert.equal(runtime.isEconomyLocked(), true);
    assert.equal(runtime.getMode(), 'economy');
    assert.equal(runtime.getLimit(), 2);

    // Toggle prefers-reduced-motion: ALL subscribers unsubscribe, then 2 re-subscribe on SAME Home.
    for (const unsub of unsubs) unsub();
    assert.equal(fakeMedia.stats().activeListeners, 0);
    assert.equal(runtime.isEconomyLocked(), true);

    const resub1 = runtime.subscribe({ updateEligibility() {}, syncDevice() {} });
    const resub2 = runtime.subscribe({ updateEligibility() {}, syncDevice() {} });
    assert.equal(runtime.isEconomyLocked(), true);
    assert.equal(runtime.getMode(), 'economy');
    assert.equal(runtime.getLimit(), 2);

    // Leave Home -> all session mounts unmount -> economy lock resets cleanly.
    resub1();
    resub2();
    for (const rel of releaseSessions) rel();
    assert.equal(runtime.isEconomyLocked(), false);

    // Return to Home -> fresh mount gets desktop retention limit 3 again.
    const freshSession = runtime.retainSession();
    const freshSub = runtime.subscribe({ updateEligibility() {}, syncDevice() {} });
    assert.equal(runtime.getMode(), 'desktop');
    assert.equal(runtime.getLimit(), 3);
    freshSub();
    freshSession();
  });
});
