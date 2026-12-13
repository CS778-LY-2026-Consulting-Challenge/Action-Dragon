import { Body, Controller, HttpCode, Post } from '@nestjs/common';

import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { ImportDecklistDto } from './dto/import-decklist.dto';
import { ImportService } from './import.service';

@Auth()
@Controller('import')
export class ImportController {
  constructor(private readonly imports: ImportService) {}

  /**
   * POST /api/import/decklist { text } → 200 { addedCount, rows, skipped: [{ line, reason }] }
   * Imports into the signed-in user's wishlist. rows lists the wishlist rows
   * that were created (new) or added to (merged); lines that cannot be read or
   * matched are listed in skipped; the rest are imported.
   */
  @Post('decklist')
  @HttpCode(200)
  importDecklist(@CurrentUser('userId') userId: string, @Body() dto: ImportDecklistDto) {
    return this.imports.importToWishlist(userId, dto.text);
  }

  /**
   * POST /api/import/decklist/preview { text } → 200 { lines: PreviewLine[] }
   * How each line would be imported; saves nothing.
   */
  @Post('decklist/preview')
  @HttpCode(200)
  previewDecklist(@CurrentUser('userId') userId: string, @Body() dto: ImportDecklistDto) {
    return this.imports.preview(userId, dto.text);
  }
}
