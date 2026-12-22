import * as fs from 'node:fs';

/**
 * Gives a finished download its real name. Windows refuses that while the same file is open (being played, or checked by
 * the virus scanner): when it's already there, that one is just as good; otherwise it is copied instead.
 */
export function keepFile(tmp: string, out: string): void {
  try { fs.renameSync(tmp, out); } catch (e) {
    try { if (!fs.existsSync(out)) fs.copyFileSync(tmp, out, fs.constants.COPYFILE_EXCL); } catch { if (!fs.existsSync(out)) throw e; }
    try { fs.rmSync(tmp, { force: true }); } catch { /* still being checked: it stays behind, no harm */ }
  }
}
