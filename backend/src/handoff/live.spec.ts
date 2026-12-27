import { X509Certificate } from 'node:crypto';
import { LiveMeet, isOwnScreen } from './live.store';
import { readFacts } from './video-facts';
import { makeCert } from './own-cert';

describe('about an arrived video', () => {
  it('reads size, smoothness and length, turned as it is watched', () => {
    const t = '  Duration: 00:01:02.50, start: 0\n Stream #0:1[0x2](und): Video: h264 (High) (avc1 / 0x31637661), yuvj420p(pc), 3840x2160, 44000 kb/s, 29.97 fps, 30 tbr';
    expect(readFacts(t)).toEqual({ width: 3840, height: 2160, fps: 29.97, secs: 62.5 });
    expect(readFacts(`${t}\n displaymatrix: rotation of -90.00 degrees`)).toMatchObject({ width: 2160, height: 3840 });
  });
});

describe('the phone camera on this screen', () => {
  it('brings one phone and one screen together', () => {
    const m = new LiveMeet();
    expect(m.fromPhone({ phone: 'p' }, 0)).toEqual({ viewer: null, answer: null });
    expect(m.fromScreen({ viewer: 'v' }, 100)).toEqual({ phone: 'p', offer: null });
    expect(m.fromPhone({ phone: 'p', offer: 'O', for: 'v' }, 200).viewer).toBe('v');
    expect(m.fromScreen({ viewer: 'v' }, 300).offer).toBe('O');
    m.fromScreen({ viewer: 'v', answer: 'A' }, 400);
    expect(m.fromPhone({ phone: 'p' }, 500).answer).toBe('A');
  });
  it('gives a reopened screen nothing meant for the old one, and forgets who left', () => {
    const m = new LiveMeet();
    m.fromScreen({ viewer: 'v' }, 0); m.fromPhone({ phone: 'p', offer: 'O', for: 'v' }, 0); m.fromScreen({ viewer: 'v', answer: 'A' }, 0);
    expect(m.fromScreen({ viewer: 'w' }, 100).offer).toBeNull();
    expect(m.fromPhone({ phone: 'p' }, 200)).toEqual({ viewer: 'w', answer: null });
    expect(m.fromScreen({ viewer: 'w' }, 9000).phone).toBeNull();
    m.fromPhone({ phone: 'p' }, 9100); m.fromPhone({ phone: 'p', bye: true }, 9200);
    expect(m.fromScreen({ viewer: 'w' }, 9300).phone).toBeNull();
  });
  it('gives the picture to the newest of two windows, and never lets them take turns', () => {
    const m = new LiveMeet();
    m.fromPhone({ phone: 'p' }, 0);
    m.fromScreen({ viewer: 'a1', screen: 'a' }, 0);
    m.fromScreen({ viewer: 'b1', screen: 'b' }, 100);
    for (const t of [200, 700, 1200]) {
      expect(m.fromScreen({ viewer: 'a1', screen: 'a' }, t)).toEqual({ phone: 'p', offer: null, elsewhere: true });
      expect(m.fromPhone({ phone: 'p' }, t).viewer).toBe('b1');
      expect(m.fromScreen({ viewer: 'b1', screen: 'b' }, t).elsewhere).toBeUndefined();
    }
    // a new line from the waiting window doesn't push in; "Watch here" does; a closed window leaves the picture to the other
    expect(m.fromScreen({ viewer: 'a2', screen: 'a' }, 1300).elsewhere).toBe(true);
    expect(m.fromScreen({ viewer: 'a2', screen: 'a', take: true }, 1400).elsewhere).toBeUndefined();
    expect(m.fromScreen({ viewer: 'b1', screen: 'b' }, 1500).elsewhere).toBe(true);
    m.fromScreen({ viewer: 'a2', screen: 'a', bye: true }, 1600);
    expect(m.fromScreen({ viewer: 'b1', screen: 'b' }, 1700).elsewhere).toBeUndefined();
  });
  it('listens to the newest of two phone pages', () => {
    const m = new LiveMeet();
    m.fromScreen({ viewer: 'v' }, 0); m.fromPhone({ phone: 'old' }, 0); m.fromPhone({ phone: 'new' }, 100);
    expect(m.fromPhone({ phone: 'old' }, 200).viewer).toBeNull();
    expect(m.fromPhone({ phone: 'new' }, 200).viewer).toBe('v');
    expect(m.fromScreen({ viewer: 'v' }, 300).phone).toBe('new');
  });
  it('lets only the app on this computer watch', () => {
    expect(isOwnScreen('::1', 'http://localhost:3001')).toBe(true);
    expect(isOwnScreen('::ffff:127.0.0.1', undefined)).toBe(true);
    expect(isOwnScreen('192.168.1.9', 'http://localhost:3001')).toBe(false);
    expect(isOwnScreen('127.0.0.1', 'https://example.com')).toBe(false);
  });
  it('makes a certificate for this computer’s addresses', () => {
    const x = new X509Certificate(makeCert(['192.168.1.5']).cert);
    expect(x.checkIP('192.168.1.5')).toBeTruthy();
    expect(x.checkIP('192.168.1.6')).toBeUndefined();
    expect(x.verify(x.publicKey)).toBe(true);
  });
});
