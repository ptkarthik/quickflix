import { Module } from '@nestjs/common';
import { HandoffController } from './handoff.controller';
import { HandoffService } from './handoff.service';
import { InboxController } from './inbox.controller';
import { CameraServer } from './camera.server';

/** "Send to phone" — finish a post in the Instagram app (where its music library is). */
@Module({
  controllers: [HandoffController, InboxController],
  providers: [HandoffService, CameraServer],
  exports: [HandoffService],
})
export class HandoffModule {}
