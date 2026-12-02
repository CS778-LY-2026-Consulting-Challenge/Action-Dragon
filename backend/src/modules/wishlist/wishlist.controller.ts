import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';

import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { CreateWishlistItemDto } from './dto/create-wishlist-item.dto';
import { ListWishlistDto } from './dto/list-wishlist.dto';
import { WishlistService } from './wishlist.service';

@Auth()
@Controller('wishlist')
export class WishlistController {
  constructor(private readonly wishlist: WishlistService) {}

  /** GET /api/wishlist?limit=50&cursor=... */
  @Get()
  list(@CurrentUser('userId') userId: string, @Query() query: ListWishlistDto) {
    return this.wishlist.list(userId, query);
  }

  /**
   * POST /api/wishlist
   * 201 when a new row is created, 200 when an existing row's quantity grows.
   */
  @Post()
  async add(
    @CurrentUser('userId') userId: string,
    @Body() dto: CreateWishlistItemDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { item, created } = await this.wishlist.add(userId, dto);
    res.status(created ? 201 : 200);
    return item;
  }

  /** DELETE /api/wishlist/:id → 204 */
  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.wishlist.remove(userId, id);
  }
}
