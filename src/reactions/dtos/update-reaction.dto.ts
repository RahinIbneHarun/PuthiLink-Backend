import { OmitType } from '@nestjs/mapped-types';
import { CreateReactionDto } from './create-reaction.dto';

export class UpdateReactionDto extends OmitType(
  CreateReactionDto,
  ['postId'] as const,
) {}