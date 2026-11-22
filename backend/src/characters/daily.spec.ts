import { anniversary, dayIndex, indiaDate, newReleases, rotate } from './daily.util';

describe('Daily character spotlights — picking titles', () => {
  it('rotates legends by date, the same date always giving the same pick, skipping recent ones', () => {
    const list = Array.from({ length: 20 }, (_, i) => ({ tmdbId: i + 1 }));
    expect(rotate(list, '2026-11-21', 1, new Set())).toEqual(rotate(list, '2026-11-21', 1, new Set()));
    expect(rotate(list, '2026-11-21', 1, new Set())).not.toEqual(rotate(list, '2026-11-22', 1, new Set()));
    const first = rotate(list, '2026-11-21', 1, new Set())[0];
    expect(rotate(list, '2026-11-21', 1, new Set([first.tmdbId]))[0].tmdbId).not.toBe(first.tmdbId);
    expect(rotate(list, '2026-11-21', 3, new Set())).toHaveLength(3);
    expect(rotate([], '2026-11-21', 1, new Set())).toEqual([]);
    expect(dayIndex('2020-01-02')).toBe(1);
  });

  it('takes new releases near today, Tamil first, one per film', () => {
    const rows = [
      { tmdbId: 1, releaseDate: '2026-11-20', language: 'te' },
      { tmdbId: 2, releaseDate: '2026-11-14', language: 'ta' },
      { tmdbId: 2, releaseDate: '2026-11-14', language: 'ta' }, // same film twice (OTT + cinema)
      { tmdbId: 3, releaseDate: '2026-10-01', language: 'ta' }, // too old
      { tmdbId: 4, releaseDate: '2026-12-20', language: 'ta' }, // too far ahead
      { tmdbId: 5, releaseDate: '2026-11-22', language: 'hi' },
      { tmdbId: 6, releaseDate: null, language: 'ta' },
    ];
    expect(newReleases(rows, '2026-11-21').map(r => r.tmdbId)).toEqual([2, 1, 5]);
  });

  it('says how long ago a film released, and knows the day in India', () => {
    expect(anniversary('1996-11-21', '2026-11-21')).toBe('Released 30 years ago today (21 Nov 1996)');
    expect(indiaDate(new Date('2026-11-21T20:00:00Z'))).toBe('2026-11-22'); // 1:30 am in India
  });
});

import { NOT_CHARACTER } from './daily.service';
describe('Daily character spotlights — only real characters', () => {
  it('skips documentary / talk-show credits, keeps real names', () => {
    for (const x of ['Self - Host', 'Himself', 'Narrator (voice)', 'Self']) expect(NOT_CHARACTER.test(x)).toBe(true);
    for (const x of ['Ghost Rider', 'Selfridge', 'Michael Corleone', 'Eeswaran', 'Hostel Warden'.replace('Hostel', 'Hostelite')]) expect(NOT_CHARACTER.test(x)).toBe(false);
  });
});
