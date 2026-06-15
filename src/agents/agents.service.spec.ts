import { Test, TestingModule } from '@nestjs/testing';
import { AIMessage } from '@langchain/core/messages';
import { AgentsService } from './agents.service';

describe('AgentsService', () => {
  let service: AgentsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [AgentsService],
    }).compile();

    service = module.get<AgentsService>(AgentsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should coerce string numbers for unit converter tool', async () => {
    const result = await (service as any).unitConverterTool.invoke({
      value: '12',
      fromUnit: ' KM ',
      toUnit: 'm',
    });

    expect(result).toBe('12 km = 12000 m');
  });

  it('should reject invalid numeric input for unit converter tool', async () => {
    await expect(
      (service as any).unitConverterTool.invoke({
        value: 'abc',
        fromUnit: 'km',
        toUnit: 'm',
      }),
    ).rejects.toThrow();
  });

  it('should answer simple current time questions directly', async () => {
    (service as any).timeTool = {
      invoke: jest.fn().mockResolvedValue('当前时间：2026/6/11 14:50:00'),
    };

    const result = await service.runAgent('现在几点了？');

    expect(result.answer).toBe('当前时间：2026/6/11 14:50:00');
    expect(result.steps).toEqual([
      '[调用工具] get_current_time({})',
      '[工具结果] 当前时间：2026/6/11 14:50:00',
      '[最终回答] 当前时间：2026/6/11 14:50:00',
    ]);
  });

  it('should fall back to successful tool result when model never gives final text', async () => {
    (service as any).timeTool = {
      invoke: jest.fn().mockResolvedValue('当前时间：2026/6/11 14:50:00'),
    };
    (service as any).unitConverterTool = {
      invoke: jest.fn().mockRejectedValue(new Error('bad unit')),
    };
    (service as any).llm = {
      bindTools: jest.fn().mockReturnValue({
        invoke: jest
          .fn()
          .mockResolvedValueOnce(
            new AIMessage({
              content: '',
              tool_calls: [
                { id: '1', name: 'get_current_time', args: {}, type: 'tool_call' },
              ],
            }),
          )
          .mockResolvedValueOnce(
            new AIMessage({
              content: '',
              tool_calls: [
                {
                  id: '2',
                  name: 'unit_converter',
                  args: { value: '14:50:00', fromUnit: 'time', toUnit: 'date/time' },
                  type: 'tool_call',
                },
              ],
            }),
          )
          .mockResolvedValueOnce(
            new AIMessage({
              content: '',
              tool_calls: [
                {
                  id: '3',
                  name: 'unit_converter',
                  args: { value: '14:50:00', fromUnit: 'time', toUnit: 'date/time' },
                  type: 'tool_call',
                },
              ],
            }),
          ),
      }),
    };

    const result = await service.runAgent('帮我看一下时间');

    expect(result.answer).toBe('当前时间：2026/6/11 14:50:00');
    expect(result.steps).toContain('[工具结果] 当前时间：2026/6/11 14:50:00');
    expect(result.steps).toContain('[工具错误] 工具调用失败：bad unit');
  });
});
