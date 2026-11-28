import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildShareMessage } from '../../src/modules/share/shareService.js';

describe('shareService markup formatting', () => {
  it('hides battle token link inside HTML anchor text and provides launch button', () => {
    const built = buildShareMessage(
      {
        kind: 'battle',
        targetId: 'abc-123',
        continent: 'africa',
        flagCount: 20,
        durationSeconds: 90,
      },
      'flagora_bot',
    );

    assert.equal(built.deepLink, 'https://t.me/flagora_bot?startapp=battle_abc-123');
    assert.ok(
      built.htmlText.includes('<a href="https://t.me/flagora_bot?startapp=battle_abc-123">'),
    );
    assert.ok(built.htmlText.includes('Africa'));
    assert.ok(built.htmlText.includes('20 Flags'));
    assert.ok(built.htmlText.includes('90s'));
    assert.equal(built.buttonText, '⚔️ Accept 1v1 Battle');
  });

  it('hides challenge and referral token links inside HTML anchor text', () => {
    const challengeMsg = buildShareMessage(
      { kind: 'challenge', targetId: 'ch_999', score: 1500 },
      'flagora_bot',
    );
    assert.ok(
      challengeMsg.htmlText.includes('<a href="https://t.me/flagora_bot?startapp=ch_999">'),
    );
    assert.ok(challengeMsg.htmlText.includes('1,500'));

    const referralMsg = buildShareMessage({ kind: 'referral', targetId: '42' }, 'flagora_bot');
    assert.ok(referralMsg.htmlText.includes('<a href="https://t.me/flagora_bot?start=ref_42">'));
  });
});
