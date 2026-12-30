import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from './entities/user.entity';
import { Repository } from 'typeorm';
import { CreateUserDto } from './dtos/create-user.dto';
import { Profile } from './entities/profile.entity';
import { UpdateProfileDto } from './dtos/update-profile.dto';
import { UserStatus } from './enums/user-status.enum';
import { ActivityLogsService } from 'src/activity-logs/activity-logs.service';
import { Post } from 'src/posts/entities/post.entity';
import { Follow } from 'src/follows/entities/follow.entity';
import { Reaction } from 'src/reactions/entities/reaction.entity';
import { LearningRequest } from 'src/learning-request/entities/learning-request.entity';
import { ActivityLog } from 'src/activity-logs/entities/activity-log.entity';
import { ReactionType } from 'src/reactions/enums/reaction-type.enum';
import { Comment } from 'src/comments/entities/comment.entity';

@Injectable()
export class UsersService {
    constructor(
        @InjectRepository(User)
        private readonly userRepository: Repository<User>,
        @InjectRepository(Profile) 
        private readonly profileRepository: Repository<Profile>,

        private readonly activityLogsService: ActivityLogsService,
    ){}

    async get() {
        const users = await this.userRepository.find();
        return{
            message:"All Users",
            data: users
        }
    }

    async getByEmail(email: string){
        const user = await this.userRepository.findOneBy({email});

        // if(!user){
        //     throw new NotFoundException("User not found");
        // }
        return user;
    }

    async create(createUserDto: CreateUserDto){
        const user = await this.userRepository.create(createUserDto);

        await this.userRepository.save(user);
        return{
            message:"User created successfully",
            data: user
        }
    }

    async save(user: User) {
        return this.userRepository.save(user);
    }

    async getByEmailVerificationTokenHash(tokenHash: string) {
        return this.userRepository.createQueryBuilder('user')
            .addSelect('user.emailVerificationTokenHash')
            .addSelect('user.emailVerificationExpiresAt')
            .where('user.emailVerificationTokenHash = :tokenHash', { tokenHash })
            .getOne();
    }

    async getByPasswordResetTokenHash(tokenHash: string) {
        return this.userRepository.createQueryBuilder('user')
            .addSelect('user.passwordResetTokenHash')
            .addSelect('user.passwordResetExpiresAt')
            .where('user.passwordResetTokenHash = :tokenHash', { tokenHash })
            .getOne();
    }

    async getMe(id: string) {
    const user = await this.userRepository.findOne({
        where: { id },

        relations: {
            profile: true,
        },

        select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            role: true,
            status: true,
            emailVerifiedAt: true,
            createdAt: true,
            updatedAt: true,

            profile: {
                userId: true,
                avatarUrl: true,
                coverUrl: true,
                bio: true,
                field: true,
                timezone: true,
                birthday: true,
                sex: true,
                homeLocation: true,
                currentLocation: true,
            },
        },
    });

    if (!user) {
        throw new NotFoundException('User not found');
    }

