import { Controller, Get, Module, Param, Post } from '@nestjs/common';
import { OttModule } from '../ott/ott.module';
import { CheckService } from './check.service';

@Controller('check')
export class CheckController {
  constructor(private readonly checks: CheckService) {}
  /** the last result of every checked title of a desk */
  @Get(':domain')
  all(@Param('domain') domain: string) { return this.checks.all(domain); }
  /** look everywhere now */
  @Post(':domain/:id')
  run(@Param('domain') domain: string, @Param('id') id: string) { return this.checks.run(domain, id); }
}

@Module({ imports: [OttModule], controllers: [CheckController], providers: [CheckService] })
export class CheckModule {}
