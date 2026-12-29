'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Settings, Palette, Inbox, Clapperboard, Globe, MonitorPlay, CalendarHeart, TrendingUp, Flame, Library, Drama, Sparkles, PartyPopper, Trophy, LogOut } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useEffect } from 'react';
import { API_BASE, HOSTED, apiFetch } from '@/lib/api';
import { BackBar } from '@/components/layout/BackBar';
import { ReelQueue } from '@/components/share/ReelQueue';

/** First visit in a browser: put your connected Instagram username on the slides instead of the "@yourhandle" placeholder. */
function useSeedBrandHandle(on: boolean) {
  useEffect(() => {
    if (!on) return;
    let raw: string | null = null;
    try { raw = localStorage.getItem('ott.brand'); } catch { return; }
    let brand: { handle?: string; accent?: string } = {};
    try { brand = raw ? JSON.parse(raw) : {}; } catch {}
    if (brand.handle && brand.handle !== '@yourhandle') return; // yours — never overwritten
    apiFetch('/ott/instagram/status').then(r => r.json()).then((j: { username?: string | null }) => {
      if (!j?.username) return;
      try { localStorage.setItem('ott.brand', JSON.stringify({ accent: '#FACC15', ...brand, handle: `@${j.username}` })); } catch {}
    }).catch(() => null);
  }, [on]);
}

