// Run: node --test tests/worker.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGithub, parseLeetcode, parseCodechef } from '../worker/worker.js';

test('github: joins each tooltip to its day cell', () => {
  const html = `
    <td data-date="2026-12-01" id="c1" class="ContributionCalendar-day"></td>
    <td data-date="2026-12-02" id="c2" class="ContributionCalendar-day"></td>
    <tool-tip for="c1" class="sr-only">3 contributions on December 1st.</tool-tip>
    <tool-tip for="c2" class="sr-only">1 contribution on December 2nd.</tool-tip>
    <tool-tip for="c9" class="sr-only">No contributions on December 9th.</tool-tip>`;
  assert.deepEqual(parseGithub(html), { '2026-12-01': 3, '2026-12-02': 1 });
});

test('github: markup it does not recognise gives no days', () => {
  assert.deepEqual(parseGithub('<html>new layout</html>'), {});
});

test('leetcode: turns day-start seconds into UTC dates', () => {
  // 1764547200 = 2025-12-01T00:00:00Z
  assert.deepEqual(parseLeetcode('{"1764547200":4,"1764633600":2}'), { '2025-12-01': 4, '2025-12-02': 2 });
});

test('codechef: pads month and day, ignores other text', () => {
  const html = 'x [{"date":"2026-8-26","value":5},{"date":"2026-12-3","value":1}] y';
  assert.deepEqual(parseCodechef(html), { '2026-08-26': 5, '2026-12-03': 1 });
});

test('codechef: a page with no calendar is a failure, not an empty source', () => {
  assert.throws(() => parseCodechef('<html></html>'), /codechef calendar missing/);
});
