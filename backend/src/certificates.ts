import * as tls from 'node:tls';

/**
 * Some Windows antivirus programs (Kaspersky, Avast…) open secure connections with their own certificate, which Windows
 * knows and Node doesn't. Windows' own list is added, so every connection can be checked instead of none.
 */
export function trustThisComputer(): number {
  if (process.platform !== 'win32') return 0;
  const t = tls as typeof tls & { getCACertificates?: (kind: 'default' | 'system') => string[]; setDefaultCACertificates?: (list: string[]) => void };
  if (!t.getCACertificates || !t.setDefaultCACertificates) return 0; // an older Node: only its own list
  const system = t.getCACertificates('system');
  t.setDefaultCACertificates([...new Set([...t.getCACertificates('default'), ...system])]);
  return system.length;
}
