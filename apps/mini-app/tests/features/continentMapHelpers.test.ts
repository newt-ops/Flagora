import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getContinentFromGeoId,
  isAntarctica,
  getContinentStyle,
  getContinentCamera,
  getContinentFantasyLore,
} from '../../src/features/play/continentMapHelpers.js';

describe('continentMapHelpers', () => {
  describe('getContinentFromGeoId', () => {
    it('resolves americas countries correctly', () => {
      assert.equal(getContinentFromGeoId('840'), 'americas');
      assert.equal(getContinentFromGeoId(840), 'americas');
      assert.equal(getContinentFromGeoId('124'), 'americas');
      assert.equal(getContinentFromGeoId('032'), 'americas');
      assert.equal(getContinentFromGeoId('076'), 'americas');
    });

    it('resolves europe countries correctly', () => {
      assert.equal(getContinentFromGeoId('250'), 'europe');
      assert.equal(getContinentFromGeoId('276'), 'europe');
      assert.equal(getContinentFromGeoId('826'), 'europe');
      assert.equal(getContinentFromGeoId('380'), 'europe');
      assert.equal(getContinentFromGeoId('724'), 'europe');
    });

    it('resolves africa countries correctly', () => {
      assert.equal(getContinentFromGeoId('834'), 'africa');
      assert.equal(getContinentFromGeoId('710'), 'africa');
      assert.equal(getContinentFromGeoId('566'), 'africa');
      assert.equal(getContinentFromGeoId('818'), 'africa');
    });

    it('resolves asia countries correctly', () => {
      assert.equal(getContinentFromGeoId('156'), 'asia');
      assert.equal(getContinentFromGeoId('356'), 'asia');
      assert.equal(getContinentFromGeoId('392'), 'asia');
      assert.equal(getContinentFromGeoId('682'), 'asia');
    });

    it('resolves oceania countries correctly', () => {
      assert.equal(getContinentFromGeoId('036'), 'oceania');
      assert.equal(getContinentFromGeoId('554'), 'oceania');
      assert.equal(getContinentFromGeoId('242'), 'oceania');
      assert.equal(getContinentFromGeoId('598'), 'oceania');
    });

    it('excludes Antarctica and Israel from continent mapping', () => {
      assert.equal(getContinentFromGeoId('010'), null);
      assert.equal(getContinentFromGeoId(10), null);
      assert.equal(getContinentFromGeoId('376'), null);
      assert.equal(getContinentFromGeoId(376), null);
    });

    it('maps Middle East, Caucasus, Africa, and Central America geo IDs accurately', () => {
      assert.equal(getContinentFromGeoId('275'), 'asia');
      assert.equal(getContinentFromGeoId('784'), 'asia');
      assert.equal(getContinentFromGeoId('268'), 'asia');
      assert.equal(getContinentFromGeoId('051'), 'asia');
      assert.equal(getContinentFromGeoId('031'), 'asia');
      assert.equal(getContinentFromGeoId('188'), 'americas');
      assert.equal(getContinentFromGeoId('044'), 'americas');
      assert.equal(getContinentFromGeoId('232'), 'africa');
      assert.equal(getContinentFromGeoId('226'), 'africa');
    });

    it('returns null for unknown or invalid IDs', () => {
      assert.equal(getContinentFromGeoId(undefined), null);
      assert.equal(getContinentFromGeoId(null), null);
      assert.equal(getContinentFromGeoId('abc'), null);
      assert.equal(getContinentFromGeoId(9999), null);
    });
  });

  describe('isAntarctica', () => {
    it('identifies Antarctica accurately by numeric code 10 or 010', () => {
      assert.equal(isAntarctica('010'), true);
      assert.equal(isAntarctica(10), true);
      assert.equal(isAntarctica('840'), false);
      assert.equal(isAntarctica(undefined), false);
      assert.equal(isAntarctica(null), false);
    });
  });

  describe('getContinentStyle', () => {
    it('returns fixed neutral non-clickable styling for Antarctica', () => {
      const style = getContinentStyle(null, true, 'world');
      assert.equal(style.fill, 'rgba(128, 128, 128, 0.12)');
      assert.equal(style.stroke, 'none');
      assert.equal(style.strokeWidth, 0);
      assert.equal(style.isClickable, false);
      assert.ok(style.className.includes('cursor-default'));
    });

    it('returns active theme styling when selected continent matches', () => {
      const style = getContinentStyle('africa', false, 'africa');
      assert.equal(style.fill, 'var(--tg-theme-button-color, #2481cc)');
      assert.equal(style.stroke, 'var(--tg-theme-button-color, #2481cc)');
      assert.equal(style.strokeWidth, 1.5);
      assert.equal(style.isClickable, true);
      assert.ok(style.className.includes('cursor-pointer'));
    });

    it('returns translucent theme styling for mapped countries in world mode', () => {
      const style = getContinentStyle('europe', false, 'world');
      assert.equal(style.fill, 'var(--tg-theme-button-color, #2481cc)');
      assert.equal(style.stroke, 'var(--tg-theme-button-color, #2481cc)');
      assert.equal(style.strokeWidth, 0.8);
      assert.equal(style.isClickable, true);
      assert.ok(style.className.includes('cursor-pointer'));
    });

    it('returns unselected styling when another continent is selected', () => {
      const style = getContinentStyle('asia', false, 'europe');
      assert.equal(style.fill, 'var(--tg-theme-secondary-bg-color, #232e3c)');
      assert.equal(
        style.stroke,
        'var(--tg-theme-section-separator-color, rgba(128, 128, 128, 0.25))',
      );
      assert.equal(style.strokeWidth, 0.5);
      assert.equal(style.isClickable, true);
      assert.ok(style.className.includes('cursor-pointer'));
    });

    it('returns non-clickable unselected styling for unmapped regions in single continent mode', () => {
      const style = getContinentStyle(null, false, 'asia');
      assert.equal(style.isClickable, false);
      assert.ok(style.className.includes('cursor-default'));
    });
  });

  describe('getContinentCamera', () => {
    it('returns broad global projection for world', () => {
      const cam = getContinentCamera('world');
      assert.deepEqual(cam.center, [0, 15]);
      assert.equal(cam.scale, 140);
    });

    it('returns focused zoom and coordinates for each continent', () => {
      assert.deepEqual(getContinentCamera('africa'), { center: [20, 2], scale: 310 });
      assert.deepEqual(getContinentCamera('europe'), { center: [15, 52], scale: 460 });
      assert.deepEqual(getContinentCamera('asia'), { center: [88, 32], scale: 240 });
      assert.deepEqual(getContinentCamera('americas'), { center: [-85, 12], scale: 195 });
      assert.deepEqual(getContinentCamera('oceania'), { center: [142, -22], scale: 340 });
    });
  });

  describe('getContinentFantasyLore', () => {
    it('returns rich fantasy realm lore and sovereign nations count', () => {
      const worldLore = getContinentFantasyLore('world');
      assert.equal(worldLore.realmName, 'Terra Globalis');
      assert.equal(worldLore.countryCount, 195);
      assert.equal(worldLore.tag, 'Global Expedition');

      const africaLore = getContinentFantasyLore('africa');
      assert.equal(africaLore.realmName, 'The Sun Realm');
      assert.equal(africaLore.countryCount, 54);

      const europeLore = getContinentFantasyLore('europe');
      assert.equal(europeLore.realmName, 'The Old Kingdoms');
      assert.equal(europeLore.countryCount, 44);

      const asiaLore = getContinentFantasyLore('asia');
      assert.equal(asiaLore.realmName, 'The Dragon Steppes');
      assert.equal(asiaLore.countryCount, 48);

      const americasLore = getContinentFantasyLore('americas');
      assert.equal(americasLore.realmName, 'The Grand Frontier');
      assert.equal(americasLore.countryCount, 35);

      const oceaniaLore = getContinentFantasyLore('oceania');
      assert.equal(oceaniaLore.realmName, 'Pacific Archipelagos');
      assert.equal(oceaniaLore.countryCount, 14);
    });
  });
});
