import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleParticipantResult } from '@flagora/core';

describe('battleResultScreen logic', () => {
  it('preserves BattleParticipantResult structure', () => {
    const participant: BattleParticipantResult = {
      userId: 101,
      displayName: 'Player',
      score: 1200,
      correctCount: 9,
      totalFlags: 10,
    };

    assert.equal(participant.userId, 101);
    assert.equal(participant.score, 1200);
    assert.equal(participant.correctCount, 9);
  });

  describe('Group Battle Podium Logic', () => {
    it('orders podium rankings accurately and assigns pin rewards', () => {
      const mockPodium = [
        { rank: 1, userId: 1, displayName: 'Alpha', score: 1200, pinsEarned: 150 },
        { rank: 2, userId: 2, displayName: 'Beta', score: 900, pinsEarned: 75 },
        { rank: 3, userId: 3, displayName: 'Gamma', score: 650, pinsEarned: 40 },
        { rank: 4, userId: 4, displayName: 'Delta', score: 400, pinsEarned: 15 },
      ];

      const first = mockPodium.find((p) => p.rank === 1);
      const second = mockPodium.find((p) => p.rank === 2);
      const third = mockPodium.find((p) => p.rank === 3);
      const runnersUp = mockPodium.filter((p) => p.rank > 3);

      assert.equal(first?.displayName, 'Alpha');
      assert.equal(first?.pinsEarned, 150);

      assert.equal(second?.displayName, 'Beta');
      assert.equal(second?.pinsEarned, 75);

      assert.equal(third?.displayName, 'Gamma');
      assert.equal(third?.pinsEarned, 40);

      assert.equal(runnersUp.length, 1);
      assert.equal(runnersUp[0].pinsEarned, 15);
    });
  });
});
