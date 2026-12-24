import { OmitType } from '@nestjs/mapped-types';
import { CreateReactionDto } from './create-reaction.dto';

export class SetReactionDto extends OmitType(
  CreateReactionDto,
  ['postId'] as const,
) {}