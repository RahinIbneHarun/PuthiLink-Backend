import { Module } from '@nestjs/common';
import { SearchService } from './search.service';
import { SearchController } from './search.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LearningRequest } from 'src/learning-request/entities/learning-request.entity';
import { User } from 'src/users/entities/user.entity';
import { Follow } from 'src/follows/entities/follow.entity';
import { Post } from 'src/posts/entities/post.entity';

@Module({
  imports: [TypeOrmModule.forFeature([User, Post, Follow, LearningRequest])],
  controllers: [SearchController],
  providers: [SearchService],
})
export class SearchModule {}
