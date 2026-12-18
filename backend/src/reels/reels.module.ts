import { Module } from '@nestjs/common';
import { HandoffModule } from '../handoff/handoff.module';
import { OttModule } from '../ott/ott.module';
import { ReelsController } from './reels.controller';
import { ReelsService } from './reels.service';
import { TalkService } from './talk.service';
import { FunService } from './fun.service';
import { FilmTrailersService } from './film-trailers.service';
import { ReelTemplateService } from './reel-template.service';
import { ReelTemplatesController } from './reel-templates.controller';

@Module({
  imports: [OttModule, HandoffModule], // Gemini (transcript + plan for smart-edit Reels)
  // templates first: "/reels/templates/…" must not be caught by a generic "/reels/:x" route
  controllers: [ReelTemplatesController, ReelsController],
  providers: [ReelsService, TalkService, FunService, FilmTrailersService, ReelTemplateService],
  exports: [FunService], // the Library puts cuts and free finds in it
})
export class ReelsModule {}
