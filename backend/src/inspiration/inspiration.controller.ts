import { Controller, Get, Query } from '@nestjs/common';
import { InspirationService } from './inspiration.service';

@Controller('inspiration')
export class InspirationController {
  constructor(private readonly insp: InspirationService) {}

  /** most-viewed / fastest-spreading YouTube Shorts for a film (official YouTube API, free key) */
  @Get('shorts')
  shorts(@Query('q') q: string, @Query('sort') sort?: string, @Query('within') within?: string, @Query('shortsOnly') shortsOnly?: string, @Query('refresh') refresh?: string) {
    return this.insp.shorts(q, { sort, within, shortsOnly, refresh });
  }

  /** Instagram hashtag / search pages for the film (opened in your browser) */
  @Get('instagram')
  instagram(@Query('title') title: string, @Query('extra') extra?: string) {
    return this.insp.links(title, extra || '');
  }
}
