'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** An address that doesn't exist (any more) opens the OTT Desk instead of an error page. */
export default function NotFound() {
  const router = useRouter();
  useEffect(() => { router.replace('/ott'); }, [router]);
  return <p className="p-6 text-sm text-slate-400">Opening the OTT Desk…</p>;
}
