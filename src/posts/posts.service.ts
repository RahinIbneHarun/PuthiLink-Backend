import { ForbiddenException, Injectable, NotFoundException, Logger, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Post } from './entities/post.entity';
import { Repository } from 'typeorm';
import { CreatePostDto } from './dtos/create-post.dto';
import { UserRole } from 'src/users/enums/user-role.enum';
import { UpdatePostDto } from './dtos/update-post.dto';
import { ActivityLogsService } from 'src/activity-logs/activity-logs.service';
import { StorageService } from 'src/storage/storage.service';
import { randomUUID } from 'node:crypto';
import { PostMedia } from 'src/post-media/entities/post-media.entity';
import { SavedPost } from './entities/saved-post.entity';

@Injectable()
export class PostsService 
{
    private readonly logger = new Logger(PostsService.name);
    
    constructor(
        @InjectRepository(Post) 
        private readonly postRepository: Repository<Post>,
        private readonly activityLogsService: ActivityLogsService,
        private readonly storageService: StorageService,

        @InjectRepository(SavedPost)
        private readonly savedPostRepository: Repository<SavedPost>,
    ) {}


    async createPost(userId: string, dto: CreatePostDto, files: Express.Multer.File[] = [],) 
    {
    const postId = randomUUID();
    const uploadedBlobNames: string[] = [];
    const mediaRecords: Partial<PostMedia>[] = [];
    let savedPost: Post & { media: PostMedia[] };

    try {
        // Step 1: Upload images to Azure
        for (const [index, file] of files.entries()) {
        const mediaId = randomUUID();

        const blobName = `posts/${postId}/${mediaId}.webp`;

        uploadedBlobNames.push(blobName);

        const uploadedImage = await this.storageService.uploadImage(blobName, file,);

        mediaRecords.push({
            id: mediaId,
            postId,
            blobName: uploadedImage.blobName,
            mediaType: uploadedImage.mediaType,
            fileUrl: `/api/post-media/${mediaId}/file`,
            fileName: uploadedImage.fileName,
            sortOrder: index,
        });
        }

        // Step 2: Save post and media using a transaction
        savedPost =
        await this.postRepository.manager.transaction(
            async (manager) => {

            const postRepo = manager.getRepository(Post);
            const mediaRepo = manager.getRepository(PostMedia);

            const post = postRepo.create({
                ...dto,
                id: postId,
                userId,
                thumbnailUrl: null,
            });

            const createdPost = await postRepo.save(post);
            const media = mediaRepo.create(mediaRecords);

            const createdMedia = media.length
                ? await mediaRepo.save(media)
                : [];

            return {
                ...createdPost,
                media: createdMedia,
            };
            },
        );

    } catch (error) {

        // Verify that the post was not committed
        // before deleting its uploaded files.
        try {
        const existingPost = await this.postRepository.findOne({
            where: { id: postId },
            withDeleted: true,
        });

        if (!existingPost) {
            const results = await Promise.allSettled(
            uploadedBlobNames.map((blobName) =>
                this.storageService.deleteImage(blobName),
            ),
            );

            if (results.some((r) => r.status === 'rejected')) {
            this.logger.warn(
                `Some image cleanup failed for post ${postId}`,
            );
            }
        }

        } catch {
        this.logger.warn(
            `Could not verify cleanup for post ${postId}`,
        );
        }

        throw error;
    }

    // Step 3: Record activity after successful transaction
    await this.activityLogsService.createSafely({
        userId,
        action: 'POST_CREATED',
        entityType: 'Post',
        entityId: savedPost.id,
        details: {
        title: savedPost.title,
        mediaCount: savedPost.media.length,
        },
    });

    for (const media of savedPost.media) {
        await this.activityLogsService.createSafely({
        userId,
        action: 'POST_MEDIA_ADDED',
        entityType: 'PostMedia',
        entityId: media.id,
        details: {
            postId,
            fileName: media.fileName,
            mediaType: media.mediaType,
        },
        });
    }

    return {
        message: 'Post created successfully',
        data: savedPost,
    };
    }

