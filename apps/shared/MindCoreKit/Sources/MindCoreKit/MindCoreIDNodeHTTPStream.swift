import Foundation

/// Streaming resource transfer through the same W/connection as the native node socket.
/// No URLSession fallback and no body collection; callers await each bounded DATA write.
public actor MindCoreIDNodeHTTPStream {
    private let tunnel: MindCoreIDNodeTunnel
    private let reader: MindCoreIDNodeFrameReader
    private let stream: any MindCoreIDNodeStream
    private var head: Task<MindCoreIDNodeTunnelCodec.ResponseHead, Error>?
    private var writer: Task<Void, Error>?
    private var finishedBody = false
    private var canceled = false

    private init(tunnel: MindCoreIDNodeTunnel, stream: any MindCoreIDNodeStream) {
        self.tunnel = tunnel
        self.stream = stream
        self.reader = MindCoreIDNodeFrameReader(stream: stream)
    }

    public static func open(
        tunnel: MindCoreIDNodeTunnel, method: String, path: String, headers: [[String]] = []) async throws
        -> MindCoreIDNodeHTTPStream
    {
        let bytes = try MindCoreIDNodeTunnelCodec.requestHead(path: path, headers: headers, method: method)
        let stream = try await tunnel.openStream()
        do {
            try await openClawIDNodeDeadline(.seconds(10), clock: .init()) { try await stream.write(bytes) }
            return MindCoreIDNodeHTTPStream(tunnel: tunnel, stream: stream)
        } catch {
            await stream.reset(code: 4)
            await stream.stop(code: 4)
            throw error
        }
    }

    public func writeBody(_ bytes: Data) async throws {
        guard !self.canceled, !self.finishedBody else { throw MindCoreIDNodeTransportError.closed }
        let frame = try MindCoreIDNodeTunnelCodec.frame(bytes, limit: MindCoreIDNodeTunnelProtocol.maximumHTTPDataBytes)
        let previous = self.writer
        let stream = self.stream
        let task = Task {
            if let previous { try await previous.value }
            try Task.checkCancellation()
            try await openClawIDNodeDeadline(.seconds(120), clock: .init()) { try await stream.write(frame) }
        }
        self.writer = task
        do {
            try await withTaskCancellationHandler { try await task.value } onCancel: { task.cancel() }
        } catch {
            await self.cancel()
            throw error
        }
    }

    public func finishBody() async throws {
        guard !self.canceled, !self.finishedBody else { throw MindCoreIDNodeTransportError.closed }
        self.finishedBody = true
        do {
            if let writer = self.writer { try await writer.value }
            try Task.checkCancellation()
            try await self.stream.finish()
        } catch {
            await self.cancel()
            throw error
        }
    }

    public func responseHead() async throws -> MindCoreIDNodeTunnelCodec.ResponseHead {
        guard !self.canceled else { throw MindCoreIDNodeTransportError.closed }
        if let head = self.head { return try await self.waitForHead(head) }
        let reader = self.reader
        let tunnel = self.tunnel
        let task = Task {
            try await openClawIDNodeDeadline(.seconds(120), clock: .init()) {
                guard let bytes = try await reader.next(limit: MindCoreIDNodeTunnelProtocol.maximumHeadBytes) else {
                    throw MindCoreIDNodeTransportError.truncatedFrame
                }
                let response = try MindCoreIDNodeTunnelCodec.responseHead(bytes)
                guard response.status != 101 else { throw MindCoreIDNodeTransportError.invalidHead }
                await tunnel.received()
                return response
            }
        }
        self.head = task
        return try await self.waitForHead(task)
    }

    private func waitForHead(
        _ task: Task<MindCoreIDNodeTunnelCodec.ResponseHead, Error>) async throws
        -> MindCoreIDNodeTunnelCodec.ResponseHead
    {
        do {
            return try await withTaskCancellationHandler {
                try Task.checkCancellation()
                return try await task.value
            } onCancel: {
                task.cancel()
                Task { await self.cancel() }
            }
        } catch {
            await self.cancel()
            throw error
        }
    }

    public func nextBody() async throws -> Data? {
        _ = try await self.responseHead()
        let reader = self.reader
        do {
            let bytes = try await openClawIDNodeDeadline(.seconds(120), clock: .init()) {
                try await reader.next(limit: MindCoreIDNodeTunnelProtocol.maximumHTTPDataBytes)
            }
            if bytes != nil { await self.tunnel.received() }
            return bytes
        } catch {
            await self.cancel()
            throw error
        }
    }

    public func cancel() async {
        guard !self.canceled else { return }
        self.canceled = true
        self.head?.cancel()
        self.writer?.cancel()
        await self.stream.reset(code: 4)
        await self.stream.stop(code: 4)
    }
}
