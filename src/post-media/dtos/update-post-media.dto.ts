import {
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdatePostMediaDto {

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}