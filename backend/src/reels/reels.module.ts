import { Module } from '@nestjs/common';
import { HandoffModule } from '../handoff/handoff.module';
import { OttModule } from '../ott/ott.module';
import { ReelsController } from './reels.controller';
import { ReelsService } from './reels.service';
import { TalkService } from './talk.service';
import { FunService } from './fun.service';
import { FilmTrailersService } from './film-trailers.service';
import { ReelTemplateService } from './reel-template.service';
import { MediaController } from './media.controller';
import { ProController } from './pro.controller';
import { MediaService } from './media.service';
import { EditorController } from './editor.controller';
import { CleanVideoService } from './clean-video.service';
import { CutoutService } from '../library/cutout.service';
import { EditorModelsService } from './editor-models.service';
import { ReelTemplatesController } from './reel-templates.controller';

import { QueueController } from './queue.controller';
import { QueueService } from './queue.service';
import { FaceService } from '../library/face.service';
@Module({
  imports: [OttModule, HandoffModule], // Gemini (transcript + plan for smart-edit Reels)
  // templates first: "/reels/templates/…" must not be caught by a generic "/reels/:x" route
  controllers: [ReelTemplatesController, ReelsController, MediaController, ProController, EditorController, QueueController],
  providers: [ReelsService, TalkService, FunService, FilmTrailersService, MediaService, ReelTemplateService, QueueService, FaceService, EditorModelsService, CleanVideoService, CutoutService],
  exports: [FunService, MediaService], // the Library puts cuts and free finds in it
})
export class ReelsModule {}
