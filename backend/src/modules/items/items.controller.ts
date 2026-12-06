import { Controller, Get, Post, Res, Body } from '@nestjs/common';
import type { Response } from 'express';

import { Auth } from '@/common/decorators/auth.decorator';
import { CreateItemDto } from './dto/create-item.dto';
import { ItemsService } from './items.service';

@Auth()
@Controller('items')
export class ItemsController {
  constructor(private readonly items: ItemsService) {}
  // user's current collection list
  // Get/api/items
  @Get()
  list() {
    return this.items.list();
  }

  //POST/api/items
  @Post()
  async create(@Body() dto: CreateItemDto, @Res({ passthrough: true }) res: Response) {
    const { item, created } = await this.items.create(dto);
    res.status(created ? 201 : 200);
    return item;
  }
}
