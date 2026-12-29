import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { SpecialsService } from './specials.service';

@Controller('specials')
export class SpecialsController {
  constructor(private readonly specials: SpecialsService) {}
  @Get() list(@Query('section') section?: string, @Query('date') date?: string) { return this.specials.list(section || 'world', date); }
  @Get('status') status() { return this.specials.status(); }
  @Get('catalogue') catalogue(@Query() q: { type?: string; search?: string; kind?: string; page?: string }) { return this.specials.catalogue(q); }
  @Post('refresh') refresh() { this.specials.refresh().catch(() => null); return this.specials.status(); }
  @Post('more') more(@Body() b: { section?: string }) { return this.specials.more(b?.section || 'world'); }
  @Post('hide') hide(@Body() b: { section?: string; id?: string }) { return this.specials.hide(b?.section || 'world', String(b?.id || '')); }
  @Post('about') about(@Body() b: { ids?: string[] }) { return this.specials.about(Array.isArray(b?.ids) ? b.ids.map(String) : []); }
}
