import { redirect } from 'next/navigation';

/** The app opens on the OTT Desk. */
export default function Home() {
  redirect('/ott');
}
