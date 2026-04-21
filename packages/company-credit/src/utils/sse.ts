export async function consumeSSEStream(
    response: Response,
    onData: (payload: string) => void
): Promise<void> {
    if (!response.body) {
        throw new Error('SSE 响应体为空')
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    const flushLines = () => {
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''

        for (const rawLine of lines) {
            const line = rawLine.replace(/\r$/, '')
            if (!line.startsWith('data: ')) continue
            onData(line.slice(6))
        }
    }

    while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        flushLines()
    }

    buffer += decoder.decode()
    flushLines()

    // 兼容服务端最后一条 data 行没有 \n 结尾。
    const tail = buffer.replace(/\r$/, '')
    if (tail.startsWith('data: ')) {
        onData(tail.slice(6))
    }
}