export function SidebarLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const login = pathname === '/login';
  useSeedBrandHandle(!login);
  const signOut = async () => { await fetch(`${API_BASE}/auth/logout`, { method: 'POST' }).catch(() => null); window.location.assign('/login'); };
  if (login) return <>{children}</>;

  return (
    <div className="flex h-screen bg-black text-slate-100 overflow-hidden font-sans">
      {/* Sidebar */}
      <aside className="w-64 border-r border-slate-800 bg-slate-950 flex flex-col">
        <div className="p-6">
          <h1 className="text-2xl font-bold tracking-tight bg-gradient-to-r from-indigo-400 to-purple-400 bg-clip-text text-transparent">
            CineAI Studio
          </h1>
        </div>
        <nav className="flex-1 px-4 space-y-2">
          <Link href="/ott" className={cn(
            "flex items-center space-x-3 px-3 py-2 rounded-md transition-colors",
            pathname === '/ott' ? "bg-slate-900 text-white font-medium" : "text-slate-300 hover:bg-slate-900 hover:text-white"
          )}>
            <Inbox className={cn("w-5 h-5", pathname === '/ott' ? "text-indigo-400" : "")} />
            <span>OTT Desk</span>
          </Link>
          <Link href="/cinema" className={cn(
            "flex items-center space-x-3 px-3 py-2 rounded-md transition-colors",
            pathname === '/cinema' ? "bg-slate-900 text-white font-medium" : "text-slate-300 hover:bg-slate-900 hover:text-white"
          )}>
            <Clapperboard className={cn("w-5 h-5", pathname === '/cinema' ? "text-indigo-400" : "")} />
            <span>Cinema Desk</span>
          </Link>
          <Link href="/world" className={cn(
            "flex items-center space-x-3 px-3 py-2 rounded-md transition-colors",
            pathname === '/world' ? "bg-slate-900 text-white font-medium" : "text-slate-300 hover:bg-slate-900 hover:text-white"
          )}>
            <Globe className={cn("w-5 h-5", pathname === '/world' ? "text-indigo-400" : "")} />
            <span>World Movies & Series</span>
          </Link>
          <Link href="/top-lists" className={cn(
            "flex items-center space-x-3 px-3 py-2 rounded-md transition-colors",
            pathname === '/top-lists' ? "bg-slate-900 text-white font-medium" : "text-slate-300 hover:bg-slate-900 hover:text-white"
          )}>
            <Trophy className={cn("w-5 h-5", pathname === '/top-lists' ? "text-indigo-400" : "")} />
            <span>Top Lists</span>
          </Link>
          <Link href="/specials" className={cn(
            "flex items-center space-x-3 px-3 py-2 rounded-md transition-colors",
            pathname === '/specials' ? "bg-slate-900 text-white font-medium" : "text-slate-300 hover:bg-slate-900 hover:text-white"
          )}>
            <PartyPopper className={cn("w-5 h-5", pathname === '/specials' ? "text-indigo-400" : "")} />
            <span>Specials</span>
          </Link>
          <Link href="/moods" className={cn(
            "flex items-center space-x-3 px-3 py-2 rounded-md transition-colors",
            pathname === '/moods' ? "bg-slate-900 text-white font-medium" : "text-slate-300 hover:bg-slate-900 hover:text-white"
          )}>
            <Sparkles className={cn("w-5 h-5", pathname === '/moods' ? "text-indigo-400" : "")} />
            <span>Moods</span>
          </Link>
          <Link href="/characters" className={cn(
            "flex items-center space-x-3 px-3 py-2 rounded-md transition-colors",
            pathname === '/characters' ? "bg-slate-900 text-white font-medium" : "text-slate-300 hover:bg-slate-900 hover:text-white"
          )}>
            <Drama className={cn("w-5 h-5", pathname === '/characters' ? "text-indigo-400" : "")} />
            <span>Characters</span>
          </Link>
          <Link href="/library" className={cn(
            "flex items-center space-x-3 px-3 py-2 rounded-md transition-colors",
            pathname === '/library' ? "bg-slate-900 text-white font-medium" : "text-slate-300 hover:bg-slate-900 hover:text-white"
          )}>
            <Library className={cn("w-5 h-5", pathname === '/library' ? "text-indigo-400" : "")} />
            <span>Library</span>
          </Link>
          <Link href="/trends" className={cn(
            "flex items-center space-x-3 px-3 py-2 rounded-md transition-colors",
            pathname === '/trends' ? "bg-slate-900 text-white font-medium" : "text-slate-300 hover:bg-slate-900 hover:text-white"
          )}>
            <Flame className={cn("w-5 h-5", pathname === '/trends' ? "text-indigo-400" : "")} />
            <span>Trending now</span>
          </Link>
          <Link href="/growth" className={cn(
            "flex items-center space-x-3 px-3 py-2 rounded-md transition-colors",
            pathname === '/growth' ? "bg-slate-900 text-white font-medium" : "text-slate-300 hover:bg-slate-900 hover:text-white"
          )}>
            <TrendingUp className={cn("w-5 h-5", pathname === '/growth' ? "text-indigo-400" : "")} />
            <span>Growth & analytics</span>
          </Link>
          <Link href="/on-this-day" className={cn(
            "flex items-center space-x-3 px-3 py-2 rounded-md transition-colors",
            pathname === '/on-this-day' ? "bg-slate-900 text-white font-medium" : "text-slate-300 hover:bg-slate-900 hover:text-white"
          )}>
            <CalendarHeart className={cn("w-5 h-5", pathname === '/on-this-day' ? "text-indigo-400" : "")} />
            <span>On this day</span>
          </Link>
          <Link href="/watch-free" className={cn(
            "flex items-center space-x-3 px-3 py-2 rounded-md transition-colors",
            pathname === '/watch-free' ? "bg-slate-900 text-white font-medium" : "text-slate-300 hover:bg-slate-900 hover:text-white"
          )}>
            <MonitorPlay className={cn("w-5 h-5", pathname === '/watch-free' ? "text-indigo-400" : "")} />
            <span>Watch Free site</span>
          </Link>
          <Link href="/canvas" className={cn(
            "flex items-center space-x-3 px-3 py-2 rounded-md transition-colors",
            pathname === '/canvas' ? "bg-slate-900 text-white font-medium" : "text-slate-300 hover:bg-slate-900 hover:text-white"
          )}>
            <Palette className={cn("w-5 h-5", pathname === '/canvas' ? "text-indigo-400" : "")} />
            <span>AI Canvas</span>
          </Link>
          <Link href="/brand" className={cn(
            "flex items-center space-x-3 px-3 py-2 rounded-md transition-colors",
            pathname === '/brand' ? "bg-slate-900 text-white font-medium" : "text-slate-300 hover:bg-slate-900 hover:text-white"
          )}>
            <Palette className={cn("w-5 h-5", pathname === '/brand' ? "text-indigo-400" : "")} />
            <span>Brand Kit</span>
          </Link>
        </nav>
        <div className="p-4 border-t border-slate-800">
          <Link href="/settings" className={cn(
            "flex items-center space-x-3 px-3 py-2 w-full rounded-md hover:bg-slate-900 transition-colors hover:text-white",
            pathname === '/settings' ? "bg-slate-900 text-white font-medium" : "text-slate-400"
          )}>
            <Settings className="w-5 h-5" />
            <span>Settings</span>
          </Link>
          {HOSTED && <button onClick={signOut} className="flex items-center space-x-3 px-3 py-2 w-full rounded-md hover:bg-slate-900 transition-colors text-slate-400 hover:text-white text-left">
            <LogOut className="w-5 h-5" />
            <span>Sign out</span>
          </button>}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex min-w-0 flex-1 flex-col bg-[#0a0a0c]">
        <BackBar />
        <div className="min-h-0 flex-1 overflow-y-auto">
          {children}
          <ReelQueue />
        </div>
      </main>
    </div>
  );
}
