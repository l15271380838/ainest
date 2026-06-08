import { Injectable } from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';

@Injectable()
export class DemoService {
  // 用数组模拟数据库
  private users = [
    { id: '1', name: '大伟老师', age: 30, email: 'dawei@example.com' },
    { id: '2', name: '小明', age: 25, email: 'xiaoming@example.com' },
  ];

  getHello() {
    return {
      message: 'hello world',
      timestamp: '111',
    };
  }
  createUser(dto: CreateUserDto) {
    return {
      success: true,
      message: `用户 ${dto.name} 创建成功`,
      // 把接收到的数据原样返回，方便调试确认
      data: {
        id: Date.now(), // 用时间戳模拟自增 ID
        name: dto.name,
        age: dto.age,
        email: dto.email ?? '未填写',
      },
    };
  }

  getUserById(id: string) {
    return {
      success: true,
      message: `用户 ${id} 查询成功`,
      data: {
        id,
      },
    };
  }

  getUserList(page: number, pagesize: number) {
    return {
      success: true,
      message: `用户列表查询成功`,
      data: {
        page,
        pagesize,
      },
    };
  }

  updateUser(id: string, dto: CreateUserDto) {
    return {
      success: true,
      message: `用户 ${id} 更新成功`,
      data: {
        id,
        name: dto.name,
        age: dto.age,
        email: dto.email ?? '未填写',
      },
    };
  }

  deleteUser(id: string) {
    const index = this.users.findIndex((u) => u.id === id);
    if (index === -1) {
      return { success: false, message: `用户 ${id} 不存在` };
    }
    // 从数组中删除
    this.users.splice(index, 1);
    return {
      success: true,
      message: `用户 ${id} 删除成功`,
    };
  }
}
