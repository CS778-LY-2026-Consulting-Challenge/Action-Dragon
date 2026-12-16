import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { databaseUserId } from '@/common/database-user';
import { InboxDto } from './inbox.dto';
import { NotificationsService } from './notifications.service';
import { expectedViewer } from './viewer';

function emptyBody(body: unknown) {
  if (
    body !== undefined &&
    (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length)
  )
    throw new BadRequestException('Expected an empty body');
}

@Auth()
@Controller('notifications')
class NotificationsController {
  constructor(private readonly inbox: NotificationsService) {}

  @Get()
  list(@CurrentUser('userId') subject: string, @Query() query: InboxDto) {
    return this.inbox.list(databaseUserId(subject), query);
  }

  @Patch('read-all')
  all(
    @CurrentUser('userId') subject: string,
    @Headers('x-expected-user-id') expected: string,
    @Body() body: unknown,
  ) {
    emptyBody(body);
    return this.inbox.mark(expectedViewer(subject, expected));
  }

  @Patch(':id/read')
  one(
    @CurrentUser('userId') subject: string,
    @Headers('x-expected-user-id') expected: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    emptyBody(body);
    return this.inbox.mark(expectedViewer(subject, expected), id);
  }
}

@Module({ controllers: [NotificationsController], providers: [NotificationsService] })
export class NotificationsModule {}
