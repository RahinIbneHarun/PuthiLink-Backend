import { IsUrl, ValidateIf } from 'class-validator';

export class UpdateAvatarDto {

    @ValidateIf((_, value) => value !== null)
    @IsUrl({
        protocols: ['http', 'https'],
        require_protocol: true,
    })
    avatarUrl?: string | null;
}

export class UpdateCoverDto {

    @ValidateIf((_, value) => value !== null)
    @IsUrl({
        protocols: ['http', 'https'],
        require_protocol: true,
    })
    coverUrl?: string | null;
}