import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';

import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { ListItemsDto } from './dto/list-items.dto';
import { UpdateItemDto } from './dto/update-item.dto';
import { CreateItemDto } from './dto/create-item.dto';
import { ItemsService } from './items.service';

/**
 * Every route reads the user from the session cookie, never from the request,
 * so one player can never read or change another player's collection.
 * 每个接口都从登录会话里取用户，不从请求参数里取，
 * 所以一个玩家永远读不到、也改不了别人的收藏。
 */
@Auth()
@Controller('items')
export class ItemsController {
  constructor(private readonly items: ItemsService) {}

  // user's current collection list
  // Get/api/items
  @Get()
  list(@CurrentUser('userId') userId: string, @Query() query: ListItemsDto) {
    return this.items.list(userId, query);
  }

  // GET /api/items/:id → 200 with one row and its card
  @Get(':id')
  get(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.items.get(userId, id);
  }

  // POST /api/items → 201 when a new row is created, 200 when an existing row's quantity grows
  // POST /api/items → 新建一行返回 201，在已有的行上加数量返回 200
  @Post()
  async create(
    @CurrentUser('userId') userId: string,
    @Body() dto: CreateItemDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { item, created } = await this.items.create(userId, dto);
    res.status(created ? 201 : 200);
    return item;
  }

  // PATCH /api/items/:id → 200 with the updated row
  // PATCH /api/items/:id → 200，返回改完的那一行

  @Patch(':id')
  update(
    @CurrentUser('userId') userId: string,
    @Body() dto: UpdateItemDto,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.items.update(userId, id, dto);
  }

  // DELETE /api/items/:id → 204, no body. Archived, not deleted.
  // DELETE /api/items/:id → 204，没有返回体。归档，不是真删。
  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.items.remove(userId, id);
  }
}
