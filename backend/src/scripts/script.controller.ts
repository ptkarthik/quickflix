import { Body, Controller, Post } from '@nestjs/common';
import { readScriptAsk } from './script.util';
import { ScriptService } from './script.service';

@Controller('reel-script')
export class ScriptController {
  constructor(private readonly scripts: ScriptService) {}

  /** POST /reel-script {topic, heading, secs, lang, vibe, characters, films[{…, tmdbId, kind}], people[], fresh} → a Reel script */
  @Post()
  async write(@Body() b: Record<string, unknown>) {
    const ask = readScriptAsk(b);
    const ids = (Array.isArray(b?.films) ? b.films : []).slice(0, 10).map(f => { const x = f as Record<string, unknown>; return { tmdbId: Number(x?.tmdbId) || undefined, kind: x?.kind === 'tv' ? 'tv' : 'movie' }; });
    return this.scripts.write(await this.scripts.enrich(ask, ids), b?.fresh === true);
  }
}
