import { Module } from '@nestjs/common';
import { HandoffModule } from '../handoff/handoff.module';
import { ReelsModule } from '../reels/reels.module';
import { CutService } from './cut.service';
import { CutoutService } from './cutout.service';
import { FaceService } from './face.service';
import { FinderService } from './finder.service';
import { LibraryController } from './library.controller';

/** Library tools: cut long files into pieces, find free-to-use media, scan everything to and from the phone. */
@Module({
  imports: [ReelsModule, HandoffModule],
  controllers: [LibraryController],
  providers: [CutService, CutoutService, FaceService, FinderService],
})
export class LibraryModule {}