    return {
        message: 'User profile fetched successfully',
        data: user,
    };
    }
        
    async getById(id: string) {

        const user = await this.userRepository.findOne({
            where: { id },

            relations: {
                profile: true,
            },

            select: {
                id: true,
                firstName: true,
                lastName: true,
                role: true,
                createdAt: true,

                profile: {
                    avatarUrl: true,
                    coverUrl: true,
                    bio: true,
                },
            },
        });

        if (!user) {
            throw new NotFoundException('User not found');
        }

        return {
            message: 'Public profile fetched successfully',
            data: user,
        };
    }

    async updateProfile(id: string, dto: UpdateProfileDto) {

    await this.userRepository.manager.transaction(
        async (manager) => {

            const userRepo = manager.getRepository(User);

            const profileRepo = manager.getRepository(Profile);

            const user = await userRepo.findOne({
                where: { id },
                relations: { profile: true },
            });

            if (!user) {
                throw new NotFoundException('User not found');
            }

            // Update User entity

            if (dto.firstName !== undefined) {
                user.firstName = dto.firstName;
            }

            if (dto.lastName !== undefined) {
                user.lastName = dto.lastName;
            }

            await userRepo.save(user);

            // Update Profile entity

            let profile = user.profile;

            if (!profile) {
                profile = profileRepo.create({
                    userId: id,
                });
            }

            const {
                firstName,
                lastName,
                ...profileData
            } = dto;

            // Ignore properties that were not provided
            Object.assign(
                profile,
                Object.fromEntries(
                    Object.entries(profileData).filter(
                        ([key, value]) => value !== undefined
                    )
                )
            );

            await profileRepo.save(profile);
        },
    );

    await this.activityLogsService.createSafely({
        userId: id,
        action: 'PROFILE_UPDATED',
        entityType: 'User',
        entityId: id,
        details: {
            updatedFields: Object.keys(dto),
        },
    });

    const { data } = await this.getMe(id);

    return {
        message: 'Profile updated successfully',
        data,
    };
    }

    async deactivateUser(userId: string) {
        const user = await this.userRepository.findOneBy({
            id: userId,
        });

        if (!user) {
            throw new NotFoundException('User not found');
        }

        if (user.status === UserStatus.DEACTIVATED) {
            throw new BadRequestException('Account is already deactivated');
        }

        user.status = UserStatus.DEACTIVATED;

        await this.userRepository.save(user);

        await this.activityLogsService.createSafely({
            userId,
            action: 'ACCOUNT_DEACTIVATED',
            entityType: 'User',
            entityId: userId,
        });

        return {
            message: 'Your account has been deactivated successfully',
        };
    }


    async updateUserStatus(
        id: string,
        status: UserStatus,
        ) {
        const user = await this.userRepository.findOneBy({ id });

        if (!user) {
            throw new NotFoundException('User not found');
        }

        user.status = status;

        const updatedUser = await this.userRepository.save(user);

        return {
            message: 'User status updated successfully',
            data: {
            id: updatedUser.id,
            email: updatedUser.email,
            status: updatedUser.status,
            },
        };
    }


    async getProfileDashboard(userId: string) {

    const manager = this.userRepository.manager;

    const postRepo = manager.getRepository(Post);

    const followRepo = manager.getRepository(Follow);

    const reactionRepo = manager.getRepository(Reaction);

    const requestRepo = manager.getRepository(LearningRequest);

    const [
        totalPosts,
        totalLikes,
        totalFollowers,
        totalRequests,
        weeklyActivity,
    ] = await Promise.all([

        // Total posts created by the user

        postRepo.count({
            where: {
                user: { id: userId },
            },
        }),

        // Total likes received on user's posts

        reactionRepo
            .createQueryBuilder('reaction')
            .innerJoin('reaction.post', 'post')
            .innerJoin('post.user', 'owner')
            .where('owner.id = :userId', { userId })
            .andWhere('reaction.type = :type', {
                type: ReactionType.LIKE,
            })
            .getCount(),

        // Total followers

        followRepo.count({
            where: {
                following: { id: userId },
            },
        }),

        // Learning requests created by the user

        requestRepo.count({
            where: {
                user: { id: userId },
            },
        }),

        // Weekly activities

        this.getWeeklyActivity(userId),
    ]);

    return {
        message: 'Profile dashboard fetched successfully',
        data: {
            statistics: {
                totalPosts,
                totalLikes,
                totalFollowers,
                totalRequests,
            },
            weeklyActivity,
        },
    };
    }


    async getMyPosts(
    userId: string,
    page: number = 1,
    limit: number = 10,
    topic?: string,
    ) {

        if (
            !Number.isSafeInteger(page) ||
            !Number.isSafeInteger(limit) ||
            page < 1 ||
            limit < 1 ||
            limit > 100
        ) {
            throw new BadRequestException(
                'Invalid pagination parameters',
            );
        }

        const postRepo =
            this.userRepository.manager.getRepository(Post);

        // Get all available topics

        const topics = await postRepo
            .createQueryBuilder('post')
            .select('DISTINCT post.topic', 'topic')
            .where('post.userId = :userId', { userId })
            .orderBy('post.topic', 'ASC')
            .getRawMany<{ topic: string }>();

        // Create the main post query

        const query = postRepo
            .createQueryBuilder('post')
            .where('post.userId = :userId', { userId });

        // Apply topic filter

        if (topic && topic.trim()) {
            query.andWhere(
                'post.topic = :topic',
                { topic: topic.trim() },
            );
        }

        // Count total filtered posts

        const total = await query.clone().getCount();

        // Retrieve posts with likes and comments

        const posts = await query
            .select('post.id', 'id')
            .addSelect('post.title', 'title')
            .addSelect('post.topic', 'topic')
            .addSelect('post.createdAt', 'createdAt')

            // Count likes

            .addSelect(
                subQuery => {
                    return subQuery
                        .select('COUNT(*)')
                        .from(Reaction, 'reaction')
                        .where('reaction.postId = post.id')
                        .andWhere(
                            'reaction.type = :likeType',
                        );
                },
                'likeCount',
            )

            // Count comments

            .addSelect(
                subQuery => {
                    return subQuery
                        .select('COUNT(*)')
                        .from(Comment, 'comment')
                        .where('comment.postId = post.id');
                },
                'commentCount',
            )

            .setParameter('likeType', ReactionType.LIKE)

            .orderBy('post.createdAt', 'DESC')
            .addOrderBy('post.id', 'DESC')

            .offset((page - 1) * limit)
            .limit(limit)

            .getRawMany();

        return {
            message: 'User posts fetched successfully',

            topics: topics.map(item => item.topic),

            data: posts.map(post => ({
                id: post.id,
                title: post.title,
                topic: post.topic,
                createdAt: post.createdAt,
                likeCount: Number(post.likeCount),
                commentCount: Number(post.commentCount),
            })),

            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        };
    }





    private async getWeeklyActivity(userId: string) {

    const activityRepo =
        this.userRepository.manager.getRepository(ActivityLog);

    const now = new Date();

    // Find the start of the current week (Monday)

    const start = new Date(now);

    start.setUTCHours(0, 0, 0, 0);

    const offset = (start.getUTCDay() + 6) % 7;

    start.setUTCDate(
        start.getUTCDate() - offset
    );

    // Start of next Monday

    const end = new Date(start);

    end.setUTCDate(end.getUTCDate() + 7);

    // Group activities by date in PostgreSQL

    const dateExpression = "TO_CHAR(activity.createdAt AT TIME ZONE 'UTC', 'YYYY-MM-DD')";

    const activities = await activityRepo
        .createQueryBuilder('activity')
        .innerJoin('activity.user', 'actor')
        .select(dateExpression, 'date')
        .addSelect('COUNT(*)', 'count')
        .where('actor.id = :userId', { userId })
        .andWhere(
            'activity.createdAt >= :start',
            { start },
        )
        .andWhere(
            'activity.createdAt < :end',
            { end },
        )
        .groupBy(dateExpression)
        .getRawMany<{
            date: string;
            count: string;
        }>();

    const days = [
        'Mon', 'Tue', 'Wed', 'Thu',
        'Fri', 'Sat', 'Sun',
    ];

    return days.map((day, index) => {

        const date = new Date(start);

        date.setUTCDate(
            date.getUTCDate() + index
        );

        const dateString =
            date.toISOString().split('T')[0];

        const activity = activities.find(
            item => item.date === dateString
        );

        return {
            day,
            date: dateString,
            count: Number(activity?.count ?? 0),
        };
    });
    }

    
}