    async getAllPosts(page = 1, limit = 10) {
        // Prevent invalid pagination values
        page = Math.max(1, page);
        limit = Math.min(50, Math.max(1, limit));

        const [posts, total] = await this.postRepository.findAndCount({
            skip: (page - 1) * limit,
            take: limit,
            order: {
            createdAt: 'DESC',
            },
        });

        return {
            message: 'Posts fetched successfully',
            data: posts,
            pagination: {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
            },
        };
    }

    async getPostById(id: string) {
        const post = await this.postRepository.findOne({
            where: { id },
        });

        if (!post) {
            throw new NotFoundException('Post not found');
        }

        return {
            message: 'Post fetched successfully',
            data: post,
        };
    }

    async updatePost(
        id: string,
        userId: string,
        userRole: UserRole,
        dto: UpdatePostDto,
    ) {
        const post = await this.postRepository.findOne({
            where: { id },
        });

        if (!post) {
            throw new NotFoundException('Post not found');
        }

        const isOwner = post.userId === userId;
        const isSuperAdmin = userRole === UserRole.SUPER_ADMIN;

        if (!isOwner && !isSuperAdmin) {
            throw new ForbiddenException(
            'You are not allowed to update this post',
            );
        }

        Object.assign(post, dto);

        const updatedPost = await this.postRepository.save(post);


        await this.activityLogsService.createSafely({
        userId: userId,
        action: 'POST_UPDATED',
        entityType: 'Post',
        entityId: post.id,
        details: {
            title: post.title,
        },
        });


        return {
            message: 'Post updated successfully',
            data: updatedPost,
        };
    }

    async deletePost(
        id: string,
        userId: string,
        userRole: UserRole,
    ) {
        const post = await this.postRepository.findOne({
            where: { id },
        });

        if (!post) {
            throw new NotFoundException('Post not found');
        }

        const isOwner = post.userId === userId;
        const isSuperAdmin = userRole === UserRole.SUPER_ADMIN;

        if (!isOwner && !isSuperAdmin) {
            throw new ForbiddenException(
            'You are not allowed to delete this post',
            );
        }

        await this.postRepository.softDelete(id);


        await this.activityLogsService.createSafely({
        userId: userId,
        action: 'POST_DELETED',
        entityType: 'Post',
        entityId: post.id,
        details: {
            title: post.title,
        },
        });


        return {
            message: 'Post deleted successfully',
        };
    }

    async savePost(userId: string, postId: string) {
        const post = await this.postRepository.findOne({
            where: { id: postId },
        });

        if (!post) {
            throw new NotFoundException('Post not found');
        }

        await this.savedPostRepository
            .createQueryBuilder()
            .insert()
            .into(SavedPost)
            .values({
            userId,
            postId,
            })
            .orIgnore()
            .execute();

        return {
            message: 'Post saved successfully',
            data: {
            postId,
            isSaved: true,
            },
        };
    }

    async unsavePost(userId: string, postId: string) 
    {
        await this.savedPostRepository.delete({
            userId,
            postId,
        });

        return {
            message: 'Post removed from saved',
            data: {
            postId,
            isSaved: false,
            },
        };
    }

    async getSavedPosts(
    userId: string,
    page: number = 1,
    limit: number = 15,
    ) 
    {
        if (page < 1 || limit < 1 || limit > 100) {
            throw new BadRequestException(
            'Invalid pagination parameters',
            );
        }

        const [savedPosts, total] =
            await this.savedPostRepository.findAndCount({
            where: { userId },
            order: {
                savedAt: 'DESC',
                postId: 'ASC',
            },
            skip: (page - 1) * limit,
            take: limit,
            });

        return {
            message: 'Saved posts fetched successfully',
            data: savedPosts.map((item) => ({
            postId: item.postId,
            savedAt: item.savedAt,
            })),
            pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
            },
        };
    }
}
