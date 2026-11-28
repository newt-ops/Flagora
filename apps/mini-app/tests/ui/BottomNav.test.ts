import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { NavTab } from '../../src/components/ui/BottomNav.js';

describe('BottomNav', () => {
  it('supports all primary navigation tabs', () => {
    const validTabs: NavTab[] = ['play', 'leaderboard', 'history', 'profile'];
    assert.equal(validTabs.length, 4);
    assert.ok(validTabs.includes('play'));
    assert.ok(validTabs.includes('leaderboard'));
    assert.ok(validTabs.includes('history'));
    assert.ok(validTabs.includes('profile'));
  });
});
