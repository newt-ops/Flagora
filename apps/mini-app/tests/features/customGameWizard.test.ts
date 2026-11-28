import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { COUNTRIES, type Continent } from '@flagora/core';
import { getContinentAtlasMeta } from '../../src/features/play/continentMapHelpers.js';
import {
  SLOTS_MIN,
  SLOTS_MAX,
  SLOTS_STEP,
  FLAG_COUNT_MIN,
  FLAG_COUNT_MAX,
  FLAG_COUNT_STEP,
  DURATION_MIN,
  DURATION_MAX,
  DURATION_STEP,
  STOPWATCH_CIRCUMFERENCE,
  clampAndSnapValue,
  getScrubberPercent,
  getPlayerSlotTierInfo,
  getVisibleAvatarCount,
  getFlagTierInfo,
  getFannedDeckCount,
  getPaceIndicator,
  getStopwatchDashOffset,
} from '../../src/features/play/customGameWizardHelpers.js';
import { CustomGameModal } from '../../src/features/play/CustomGameModal.js';
import { GroupBattleCustomModal } from '../../src/features/battle/GroupBattleCustomModal.js';

describe('customGameWizardHelpers', () => {
  it('provides valid atlas coordinates and sovereign sample flags without il', () => {
    const continents: Continent[] = ['world', 'africa', 'asia', 'europe', 'americas', 'oceania'];
    const validIsoSet = new Set(COUNTRIES.map((c) => c.isoCode.toLowerCase()));

    for (const continent of continents) {
      const meta = getContinentAtlasMeta(continent);
      assert.ok(meta.coords.length > 0);
      assert.equal(meta.sampleIsoCodes.length, 5);
      for (const code of meta.sampleIsoCodes) {
        assert.notEqual(code.toLowerCase(), 'il');
        assert.ok(validIsoSet.has(code.toLowerCase()), `Invalid ISO code: ${code}`);
      }
    }
  });

  it('clamps and snaps scrubber values within configured bounds', () => {
    assert.equal(clampAndSnapValue(1, SLOTS_MIN, SLOTS_MAX, SLOTS_STEP), 2);
    assert.equal(clampAndSnapValue(9.6, SLOTS_MIN, SLOTS_MAX, SLOTS_STEP), 10);
    assert.equal(clampAndSnapValue(25, SLOTS_MIN, SLOTS_MAX, SLOTS_STEP), 20);

    assert.equal(clampAndSnapValue(2, FLAG_COUNT_MIN, FLAG_COUNT_MAX, FLAG_COUNT_STEP), 5);
    assert.equal(clampAndSnapValue(13, FLAG_COUNT_MIN, FLAG_COUNT_MAX, FLAG_COUNT_STEP), 15);
    assert.equal(clampAndSnapValue(80, FLAG_COUNT_MIN, FLAG_COUNT_MAX, FLAG_COUNT_STEP), 50);

    assert.equal(clampAndSnapValue(5, DURATION_MIN, DURATION_MAX, DURATION_STEP), 15);
    assert.equal(clampAndSnapValue(67, DURATION_MIN, DURATION_MAX, DURATION_STEP), 60);
    assert.equal(clampAndSnapValue(68, DURATION_MIN, DURATION_MAX, DURATION_STEP), 75);
    assert.equal(clampAndSnapValue(200, DURATION_MIN, DURATION_MAX, DURATION_STEP), 120);
  });

  it('computes accurate scrubber percentage across bounds', () => {
    assert.equal(getScrubberPercent(2, SLOTS_MIN, SLOTS_MAX), 0);
    assert.equal(getScrubberPercent(20, SLOTS_MIN, SLOTS_MAX), 100);
    assert.equal(getScrubberPercent(5, FLAG_COUNT_MIN, FLAG_COUNT_MAX), 0);
    assert.equal(getScrubberPercent(50, FLAG_COUNT_MIN, FLAG_COUNT_MAX), 100);
    assert.equal(getScrubberPercent(15, DURATION_MIN, DURATION_MAX), 0);
    assert.equal(getScrubberPercent(120, DURATION_MIN, DURATION_MAX), 100);
  });

  it('resolves slot tiers, deck sizes, flag tiers, pace badges, and dial offset', () => {
    assert.equal(getVisibleAvatarCount(3), 3);
    assert.equal(getVisibleAvatarCount(5), 4);
    assert.equal(getVisibleAvatarCount(12), 5);

    assert.match(getPlayerSlotTierInfo(3), /Quick Squad/);
    assert.match(getPlayerSlotTierInfo(5), /Party Room/);
    assert.match(getPlayerSlotTierInfo(10), /Arena Match/);
    assert.match(getPlayerSlotTierInfo(20), /Mega Lobby/);

    assert.equal(getFannedDeckCount(5), 3);
    assert.equal(getFannedDeckCount(20), 4);
    assert.equal(getFannedDeckCount(50), 5);

    assert.match(getFlagTierInfo(10), /Quick Sprint/);
    assert.match(getFlagTierInfo(20), /Classic Round/);
    assert.match(getFlagTierInfo(30), /Deep Dive/);
    assert.match(getFlagTierInfo(50), /Endurance Run/);

    assert.match(getPaceIndicator(10, 15), /1\.5s \/ flag • Hyper Blitz/);
    assert.match(getPaceIndicator(20, 45), /2\.3s \/ flag • Fast Rush/);
    assert.match(getPaceIndicator(10, 60), /6\.0s \/ flag • Balanced Pace/);
    assert.match(getPaceIndicator(10, 90), /9\.0s \/ flag • Explorer Pace/);

    assert.equal(getStopwatchDashOffset(120), 0);
    assert.equal(getStopwatchDashOffset(60), Number((STOPWATCH_CIRCUMFERENCE * 0.5).toFixed(2)));
  });

  it('renders CustomGameModal without step counts, 3 summary tabs, or dark borders', () => {
    const html = renderToStaticMarkup(
      React.createElement(CustomGameModal, {
        isOpen: true,
        onClose: () => {},
        onStart: () => {},
      }),
    );

    assert.ok(html.includes('Custom Mode'));
    assert.ok(html.includes('Where do we explore?'));
    assert.ok(html.includes('Continue to Flags'));
    assert.ok(html.includes('All World'));
    assert.ok(!html.includes('Step 1 of'));
    assert.ok(!html.includes('role="progressbar"'));
    assert.ok(!html.includes('role="tablist"'));
    assert.ok(!html.includes('border-tg-separator'));
  });

  it('renders GroupBattleCustomModal with slots step and no step counts or dark borders', () => {
    const html = renderToStaticMarkup(
      React.createElement(GroupBattleCustomModal, {
        isOpen: true,
        onClose: () => {},
        onStart: () => {},
      }),
    );

    assert.ok(html.includes('Host Group Battle'));
    assert.ok(html.includes('How many players?'));
    assert.ok(html.includes('Continue to Region'));
    assert.ok(!html.includes('Step 1 of'));
    assert.ok(!html.includes('role="progressbar"'));
    assert.ok(!html.includes('role="tablist"'));
    assert.ok(!html.includes('border-tg-separator'));
  });

  it('renders CustomGameModal in Live 1v1 Battle customization mode cleanly', () => {
    const html = renderToStaticMarkup(
      React.createElement(CustomGameModal, {
        isOpen: true,
        onClose: () => {},
        onStart: () => {},
        title: 'Live 1v1 Battle',
        ctaIcon: 'zap',
        finalActionLabel: (flags, secs) => `Create 1v1 Battle (${flags} Flags • ${secs}s)`,
      }),
    );

    assert.ok(html.includes('Live 1v1 Battle'));
    assert.ok(html.includes('Where do we explore?'));
    assert.ok(!html.includes('border-tg-separator'));
  });
});
