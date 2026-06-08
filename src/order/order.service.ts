import { Injectable } from '@nestjs/common';
import { CreateOrderDto } from './dto/creat-order.dto';
@Injectable()
export class OrderService {
  private order = [
    { id: '1', name: '大伟老师', age: 30, email: 'dawei@example.com' },
    { id: '2', name: '小明', age: 25, email: 'xiaoming@example.com' },
  ];

  getOrderList() {
    return {
      success: true,
      message: '订单列表查询成功  ',
      data: {
        orderList: [{ id: '1', name: '订单1', price: 100 }],
      },
    };
  }

  getOrderListByid(id) {
    return {
      success: true,
      message: '订单列表查询成功 111 ' + id,
      data: {
        orderList: [{ id: '1', name: '订单1', price: 100 }],
      },
    };
  }

  createOrder(dto: CreateOrderDto) {
    return {
      success: true,
      message: '订单创建成功',
      data: dto,
    };
  }

  updataOrder(dto: CreateOrderDto) {
    return {
      success: true,
      message: '订单up成功',
      data: dto,
    };
  }

  deleteByid(id) {
    const index = this.order.findIndex((u) => u.id === id);
    if (index === -1) {
      return { success: false, message: `${id} 不存在` };
    }
    // 从数组中删除
    this.order.splice(index, 1);
    return {
      success: true,
      message: ` ${id} 删除成功`,
    };
  }
}
