import { Controller, Get } from '@nestjs/common';
import { Auth } from '@/common/decorators/auth.decorator';
import { ItemsService } from './items.service';

@Controller('items')
export class ItemsController {
  constructor(private readonly items: ItemsService) {}
  // user's current collection list
  // Get/api/items
  @Auth()
  @Get()
  list() {
    return this.items.list();
  }
}
