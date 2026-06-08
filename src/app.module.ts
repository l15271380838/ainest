import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DemoModule } from './demo/demo.module';
import { OrderModule } from './order/order.module';
import { PrismaModule } from './prisma/prisma.module';
import { UserModule } from './user/user.module';
import { ConfigModule } from '@nestjs/config';
import { PostModule } from './post/post.module';
@Module({
  imports: [
    DemoModule,
    OrderModule,
    PrismaModule,
    UserModule,
    ConfigModule.forRoot({
      isGlobal: true, // 让所有模块都能读取到环境变量
      envFilePath: '.env', // 明确指定 .env 文件路径
    }),
    PostModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
