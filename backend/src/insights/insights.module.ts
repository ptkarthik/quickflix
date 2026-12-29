import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import { ExtrasModule } from '../extras/extras.module';
import { MoodsModule } from '../moods/moods.module';
import { OttModule } from '../ott/ott.module';
import { TopListsModule } from '../toplists/toplists.module';
import { InsightsService } from './insights.service';
import type { InsightAsk } from './insights.service';

@Controller('insights')
export class InsightsController {
  constructor(private readonly insights: InsightsService) {}
  /** which optional sources are connected */
  @Get('sources') sources() { return this.insights.sources(); }
  /** POST /insights {title, year, kind, tmdbId, language, genres, overview, saved?, again?} → what people love, don't accept, … */
  @Post() get(@Body() b: InsightAsk) { return this.insights.get(b || {}); }
}

/** What people really think of a film or series, for its slides on every section. */
@Module({ imports: [ExtrasModule, MoodsModule, OttModule, TopListsModule], controllers: [InsightsController], providers: [InsightsService] })
export class InsightsModule {}
