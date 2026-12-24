import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { PostMedia } from './entities/post-media.entity';
import { Post } from '../posts/entities/post.entity';
import { CreatePostMediaDto } from './dtos/create-post-media.dto';
import { UserRole } from '../users/enums/user-role.enum';
import { UpdatePostMediaDto } from './dtos/update-post-media.dto';
import { ActivityLogsService } from 'src/activity-logs/activity-logs.service';
import { UserStatus } from 'src/users/enums/user-status.enum';
import { StorageService } from 'src/storage/storage.service';

@Injectable()
export class PostMediaService 
{
    private readonly logger = new Logger(PostMediaService.name);
    constructor(
    @InjectRepository(PostMedia)
    private readonly postMediaRepository: Repository<PostMedia>,

    @InjectRepository(Post)
    private readonly postRepository: Repository<Post>,

    private readonly activityLogsService: ActivityLogsService,
    private readonly storageService: StorageService,
    ) {}


    async createPostMedia(
        userId: string,
        userRole: UserRole,
        dto: CreatePostMediaDto,
        ) {
        // Find the post
        const post = await this.postRepository.findOne({
            where: { id: dto.postId },
        });

        if (!post) {
            throw new NotFoundException('Post not found');
        }

        // Check post ownership
        const isOwner = post.userId === userId;
        const isSuperAdmin = userRole === UserRole.SUPER_ADMIN;

        if (!isOwner && !isSuperAdmin) {
            throw new ForbiddenException(
            'You are not allowed to add media to this post',
            );
        }

        // Create media record
        const media = this.postMediaRepository.create({
            ...dto,
            sortOrder: dto.sortOrder ?? 0,
        });

        const savedMedia = await this.postMediaRepository.save(media);


        await this.activityLogsService.createSafely({
        userId: userId,
        action: 'POST_MEDIA_ADDED',
        entityType: 'PostMedia',
        entityId: savedMedia.id,
        details: {
            postId: savedMedia.postId,
            mediaType: savedMedia.mediaType,
            fileName: savedMedia.fileName,
        },
        });


        return {
            message: 'Post media added successfully',
            data: savedMedia,
        };
    }


    //This method is a reusable authorization and validation method. Its purpose is to check whether a user is allowed to access a particular Post Media record.
    private async findMediaWithAccess(
        id: string,
        userId: string,
        userRole: UserRole,
        ) {
        const media = await this.postMediaRepository.findOne({
            where: { id },
            relations: {
            post: true,
            },
        });

        if (!media || !media.post || media.post.deletedAt) {
            throw new NotFoundException('Post media not found');
        }

        const isOwner = media.post.userId === userId;
        const isSuperAdmin = userRole === UserRole.SUPER_ADMIN;

        if (!isOwner && !isSuperAdmin) {
            throw new ForbiddenException(
            'You are not allowed to access this media',
            );
        }

        return media;
    }


    private async findPostWithReadAccess(
    postId: string,
    userId: string,
    userRole: UserRole,
    ) {
    const post = await this.postRepository.findOne({
        where: { id: postId },

        relations: {
        user: true,
        },

        select: {
        id: true,
        userId: true,
        visibility: true,

        user: {
            id: true,
            status: true,
        },
        },
    });

    if (!post) {
        throw new NotFoundException('Post not found');
    }

    const isOwner = post.userId === userId;

    const isSuperAdmin =
        userRole === UserRole.SUPER_ADMIN;

    const isPublic =
        post.visibility === 'public' &&
        post.user?.status === UserStatus.ACTIVE;

    if (!isOwner && !isSuperAdmin && !isPublic) {
        throw new NotFoundException('Post not found');
    }

    return post;
    }


    async getAllPostMedia(
        userId: string,
        userRole: UserRole,
        page = 1,
        limit = 10,
        ) {
        page = Math.max(1, page);
        limit = Math.min(50, Math.max(1, limit));

        const isSuperAdmin = userRole === UserRole.SUPER_ADMIN;

        const [media, total] =
            await this.postMediaRepository.findAndCount({
            where: isSuperAdmin
                ? {}
                : { post: { userId } },
            relations: {
                post: true,
            },
            skip: (page - 1) * limit,
            take: limit,
            order: {
                createdAt: 'DESC',
            },
            });

        return {
            message: 'Post media fetched successfully',
            data: media,
            pagination: {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
            },
        };
    }


    async getPostMediaById(
    id: string,
    userId: string,
    userRole: UserRole,
    ) {
    const media = await this.postMediaRepository.findOne({
        where: { id },
    });

    if (!media) {
        throw new NotFoundException('Post media not found');
    }

    await this.findPostWithReadAccess(
        media.postId,
        userId,
        userRole,
    );

    return {
        message: 'Post media fetched successfully',
        data: media,
    };
    }


    async updatePostMedia(
    id: string,
    userId: string,
    userRole: UserRole,
    dto: UpdatePostMediaDto,
    ) {
    const media = await this.findMediaWithAccess(
        id,
        userId,
        userRole,
    );

    if (dto.sortOrder !== undefined) {
        media.sortOrder = dto.sortOrder;
    }

    const updatedMedia =
        await this.postMediaRepository.save(media);

    await this.activityLogsService.createSafely({
        userId,
        action: 'POST_MEDIA_UPDATED',
        entityType: 'PostMedia',
        entityId: id,
        details: {
        sortOrder: dto.sortOrder,
        },
    });

    return {
        message: 'Post media updated successfully',
        data: updatedMedia,
    };
    }


    async deletePostMedia(
    id: string,
    userId: string,
    userRole: UserRole,
    ) {
    const media = await this.findMediaWithAccess(
        id,
        userId,
        userRole,
    );

    const {
        blobName,
        postId,
        fileName,
    } = media;

    // Remove database record first
    await this.postMediaRepository.remove(media);

    // Remove the actual Azure image
    if (blobName) {
        try {
        await this.storageService.deleteImage(blobName);
        } catch {
        this.logger.warn(
            `Azure image cleanup failed for media ${id}`,
        );
        }
    }

    await this.activityLogsService.createSafely({
        userId,
        action: 'POST_MEDIA_DELETED',
        entityType: 'PostMedia',
        entityId: id,
        details: {
        postId,
        fileName,
        },
    });

    return {
        message: 'Post media deleted successfully',
    };
    }


    async getMediaByPostId(
    postId: string,
    userId: string,
    userRole: UserRole,
    ) {
    await this.findPostWithReadAccess(
        postId,
        userId,
        userRole,
    );

    const media = await this.postMediaRepository.find({
        where: { postId },

        order: {
        sortOrder: 'ASC',
        id: 'ASC',
        },
    });

    return {
        message: 'Post media fetched successfully',
        data: media,
    };
    }


    async getImageFile(
    id: string,
    userId: string,
    userRole: UserRole,
    ) {
    const { data: media } = await this.getPostMediaById(
        id,
        userId,
        userRole,
    );

    if (!media.blobName) {
        throw new NotFoundException(
        'Managed image file not found',
        );
    }

    return this.storageService.downloadImage(
        media.blobName,
    );
    }    

}
