import { Module } from '@nestjs/common';
import { OnThisDayModule } from '../onthisday/onthisday.module';
import { TrendsModule } from '../trends/trends.module';
import { SpecialSourcesService } from './sources.service';
import { SpecialsService } from './specials.service';
import { SpecialsController } from './specials.controller';

/** Daily specials for every section: seasons, tributes, birthdays, directors, critics' choices — never the same twice. */
@Module({ imports: [OnThisDayModule, TrendsModule], controllers: [SpecialsController], providers: [SpecialSourcesService, SpecialsService], exports: [SpecialSourcesService] })
export class SpecialsModule {}
