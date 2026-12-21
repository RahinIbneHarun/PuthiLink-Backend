import {
    IsDateString,
    IsEnum,
    IsOptional,
    IsString,
    IsUrl,
    IsNotEmpty,
    MaxLength,
    ValidateIf,
} from 'class-validator';

import { Sex } from '../enums/sex.enum';

export class UpdateProfileDto {

    // User fields

    @ValidateIf((_, value) => value !== undefined)
    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    firstName?: string;

    @ValidateIf((_, value) => value !== undefined)
    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    lastName?: string;


    // Profile fields

    @IsOptional()
    @IsUrl({
        protocols: ['http', 'https'],
        require_protocol: true,
    })
    avatarUrl?: string | null;

    @IsOptional()
    @IsUrl({
        protocols: ['http', 'https'],
        require_protocol: true,
    })
    coverUrl?: string | null;

    @IsOptional()
    @IsString()
    bio?: string | null;

    @IsOptional()
    @IsString()
    timezone?: string | null;

    @IsOptional()
    @IsDateString()
    birthday?: string | null;

    @IsOptional()
    @IsEnum(Sex)
    sex?: Sex | null;

    @IsOptional()
    @IsString()
    homeLocation?: string | null;

    @IsOptional()
    @IsString()
    currentLocation?: string | null;

    @IsOptional()
    @IsString()
    @MaxLength(100)
    field?: string | null;
}