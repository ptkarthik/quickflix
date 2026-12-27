import { createSign, generateKeyPairSync, randomBytes, X509Certificate } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * A certificate this computer makes for itself. Phone browsers only open the camera on an https page; the phone asks
 * once whether to trust this computer (nobody else vouches for it), and the page never leaves your Wi-Fi.
 */
const der = (tag: number, ...parts: Buffer[]): Buffer => {
  const body = Buffer.concat(parts);
  const n = body.length;
  const len = n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255];
  return Buffer.concat([Buffer.from([tag, ...len]), body]);
};
const seq = (...p: Buffer[]) => der(0x30, ...p);
const oid = (hex: string) => der(0x06, Buffer.from(hex, 'hex'));
const time = (d: Date) => der(0x18, Buffer.from(`${d.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z`));
const ext = (id: string, value: Buffer) => seq(oid(id), der(0x04, value));

export function makeCert(ips: string[], now = new Date()): { key: string; cert: string } {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const alg = seq(oid('2a8648ce3d040302')); // ecdsa-with-SHA256
  const name = seq(der(0x31, seq(oid('550403'), der(0x0c, Buffer.from('CineAI Studio on this computer')))));
  const serial = randomBytes(12);
  serial[0] = (serial[0] & 0x7f) | 0x40;
  const names = seq(der(0x82, Buffer.from('localhost')), ...['127.0.0.1', ...ips].map(ip => der(0x87, Buffer.from(ip.split('.').map(Number)))));
  const tbs = seq(
    der(0xa0, der(0x02, Buffer.from([2]))), der(0x02, serial), alg, name,
    seq(time(new Date(now.getTime() - 86400e3)), time(new Date(now.getTime() + 390 * 86400e3))), name,
    publicKey.export({ type: 'spki', format: 'der' }),
    der(0xa3, seq(ext('551d11', names), ext('551d25', seq(oid('2b06010505070301'))))),
  );
  const sig = createSign('SHA256').update(tbs).sign(privateKey);
  const cert = seq(tbs, alg, der(0x03, Buffer.from([0]), sig));
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string, cert: `-----BEGIN CERTIFICATE-----\n${cert.toString('base64').match(/.{1,64}/g)!.join('\n')}\n-----END CERTIFICATE-----\n` };
}

/** The kept one, so the phone asks only once; a new one when this computer got another address or it runs out. */
export function ownCert(dir: string, ips: string[]): { key: string; cert: string } {
  const file = path.join(dir, 'cert.json');
  try {
    const c = JSON.parse(fs.readFileSync(file, 'utf8')) as { key: string; cert: string };
    const x = new X509Certificate(c.cert);
    if (Date.parse(x.validTo) - Date.now() > 7 * 86400e3 && ips.every(ip => x.checkIP(ip))) return c;
  } catch { /* make one */ }
  const c = makeCert(ips);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(c));
  return c;
}
