import { PrismaClient } from '../generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  // 改成 public，RagpgService 才能访问
  public pool: Pool;

  constructor() {
    // 1. 创建 pg 连接池
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
    });
    // 2. 包装成 Prisma 适配器
    const adapter = new PrismaPg(pool);
    // 3. 传给 PrismaClient
    super({ adapter });

    this.pool = pool;
  }

  async onModuleInit() {
    await this.$connect();
    console.log('PostgreSQL 数据库连接成功（Prisma 7）');
  }

  async onModuleDestroy() {
    await this.$disconnect();
    await this.pool.end();
  }
}
