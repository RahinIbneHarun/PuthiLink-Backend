import { Body, Controller, DefaultValuePipe, Delete, Get, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Query, Req, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { PostsService } from './posts.service';
import { CreatePostDto } from './dtos/create-post.dto';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { UpdatePostDto } from './dtos/update-post.dto';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

@Controller('posts')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PostsController {
  constructor(private readonly postsService: PostsService) {}

  @Post()
  @UseInterceptors(
    FilesInterceptor('files', 5, {
      storage: memoryStorage(),

      limits: {
        fileSize: 5 * 1024 * 1024,
        files: 5,
        fields: 12,
        parts: 17,
      },
    }),
  )
  createPost(
    @Req() req: any,
    @Body() createPostDto: CreatePostDto,
    @UploadedFiles() files: Express.Multer.File[] = [],
  ) {
    return this.postsService.createPost(
      req.user.id,
      createPostDto,
      files,
    );
  }

  //example requeste : GET /posts?page=2&limit=10
  @Get()
  getAllPosts(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.postsService.getAllPosts(
      Number(page) || 1,
      Number(limit) || 10,
    );
  }

@Get('saved')
getSavedPosts(
  @Req() req: any,
  @Query('page', new DefaultValuePipe(1), ParseIntPipe)
  page: number,
  @Query('limit', new DefaultValuePipe(15), ParseIntPipe)
  limit: number,
) {
  return this.postsService.getSavedPosts(
    req.user.id,
    page,
    limit,
  );
}

  // GET /posts/:id
@Get(':id')
getPostById(
  @Param('id', new ParseUUIDPipe()) id: string,
) {
  return this.postsService.getPostById(id);
}

// PATCH /posts/:id
@Patch('update/:id')
updatePost(
  @Param('id', new ParseUUIDPipe()) id: string,
  @Req() req: any,
  @Body() updatePostDto: UpdatePostDto,
) {
  return this.postsService.updatePost(
    id,
    req.user.id,
    req.user.role,
    updatePostDto,
  );
}

// DELETE /posts/:id
@Delete(':id')
deletePost(
  @Param('id', new ParseUUIDPipe()) id: string,
  @Req() req: any,
) {
  return this.postsService.deletePost(
    id,
    req.user.id,
    req.user.role,
  );
}



@Post(':id/save')
savePost(
  @Req() req: any,
  @Param('id', new ParseUUIDPipe()) id: string,
) {
  return this.postsService.savePost(
    req.user.id,
    id,
  );
}

@Delete(':id/save')
unsavePost(
  @Req() req: any,
  @Param('id', new ParseUUIDPipe()) id: string,
) {
  return this.postsService.unsavePost(
    req.user.id,
    id,
  );
}

}
