import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { Auth } from '@/common/decorators/auth.decorator';
import { AreaQuery } from './areas.dto';
import { AreasService } from './areas.service';

// Remove @Auth() if signup needs to search areas before the user is logged in.
@Auth()
@Controller('areas')
export class AreasController {
  constructor(private readonly areas: AreasService) {}

  // GET /api/areas?q=ponsonby&limit=20
  @Get()
  search(@Query() query: AreaQuery) {
    return this.areas.search(query);
  }

  // GET /api/areas/:id
  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.areas.get(id);
  }
}
