import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { LinesService } from './lines.service';
import { MoodsService } from './moods.service';

@Controller('moods')
export class MoodsController {
  constructor(private readonly moods: MoodsService, private readonly lines: LinesService) {}

  /** GET /moods?section=world|ott|cinema|characters|trends|onthisday&language=ta&day=0-6 — the week's mood lists with story + reason */
  @Get()
  list(@Query('section') section?: string, @Query('language') language?: string, @Query('day') day?: string) {
    return this.moods.list(section || 'world', { language, day: day ? Number(day) : undefined });
  }

  /** how far reading the reviews has got */
  @Get('status')
  status() {
    return this.moods.status();
  }

  /** read reviews for titles not read yet (also runs by itself) */
  @Post('build')
  build() {
    this.moods.build().catch(() => null);
    return this.moods.status();
  }

  /** POST /moods/lines {films, saved?, again?} → per film: why watch, who it's for, feelings, highlights, from its critics' comments */
  @Post('lines')
  filmLines(@Body() body: { films?: unknown; saved?: boolean; again?: boolean }) {
    return this.lines.lines(body);
  }

  /** POST /moods/about {desk, mood, ids} → {id: {story, why, critics}} for the titles on a mood post */
  @Post('about')
  about(@Body() body: { desk?: string; mood?: string; ids?: string[] }) {
    return this.moods.about(body?.desk || 'world', body?.mood || '', body?.ids || []);
  }
}
