import { Module } from '@nestjs/common';

import { CardResolver } from './card-resolver';
import { ImportController } from './import.controller';
import { ImportService } from './import.service';

@Module({
  controllers: [ImportController],
  providers: [ImportService, CardResolver],
})
export class ImportModule {}
