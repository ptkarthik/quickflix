import { Module } from '@nestjs/common';
import { OttModule } from '../ott/ott.module';
import { WorldModule } from '../world/world.module';
import { ExtrasController } from './extras.controller';
import { ExtrasService } from './extras.service';
import { CriticsService } from './critics.service';
import { WhereService } from './where.service';
import { TalkingPointsService } from './talking-points.service';
import { InspirationModule } from '../inspiration/inspiration.module';

@Module({
  imports: [OttModule, WorldModule, InspirationModule], // OttAiService (Gemini text), IMDb daily ratings file, YouTube Shorts search
  controllers: [ExtrasController],
  providers: [ExtrasService, CriticsService, WhereService, TalkingPointsService],
  exports: [CriticsService], // moods: critics' verdicts on new releases
})
export class ExtrasModule {}
