import {
  Controller,
  Get,
  Param,
  Body,
  Post,
  Put,
  Delete,
} from '@nestjs/common';
import { OrderService } from './order.service';
import { CreateOrderDto } from './dto/creat-order.dto';
@Controller('order')
export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  @Get('list')
  getOrderList() {
    return this.orderService.getOrderList();
  }

  @Get('list/:id')
  getOrderListByid(@Param('id') id: number) {
    return this.orderService.getOrderListByid(id);
  }

  @Post('create')
  createOrder(@Body() dto: CreateOrderDto) {
    return this.orderService.createOrder(dto);
  }

  @Put('update/:id')
  update(@Body() dto: CreateOrderDto) {
    return this.orderService.updataOrder(dto);
  }

  @Delete('dalete/:id')
  delete(@Param('id') id: number) {
    return this.orderService.deleteByid(id);
  }
}
