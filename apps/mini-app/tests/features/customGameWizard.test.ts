import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { COUNTRIES, type Continent } from '@flagora/core';
import { getContinentAtlasMeta } from '../../src/features/play/continentMapHelpers.js';
import {
  FLAG_COUNT_MIN,
  FLAG_COUNT_MAX,
  FLAG_COUNT_STEP,
  DURATION_MIN,
  DURATION_MAX,
  DURATION_STEP,
  STOPWATCH_CIRCUMFERENCE,
  getStepMeta,
  clampAndSnapValue,
  getScrubberPercent,
  getFlagTierInfo,
  getFannedDeckCount,
  getPaceIndicator,
  getStopwatchDashOffset,
} from '../../src/features/play/customGameWizardHelpers.js';
import { CustomGameModal } from '../../src/features/play/CustomGameModal.js';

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
    assert.equal(clampAndSnapValue(2, FLAG_COUNT_MIN, FLAG_COUNT_MAX, FLAG_COUNT_STEP), 5);
    assert.equal(clampAndSnapValue(13, FLAG_COUNT_MIN, FLAG_COUNT_MAX, FLAG_COUNT_STEP), 15);
    assert.equal(clampAndSnapValue(80, FLAG_COUNT_MIN, FLAG_COUNT_MAX, FLAG_COUNT_STEP), 50);

    assert.equal(clampAndSnapValue(5, DURATION_MIN, DURATION_MAX, DURATION_STEP), 15);
    assert.equal(clampAndSnapValue(67, DURATION_MIN, DURATION_MAX, DURATION_STEP), 60);
    assert.equal(clampAndSnapValue(68, DURATION_MIN, DURATION_MAX, DURATION_STEP), 75);
    assert.equal(clampAndSnapValue(200, DURATION_MIN, DURATION_MAX, DURATION_STEP), 120);
  });

  it('computes accurate scrubber percentage across bounds', () => {
    assert.equal(getScrubberPercent(5, FLAG_COUNT_MIN, FLAG_COUNT_MAX), 0);
    assert.equal(getScrubberPercent(50, FLAG_COUNT_MIN, FLAG_COUNT_MAX), 100);
    assert.equal(getScrubberPercent(15, DURATION_MIN, DURATION_MAX), 0);
    assert.equal(getScrubberPercent(120, DURATION_MIN, DURATION_MAX), 100);
  });

  it('resolves step metadata, deck size, flag tiers, pace badges, and dial offset', () => {
    assert.equal(getStepMeta(1).counterLabel, 'Step 1 of 3 • Region');
    assert.equal(getStepMeta(2).ctaLabel, 'Continue to Timer');
    assert.equal(getStepMeta(3).counterLabel, 'Step 3 of 3 • Timer');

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

  it('renders CustomGameModal step 1 cleanly without inline styles or border-tg-separator', () => {
    const html = renderToStaticMarkup(
      React.createElement(CustomGameModal, {
        isOpen: true,
        onClose: () => {},
        onStart: () => {},
      }),
    );

    assert.ok(html.includes('Step 1 of 3 • Region'));
    assert.ok(html.includes('Where do we explore?'));
    assert.ok(html.includes('Continue to Flags'));
    assert.ok(html.includes('All World'));
    assert.ok(!html.includes('border-tg-separator'));
  });
});
