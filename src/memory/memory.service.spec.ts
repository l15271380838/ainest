import { Test, TestingModule } from '@nestjs/testing';
import { AIMessage, HumanMessage, SystemMessage } from '@langchain/core/messages';
import { MemoryService } from './memory.service';

describe('MemoryService', () => {
  let service: MemoryService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [MemoryService],
    }).compile();

    service = module.get<MemoryService>(MemoryService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should include prior turns as explicit context for follow-up questions', async () => {
    const invokeMock = jest
      .spyOn((service as any).llm, 'invoke')
      .mockResolvedValueOnce(new AIMessage('我记住了。'))
      .mockResolvedValueOnce(new AIMessage('你今年30岁，月薪3000。'));

    await service.chat('session-1', '我今年30岁了，月薪3000。');
    const result = await service.chat('session-1', '那我今年多少岁，月薪多少？');

    expect(result.reply).toBe('你今年30岁，月薪3000。');
    expect(invokeMock).toHaveBeenCalledTimes(2);

    const secondCallMessages = invokeMock.mock.calls[1][0] as Array<
      SystemMessage | HumanMessage
    >;

    expect(secondCallMessages).toHaveLength(3);
    expect(secondCallMessages[0]).toBeInstanceOf(SystemMessage);
    expect(secondCallMessages[1]).toBeInstanceOf(SystemMessage);
    expect(String(secondCallMessages[1].content)).toContain(
      '用户: 我今年30岁了，月薪3000。',
    );
    expect(String(secondCallMessages[1].content)).toContain('助手: 我记住了。');
    expect(secondCallMessages[2]).toBeInstanceOf(HumanMessage);
    expect(String(secondCallMessages[2].content)).toBe('那我今年多少岁，月薪多少？');
  });

  it('should keep session history isolated by sessionId', async () => {
    jest
      .spyOn((service as any).llm, 'invoke')
      .mockResolvedValueOnce(new AIMessage('收到，A 会话。'))
      .mockResolvedValueOnce(new AIMessage('收到，B 会话。'))
      .mockResolvedValueOnce(new AIMessage('A 会话里你说你30岁。'));

    await service.chat('session-a', '我今年30岁。');
    await service.chat('session-b', '我今年25岁。');
    const result = await service.chat('session-a', '我刚才说我多少岁？');

    expect(result.reply).toBe('A 会话里你说你30岁。');
  });
});
