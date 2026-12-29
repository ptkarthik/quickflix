import { Module } from '@nestjs/common';
import { ExtrasModule } from '../extras/extras.module';
import { OttModule } from '../ott/ott.module';
import { TrendsModule } from '../trends/trends.module';
import { MoodsController } from './moods.controller';
import { LinesService } from './lines.service';
import { MoodsService } from './moods.service';

/** Weekday moods (Monday blues, Friday fright…) for every section, backed by what reviewers agree on. */
@Module({ imports: [ExtrasModule, TrendsModule, OttModule], controllers: [MoodsController], providers: [MoodsService, LinesService], exports: [MoodsService] })
export class MoodsModule {}
