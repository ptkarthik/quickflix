import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { DailyCharactersService } from './daily.service';
import { CharactersService } from './characters.service';
import { OttMediaService } from '../ott/ott-media.service';

@Controller('characters')
export class CharactersController {
  constructor(private readonly chars: CharactersService, private readonly media: OttMediaService, private readonly daily: DailyCharactersService) {}

  /** today's ready-made spotlights (new releases, legends, a series, on this day) — ?date=YYYY-MM-DD for another day */
  @Get('daily')
  dailySet(@Query('date') date?: string) { return this.daily.get(date); }

  /** make / finish today's set now (?force=true picks a fresh set) */
  @Post('daily/build')
  dailyBuild(@Query('force') force?: string) { return this.daily.ensure(undefined, force === 'true'); }

  /** your Accept / Skip: {decision: accepted | skipped | null} */
  @Patch('daily/:date/:i')
  dailyDecide(@Param('date') date: string, @Param('i') i: string, @Body() body: { decision?: unknown }) { return this.daily.decide(date, Number(i), body?.decision ?? null); }

  /** another main character from the same title */
  @Post('daily/:date/:i/swap')
  dailySwap(@Param('date') date: string, @Param('i') i: string) { return this.daily.swap(date, Number(i)); }

  /** films & series on TMDB */
  @Get('search')
  search(@Query('q') q: string) {
    return this.chars.search(q);
  }

  /** pictures from the web (when you ask): "Luca Brasi The Godfather" — check each before using it */
  @Get('pictures')
  pictures(@Query('q') q: string) {
    return this.media.searchWeb((q || '').trim());
  }

  /** a title's characters (with actors), stills and posters */
  @Get(':kind/:id')
  cast(@Param('kind') kind: string, @Param('id') id: string) {
    return this.chars.cast(kind, Number(id));
  }

  /** one character: sources (Wikipedia), critics' sentences, actor, write-up — cached; refresh / rewrite on request */
  @Post('profile')
  profile(@Body() body: Record<string, unknown>) {
    return this.chars.profile(body);
  }
}
