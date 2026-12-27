/**
 * Brings the phone's camera page and the screen on this computer together: they swap one offer and one answer here,
 * then the picture goes straight from the phone to the browser over your Wi-Fi. No picture ever passes through here.
 */
export interface FromPhone { phone: string; offer?: string; for?: string; bye?: boolean }
export interface FromScreen { viewer: string; /** the window it's in: stays the same when it asks for a new line */ screen?: string; /** “Watch here” */ take?: boolean; answer?: string; bye?: boolean }
const GONE = 6000;
/** who came when: with two windows (or two phones) open, the newest has the picture and the other waits */
class Turns {
  private n = 0;
  private readonly at = new Map<string, number>();
  of(id: string, again = false): number {
    if (again || !this.at.has(id)) { this.at.delete(id); this.at.set(id, ++this.n); if (this.at.size > 50) this.at.delete(this.at.keys().next().value as string); }
    return this.at.get(id)!;
  }
}

export class LiveMeet {
  private phone: { id: string; at: number } | null = null;
  private viewer: { id: string; screen: string; at: number } | null = null;
  private readonly screens = new Turns();
  private readonly phones = new Turns();
  private offer: { for: string; sdp: string } | null = null;
  private answer: { from: string; sdp: string } | null = null;

  /** the phone says it's there; it hears who is watching and that screen's answer */
  fromPhone(m: FromPhone, now = Date.now()): { viewer: string | null; answer: string | null } {
    if (m.bye) { if (this.phone?.id === m.phone) { this.phone = null; this.offer = null; this.answer = null; } return { viewer: null, answer: null }; }
    const turn = this.phones.of(m.phone);
    if (this.phone && this.phone.id !== m.phone && now - this.phone.at < GONE && this.phones.of(this.phone.id) > turn) return { viewer: null, answer: null };
    if (this.phone?.id !== m.phone) { this.offer = null; this.answer = null; }
    this.phone = { id: m.phone, at: now };
    if (m.offer && m.for) { this.offer = { for: m.for, sdp: m.offer }; this.answer = null; }
    const v = this.viewer && now - this.viewer.at < GONE ? this.viewer.id : null;
    return { viewer: v, answer: v && this.answer?.from === v ? this.answer.sdp : null };
  }

  /** the screen says it's there; it hears whether a phone camera is on and gets that phone's offer */
  fromScreen(m: FromScreen, now = Date.now()): { phone: string | null; offer: string | null; elsewhere?: boolean } {
    if (m.bye) { if (this.viewer?.id === m.viewer) this.viewer = null; return { phone: null, offer: null }; }
    const screen = m.screen || m.viewer, turn = this.screens.of(screen, m.take);
    const v = this.viewer;
    if (v && v.screen !== screen && now - v.at < GONE && this.screens.of(v.screen) > turn) return { phone: this.phone && now - this.phone.at < GONE ? this.phone.id : null, offer: null, elsewhere: true };
    this.viewer = { id: m.viewer, screen, at: now };
    if (m.answer && this.offer?.for === m.viewer) this.answer = { from: m.viewer, sdp: m.answer };
    const p = this.phone && now - this.phone.at < GONE ? this.phone.id : null;
    return { phone: p, offer: p && this.offer?.for === m.viewer ? this.offer.sdp : null };
  }
}

/** Only this computer's own app may watch: not another device on the Wi-Fi, not another website open here. */
export function isOwnScreen(address: string | undefined, origin: string | undefined): boolean {
  if (!/^(::1|(::ffff:)?127\.\d+\.\d+\.\d+)$/.test(address || '')) return false;
  if (!origin) return true;
  try { return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname); } catch { return false; }
}
