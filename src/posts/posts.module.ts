import { Module } from '@nestjs/common';
import { PostsService } from './posts.service';
import { PostsController } from './posts.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Post } from './entities/post.entity';
import { ActivityLogsModule } from 'src/activity-logs/activity-logs.module';
import { StorageModule } from 'src/storage/storage.module';
import { SavedPost } from './entities/saved-post.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Post, SavedPost]), ActivityLogsModule, StorageModule],
  controllers: [PostsController],
  providers: [PostsService],
  exports: [PostsService],
})
export class PostsModule {}
