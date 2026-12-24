import {
  IsEnum,
  IsOptional,
  IsUUID,
} from 'class-validator';

import { NotificationType } from '../enums/notification-type.enum';

export class CreateNotificationDto {
  @IsUUID()
  recipientId: string;

  @IsUUID()
  actorId: string;

  @IsEnum(NotificationType)
  type: NotificationType;

  @IsOptional()
  @IsUUID()
  postId?: string;

  @IsOptional()
  @IsUUID()
  commentId?: string;
}