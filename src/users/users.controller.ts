import { BadRequestException, Body, Controller, DefaultValuePipe, Delete, Get, Param, ParseIntPipe, ParseUUIDPipe, Patch, Query, Req, UseGuards } from '@nestjs/common';
import { UsersService } from './users.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { UserRole } from './enums/user-role.enum';
import { UpdateProfileDto } from './dtos/update-profile.dto';
import { UpdateUserStatusDto } from './dtos/update-user-status.dto';
import { UpdateAvatarDto, UpdateCoverDto } from './dtos/update-profile-image.dto';

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN)
  get(){
    return this.usersService.get();
  }

  @Get('me/profile')
  getMe(@Req() req: any) {
      return this.usersService.getMe(req.user.id);
  }

  @Patch('update/profile')
  updateProfile(
      @Req() req: any,
      @Body() dto: UpdateProfileDto,
  ) {
      return this.usersService.updateProfile(
          req.user.id,
          dto,
      );
  }

  @Delete('deactivate')
  deactivateUser(@Req() req: any) {
    return this.usersService.deactivateUser(req.user.id);
  }

  @Patch(':id/status')
  @Roles(UserRole.SUPER_ADMIN)
  updateUserStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() updateUserStatusDto: UpdateUserStatusDto,
  ) {
    return this.usersService.updateUserStatus(
      id,
      updateUserStatusDto.status,
    );
  }

  @Get(':id')
  @Roles(UserRole.CONSUMER)
  getById(@Param('id', new ParseUUIDPipe()) id: string){
    return this.usersService.getById(id);
  }


  @Patch('me/avatar')
  updateAvatar(
      @Req() req: any,
      @Body() dto: UpdateAvatarDto,
  ) {
      return this.usersService.updateProfile(
          req.user.id,
          dto,
      );
  }

  @Patch('me/cover')
  updateCover(
      @Req() req: any,
      @Body() dto: UpdateCoverDto,
  ) {
      return this.usersService.updateProfile(
          req.user.id,
          dto,
      );
  }

  @Get('me/dashboard')
  getProfileDashboard(@Req() req: any) {
      return this.usersService.getProfileDashboard(
          req.user.id,
      );
  }

  @Get('me/posts')
  getMyPosts(
      @Req() req: any,
      @Query('page', new DefaultValuePipe(1), ParseIntPipe)
      page: number,
      @Query('limit', new DefaultValuePipe(10), ParseIntPipe)
      limit: number,
      @Query('topic')
      topic?: string,
  ) {

      if (
          topic !== undefined &&
          (typeof topic !== 'string' || topic.length > 150)
      ) {
          throw new BadRequestException('Invalid topic');
      }

      return this.usersService.getMyPosts(
          req.user.id,
          page,
          limit,
          topic,
      );
  }

  
}
