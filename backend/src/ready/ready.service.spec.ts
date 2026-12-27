import { ReadyInput, ReadyService } from './ready.service';

const post = (templateId: string, x: object = {}) => ({ id: templateId, desk: 'ott', templateId, periodKey: '2026-12-21', status: 'READY', edited: false, itemIds: '["a"]', dropped: null, generatedOn: '2026-12-24', ...x });
const made = (templateId: string): ReadyInput => ({ templateId, periodKey: '2026-12-21', group: 'Platforms', kicker: '', heading: '', subheading: '', style: 'weekly', itemIds: ['a'] });

describe('ready-made posts, on a refresh', () => {
  const run = async (desk: string, rows: object[], posts: ReadyInput[], keepPeriods?: string[]) => {
    const gone: string[] = [];
    const db = {
      findMany: async () => rows, create: async () => null, update: async () => null,
      deleteMany: async ({ where }: { where: { id?: { in: string[] } } }) => { gone.push(...(where.id?.in || [])); return { count: 0 }; },
    };
    await new ReadyService({ readyPost: db } as never).sync(desk, { today: '2026-12-25', posts, keepPeriods });
    return gone;
  };
  const rows = [post('platform-soon-netflix'), post('platform-soon-zee5', { edited: true }), post('platform-soon-aha', { status: 'POSTED' }), post('platform-now-netflix'), post('mood-friday')];
  it('takes away a list whose titles moved on; yours, posted ones and moods stay', async () => {
    expect(await run('ott', rows, [made('platform-now-netflix')], ['2026-12-21'])).toEqual(['platform-soon-netflix']);
  });
  it('never on a small sync, an empty one, or for World', async () => {
    expect(await run('ott', rows, [made('platform-now-netflix')])).toEqual([]);
    expect(await run('ott', rows, [], ['2026-12-21'])).toEqual([]);
    expect(await run('world', rows, [made('platform-now-netflix')], ['2026-12-21'])).toEqual([]);
  });
});
