import { Module } from '@nestjs/common';
import { OttModule } from '../ott/ott.module';
import { CharactersController } from './characters.controller';
import { CharactersService } from './characters.service';
import { DailyCharactersService } from './daily.service';

@Module({
  imports: [OttModule], // AI (Gemini → Groq backup)
  controllers: [CharactersController],
  providers: [CharactersService, DailyCharactersService],
})
export class CharactersModule {}
