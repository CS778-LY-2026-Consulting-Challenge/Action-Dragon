import { IsString, Matches, MaxLength } from 'class-validator';

/** About 250 lines of long card names with set codes; far more than any real deck. */
export const MAX_DECKLIST_LENGTH = 20000;

/** Body for POST /api/import/decklist. */
export class ImportDecklistDto {
  @IsString()
  @Matches(/\S/, { message: 'Paste a decklist' })
  @MaxLength(MAX_DECKLIST_LENGTH, {
    message: `A decklist can be at most ${MAX_DECKLIST_LENGTH} characters`,
  })
  text: string;
}
