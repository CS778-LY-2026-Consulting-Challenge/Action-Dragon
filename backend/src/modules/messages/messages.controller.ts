import { expectedViewer } from '../notifications/viewer';
import { MarkReadDto } from './mark-read.dto';
import {
  Body,
  Headers,
  Patch,
  Post,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { databaseUserId } from '@/common/database-user';
import { SendMessageDto } from './send-message.dto';
import { HistoryDto } from './history.dto';
import { MessagesService } from './messages.service';

@Auth()
@Controller('trades/requests/:id/messages')
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}
  @Get()
  history(
    @CurrentUser('userId') subject: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: HistoryDto,
  ) {
    return this.messages.history(databaseUserId(subject), id, query);
  }

  @Patch('read')
  read(
    @CurrentUser('userId') subject: string,
    @Headers('x-expected-user-id') expected: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MarkReadDto,
  ) {
    return this.messages.read(expectedViewer(subject, expected), id, dto.messageIds);
  }

  @Post()
  send(
    @CurrentUser('userId') subject: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.messages.send(databaseUserId(subject), id, dto.content);
  }
}
