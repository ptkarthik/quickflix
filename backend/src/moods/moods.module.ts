import { Module } from '@nestjs/common';
import { ExtrasModule } from '../extras/extras.module';
import { TrendsModule } from '../trends/trends.module';
import { MoodsController } from './moods.controller';
import { MoodsService } from './moods.service';

/** Weekday moods (Monday blues, Friday fright…) for every section, backed by what reviewers agree on. */
@Module({ imports: [ExtrasModule, TrendsModule], controllers: [MoodsController], providers: [MoodsService] })
export class MoodsModule {}
