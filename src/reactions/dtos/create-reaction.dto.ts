import {
  IsEnum,
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { ReactionType } from '../enums/reaction-type.enum';

export class CreateReactionDto {
  @IsUUID()
  postId: string;

  @IsEnum(ReactionType)
  type: ReactionType;
}