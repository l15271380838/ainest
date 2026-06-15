// src/config.ts
// 所有可变参数集中在这里，换模型只改这一个文件

export const config = {
  ollama: {
    // Ollama 服务地址
    baseUrl: 'http://localhost:11434',

    // 对话模型：qwen3.5:0.8b
    // 确认已拉取：ollama pull qwen3.5:0.8b
    chatModel: 'qwen3.5:0.8b',

    // 向量化模型（RAG 用）
    // 确认已拉取：ollama pull mxbai-embed-large
    embedModel: 'mxbai-embed-large',

    // 温度：0 = 最保守，1 = 最随机
    // 知识问答用 0.1~0.3，创意写作用 0.7~1.0
    temperature: 0.3,
    numCtx: 512, // 缩小上下文窗口，默认是4096，改成512足够翻译用
    numPredict: 32, // 翻译结果通常很短，进一步缩小最大输出
    stream: false, // 关闭流式输出，减少IO开销
    verbose: false, // 关闭LangChain的调试日志
    keepAlive: '5m', // 保持模型常驻几分钟，避免每次请求都冷启动
    think: false, // 关闭思考输出，避免小任务长时间占用
    requestTimeoutMs: 30000, // 给冷启动留出空间，同时避免接口无限挂起
  },
};
