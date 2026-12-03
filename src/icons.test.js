import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATEGORIES, SUBTABS } from './categories.js';
import { iconSvg, iconBubble } from './icons.js';

const readSrc = relPath => readFileSync(resolve(process.cwd(), relPath), 'utf8');

describe('Phosphor Regular icon registry', () => {
  it('provides Phosphor Regular SVGs for all categories and subtabs', () => {
    for (const c of CATEGORIES) {
      const svg = iconSvg(c.icon || c.key, { size: 24 });
      expect(svg).toContain('class="tm-svg-icon ph-regular"');
      expect(svg).toContain('viewBox="0 0 256 256"');
      expect(svg).toContain('<path');
      const bubble = iconBubble(c.icon || c.key);
      expect(bubble).toContain('icon-bubble');
      expect(c).not.toHaveProperty('cat');
    }

    for (const [tab, meta] of Object.entries(SUBTABS)) {
      const svg = iconSvg(meta.icon || tab, { size: 22 });
      expect(svg).toContain('viewBox="0 0 256 256"');
      expect(svg).toContain('<path');
    }
  });

  it('renders Phosphor Regular SVGs for semantic keys and backward-compatible FontAwesome aliases', () => {
    const keys = [
      'brand', 'home', 'food', 'health', 'overview', 'weekly', 'workout', 'period',
      'symptoms', 'remind', 'expense', 'body', 'care', 'inventory', 'report',
      'notifications', 'settings', 'more', 'planner', 'plus', 'close', 'chat',
      'eye', 'lock', 'sun', 'moon', 'arrow-up', 'check', 'trash', 'edit',
      'volume-on', 'volume-off', 'vibrate',
      'fa-solid fa-spinner fa-spin', 'fa-tooth', 'fa-receipt', 'fa-paw', 'fa-utensils'
    ];
    for (const key of keys) {
      const svg = iconSvg(key, { size: 18 });
      expect(svg).toContain('class="tm-svg-icon ph-regular');
      expect(svg).toContain('viewBox="0 0 256 256"');
      expect(svg).toContain('<path');
    }
    expect(iconSvg('fa-solid fa-spinner fa-spin')).toContain('animate-spin');
    expect(iconBubble('food', { small: true })).toContain('emoji-bubble icon-bubble emoji-sm');
  });

  it('uses the new T-Check app icon across HTML favicons, header, login, onboarding, and brand glyph', () => {
    const html = readSrc('index.html');
    expect(html).toContain('favicon.ico');
    expect(html).toContain('favicon-32x32.png');
    expect(html).toContain('favicon-16x16.png');
    expect(html).toContain('apple-touch-icon.png');
    expect(html).toContain('icon-192.png');
    expect(html).toContain('icon-512.png');
    expect(html).toContain('logo-bubble--brand');
    expect(html).not.toContain('data-ph-icon="brand"');
    expect(html).not.toContain('M12 20.5s-7-4.35-9-8.65');

    const onboardingSrc = readSrc('src/onboarding.js');
    expect(onboardingSrc).toContain('logo-bubble--brand');
    expect(onboardingSrc).toContain('icon-192.png');
    expect(onboardingSrc).not.toContain("iconSvg('brand'");

    const iconsSrc = readSrc('src/icons.js');
    expect(iconsSrc).not.toContain('heartbeat');
  });
});
