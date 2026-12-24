import {
  IsOptional,
  IsString,
  IsInt,
  Min,
  Max,
  IsIn,
  MaxLength,
} from 'class-validator';

import { Type } from 'class-transformer';

export class GetFeedDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 10;

  @IsOptional()
  @IsIn(['all', 'following'])
  source: 'all' | 'following' = 'all';

  @IsOptional()
  @IsIn(['all', 'post', 'request'])
  type: 'all' | 'post' | 'request' = 'all';

  @IsOptional()
  @IsString()
  @MaxLength(150)
  topic?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;
}