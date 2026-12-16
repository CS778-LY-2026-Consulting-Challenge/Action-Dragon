import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { IsInt, IsString, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { Prisma } from '@prisma/client';
import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { databaseUserId } from '@/common/database-user';
import { PrismaService } from '@/prisma/prisma.service';
import { expectedViewer, requireViewer } from '../notifications/viewer';
import { otherParty } from '../notifications/events';
import { playerSafety, requirePlayerContact } from '../trades/player-safety';

class ReviewDto {
  @IsInt() @Min(1) @Max(5) score!: number;
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(500)
  @Matches(/^[^\uD800-\uDFFF]*$/u)
  comment?: string;
}
class PageDto {
  @ValidateIf((_, v) => v !== undefined) @Matches(/^[1-9]\d{0,5}$/) page?: string;
}
const fields = { id: true, tradeId: true, score: true, comment: true, createdAt: true } as const;
async function partner(tx: Prisma.TransactionClient, tradeId: string, viewer: string) {
  const trade = await tx.tradeRequest.findFirst({
    where: { id: tradeId, OR: [{ ownerId: viewer }, { requesterId: viewer }] },
    select: { ownerId: true, requesterId: true, status: true },
  });
  if (!trade) throw new NotFoundException('Trade not found');
  if (trade.status !== 'COMPLETED')
    throw new ConflictException('Both players must confirm completion first.');
  return otherParty(trade, viewer);
}

@Auth()
@Controller()
class ReviewsController {
  constructor(private readonly db: PrismaService) {}
  @Get('users/me/reviews')
  received(@CurrentUser('userId') subject: string, @Query() query: PageDto) {
    const viewerId = databaseUserId(subject).toLowerCase();
    const where = { revieweeId: viewerId };
    const page = Number(query.page ?? 1);
    return this.db.$transaction(
      async (tx) => {
        await requireViewer(tx, viewerId);
        const summary = await tx.tradeRating.aggregate({
          where,
          _count: true,
          _avg: { score: true },
        });
        const items = await tx.tradeRating.findMany({
          where,
          select: { ...fields, reviewer: { select: { displayName: true } } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * 10,
          take: 10,
        });
        return { viewerId, average: summary._avg.score, count: summary._count, items, page };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  @Get('trades/requests/:id/reviews')
  read(@CurrentUser('userId') subject: string, @Param('id', ParseUUIDPipe) tradeId: string) {
    const viewerId = databaseUserId(subject).toLowerCase();
    return this.db.$transaction(
      async (tx) => {
        const peer = await partner(tx, tradeId, viewerId);
        const { contactBlocked } = await playerSafety(tx, viewerId, peer);
        const rows = await tx.tradeRating.findMany({
          where: { tradeId },
          select: { ...fields, reviewerId: true },
        });
        return {
          viewerId,
          contactBlocked,
          mine: rows.find((r) => r.reviewerId === viewerId) ?? null,
          received: rows.find((r) => r.reviewerId === peer) ?? null,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  @Post('trades/requests/:id/reviews')
  async create(
    @CurrentUser('userId') subject: string,
    @Headers('x-expected-user-id') expected: string,
    @Param('id', ParseUUIDPipe) tradeId: string,
    @Body() input: ReviewDto,
  ) {
    const reviewerId = expectedViewer(subject, expected);
    if (input.comment && (!input.comment.trim() || input.comment.includes('\0')))
      throw new BadRequestException('Enter a review or omit the comment.');
    return this.db.$transaction(async (tx) => {
      const revieweeId = await partner(tx, tradeId, reviewerId);
      await requirePlayerContact(tx, reviewerId, revieweeId);
      const inserted = await tx.tradeRating.createManyAndReturn({
        data: [
          {
            tradeId,
            reviewerId,
            revieweeId,
            score: input.score,
            comment: input.comment?.trim() || null,
          },
        ],
        skipDuplicates: true,
        select: fields,
      });
      const row = inserted[0];
      if (!row) throw new ConflictException('You already reviewed this trade.');
      await tx.notification.create({
        data: {
          recipientId: revieweeId,
          actorId: reviewerId,
          tradeRequestId: tradeId,
          type: 'REVIEW_RECEIVED',
          eventKey: 'review/' + row.id,
        },
      });
      return row;
    });
  }

  @Delete('reviews/:id')
  @HttpCode(204)
  async remove(
    @CurrentUser('userId') subject: string,
    @Headers('x-expected-user-id') expected: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const reviewerId = expectedViewer(subject, expected);
    await this.db.$transaction(async (tx) => {
      const result = await tx.tradeRating.deleteMany({ where: { id, reviewerId } });
      if (!result.count) throw new NotFoundException('Review not found');
      await tx.notification.deleteMany({
        where: {
          actorId: reviewerId,
          type: 'REVIEW_RECEIVED',
          eventKey: 'review/' + id.toLowerCase(),
        },
      });
    });
  }
}
@Module({ controllers: [ReviewsController] })
export class ReviewsModule {}
