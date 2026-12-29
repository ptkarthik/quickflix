import { HandoffModule } from './handoff/handoff.module';
import { LibraryModule } from './library/library.module';
import { CharactersModule } from './characters/characters.module';
import { InspirationModule } from './inspiration/inspiration.module';
import { MoodsModule } from './moods/moods.module';
import { SpecialsModule } from './specials/specials.module';
import { InsightsModule } from './insights/insights.module';
import { TopListsModule } from './toplists/toplists.module';
import { ReadyModule } from './ready/ready.module';
import { BackupModule } from './backup/backup.module';
import { CheckModule } from './check/check.module';
import { Module } from '@nestjs/common';
import { WorldModule } from './world/world.module';
import { ExtrasModule } from './extras/extras.module';
import { ReelsModule } from './reels/reels.module';
import { WatchModule } from './watch/watch.module';
import { OnThisDayModule } from './onthisday/onthisday.module';
import { ScriptModule } from './scripts/script.module';
import { GrowthModule } from './growth/growth.module';
import { TrendsModule } from './trends/trends.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { AiModule } from './ai/ai.module';
import { ProjectsModule } from './projects/projects.module';
import { AssetsModule } from './assets/assets.module';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';
import { ResearchModule } from './research/research.module';
import { CalendarModule } from './calendar/calendar.module';
import { SettingsModule } from './settings/settings.module';
import { SocialModule } from './social/social.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { CreativeModule } from './creative/creative.module';
import { OttModule } from './ott/ott.module';
import { CinemaModule } from './cinema/cinema.module';
import { MediaModule } from './media/media.module';

@Module({
  imports: [
    PrismaModule, 
    AuthModule, 
    AiModule, 
    ProjectsModule, 
    AssetsModule,
    ResearchModule,
    CalendarModule,
    SettingsModule,
    SocialModule,
    AnalyticsModule,
    CreativeModule,
    OttModule,
    CinemaModule,
    MediaModule,
    WorldModule,
    ExtrasModule,
    ReelsModule,
    WatchModule,
    OnThisDayModule,
    ScriptModule,
    GrowthModule,
    TrendsModule,
    ReadyModule,
    CheckModule,
    MoodsModule,
    SpecialsModule,
    TopListsModule,
    InsightsModule,
    HandoffModule,
    LibraryModule,
    CharactersModule,
    InspirationModule,
    BackupModule,
    ServeStaticModule.forRoot({
      rootPath: join(process.cwd(), 'uploads'),
      serveRoot: '/uploads',
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
