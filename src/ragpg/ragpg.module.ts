import { Module } from '@nestjs/common';
import { RagpgController } from './ragpg.controller';
import { RagpgService } from './ragpg.service';

@Module({
  controllers: [RagpgController],
  providers: [RagpgService],
})
export class RagpgModule {}
