import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Put,
  Delete,
} from '@nestjs/common';
import { DemoService } from './demo.service';
import { CreateUserDto } from './dto/create-user.dto';

@Controller('demo')
export class DemoController {
  constructor(private readonly demoService: DemoService) {}

  @Get('hello')
  getHello() {
    return this.demoService.getHello();
  }
  @Post('user')
  createUser(@Body() dto: CreateUserDto) {
    return this.demoService.createUser(dto);
  }
  @Get('user/:id')
  getUserById(@Param('id') id: string) {
    return this.demoService.getUserById(id);
  }

  @Get('list')
  getUserList(
    @Query('page') page: number,
    @Query('pagesize') pagesize: number,
  ) {
    return this.demoService.getUserList(page, pagesize);
  }

  @Put('user/:id')
  updateUser(@Param('id') id: string, @Body() dto: CreateUserDto) {
    return this.demoService.updateUser(id, dto);
  }

  @Delete('user/:id')
  deleteUser(@Param('id') id: string) {
    return this.demoService.deleteUser(id);
  }
}
