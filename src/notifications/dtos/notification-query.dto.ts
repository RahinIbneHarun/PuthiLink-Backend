import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  Min,
  Max,
} from 'class-validator';

export class NotificationQueryDto {
  @IsOptional()
  @IsIn(['all', 'unread'])
  filter: 'all' | 'unread' = 'all';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 10;
}