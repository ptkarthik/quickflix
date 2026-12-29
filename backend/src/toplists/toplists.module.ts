import { Body, Controller, Get, Module, Post, Query } from '@nestjs/common';
import { ExtrasModule } from '../extras/extras.module';
import { MoodsModule } from '../moods/moods.module';
import { SpecialsModule } from '../specials/specials.module';
import { TopSourcesService } from './sources.service';
import { TopListsService } from './toplists.service';
import type { TopFilter } from './toplists.util';

interface MakeBody { section?: string; filter?: Partial<TopFilter>; size?: number; round?: number; name?: string }
const list = (x: unknown) => (Array.isArray(x) ? x.map(String) : []);

@Controller('toplists')
export class TopListsController {
  constructor(private readonly top: TopListsService) {}
  @Get('options') options(@Query('section') section?: string, @Query('kind') kind?: string) { return this.top.options(section || 'world', kind); }
  @Get('today') today(@Query('section') section?: string) { return this.top.today(section || 'world'); }
  @Get('filter') filter(@Query('id') id?: string) { return this.top.filterOf(String(id || '')); }
  @Get('filters') filters() { return this.top.saved(); }
  @Post('filters') save(@Body() b: MakeBody) { return this.top.save(b || {}); }
  @Post('filters/remove') remove(@Body() b: { id?: string }) { return this.top.forget(String(b?.id || '')); }
  @Post('make') make(@Body() b: MakeBody) { return this.top.make(b || {}); }
  @Post('made') made(@Body() b: { ids?: string[] }) { return this.top.made(list(b?.ids)); }
  @Post('about') about(@Body() b: { ids?: string[]; cinema?: boolean }) { return this.top.about(list(b?.ids), !!b?.cinema); }
}

/** Top 5 / 7 / 10 ready-mades from the filters you choose, for every section. */
@Module({ imports: [ExtrasModule, MoodsModule, SpecialsModule], controllers: [TopListsController], providers: [TopSourcesService, TopListsService], exports: [TopSourcesService] })
export class TopListsModule {}
