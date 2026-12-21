import { Module } from '@nestjs/common';
import { OttModule } from '../ott/ott.module';
import { OnThisDayModule } from '../onthisday/onthisday.module';
import { ScriptController } from './script.controller';
import { ScriptService } from './script.service';

@Module({ imports: [OttModule, OnThisDayModule], controllers: [ScriptController], providers: [ScriptService] })
export class ScriptModule {}
