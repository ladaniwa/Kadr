// Generate a short, silent H.264 clip on the host without external media.
import AVFoundation
import Foundation
import Darwin

struct FixtureError: Error {
    let stage: String
    let detail: String
}

func generateFixture(_ output: URL, lens: Bool) throws {
    let writer = try AVAssetWriter(outputURL: output, fileType: .mp4)
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
        AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: 320, AVVideoHeightKey: 180
    ])
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input,
        sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
            kCVPixelBufferWidthKey as String: 320, kCVPixelBufferHeightKey as String: 180])
    func failure(_ stage: String, _ detail: String = "") -> FixtureError {
        let error = writer.error.map { String(describing: $0) } ?? "none"
        return FixtureError(stage: stage, detail: "\(detail) writer.status=\(writer.status.rawValue) writer.error=\(error)")
    }
    defer { if writer.status == .writing { writer.cancelWriting() } }
    guard writer.canAdd(input) else { throw failure("add input") }
    writer.add(input)
    guard writer.startWriting() else { throw failure("start writing") }
    writer.startSession(atSourceTime: .zero)
    let frames = lens ? 600 : 100
    // A 16:9 reference with inset edges and a circular centre mark. Build
    // scanlines once so the encoder loop only copies spans into the buffer.
    var guides: [(row: Int, x: Int, length: Int)] = []
    if lens {
        for y in 4..<176 {
            if y < 7 || y >= 173 {
                guides.append((y,4,312))
            } else {
                guides.append((y,4,3))
                guides.append((y,313,3))
            }
            let dy = y - 90
            if abs(dy) <= 40 {
                let outer = Int(Double(1600 - dy * dy).squareRoot())
                let inner = Int(Double(max(0,1369 - dy * dy)).squareRoot())
                guides.append((y,160 - outer,outer - inner + 1))
                guides.append((y,160 + inner,outer - inner + 1))
            }
        }
    }
    let generationDeadline = DispatchTime.now() + 90
    for index in 0..<frames {
        // No indefinite wait and no skipped frame; an encoder failure is not a
        // valid playback test input. Drain temporary pixel objects per frame.
        let readyDeadline = DispatchTime.now() + 15
        while !input.isReadyForMoreMediaData {
            guard writer.status == .writing else { throw failure("wait ready", "frame=\(index)") }
            guard DispatchTime.now() < readyDeadline && DispatchTime.now() < generationDeadline else {
                throw failure("wait ready timeout", "frame=\(index)")
            }
            Thread.sleep(forTimeInterval: 0.01)
        }
        guard writer.status == .writing && DispatchTime.now() < generationDeadline else {
            throw failure("before append", "frame=\(index)")
        }
        try autoreleasepool {
            guard let pool = adaptor.pixelBufferPool else { throw failure("pixel pool", "frame=\(index)") }
            var frame: CVPixelBuffer?
            let created = CVPixelBufferPoolCreatePixelBuffer(nil, pool, &frame)
            guard created == kCVReturnSuccess, let buffer = frame else {
                throw failure("create pixel buffer", "frame=\(index) CVReturn=\(created)")
            }
            let locked = CVPixelBufferLockBaseAddress(buffer, [])
            guard locked == kCVReturnSuccess else { throw failure("lock pixel buffer", "frame=\(index) CVReturn=\(locked)") }
            guard let bytes = CVPixelBufferGetBaseAddress(buffer) else {
                CVPixelBufferUnlockBaseAddress(buffer, [])
                throw failure("pixel base address", "frame=\(index)")
            }
            // Dim moving grayscale keeps white toolbar glyphs distinct in screen captures.
            let gray = lens ? 40 + index % 48 : 40 + index
            memset(bytes, Int32(gray), CVPixelBufferGetBytesPerRow(buffer) * 180)
            let stride = CVPixelBufferGetBytesPerRow(buffer)
            for guide in guides {
                memset(bytes.advanced(by: guide.row * stride + guide.x * 4), 204, guide.length * 4)
            }
            // Unlock before handing the buffer to the encoder.
            let unlocked = CVPixelBufferUnlockBaseAddress(buffer, [])
            guard unlocked == kCVReturnSuccess else { throw failure("unlock pixel buffer", "frame=\(index) CVReturn=\(unlocked)") }
            guard adaptor.append(buffer, withPresentationTime: CMTime(value: Int64(index), timescale: 10)) else {
                throw failure("append", "frame=\(index)")
            }
        }
    }
    input.markAsFinished()
    let done = DispatchSemaphore(value: 0)
    writer.finishWriting { done.signal() }
    guard done.wait(timeout: .now() + 30) == .success && writer.status == .completed else { throw failure("finish writing") }
}

if CommandLine.arguments.count < 2 {
    fputs("Usage: fixture.swift output.mp4 [scenario]\n", stderr)
    exit(2)
}
do {
    try generateFixture(URL(fileURLWithPath: CommandLine.arguments[1]), lens: CommandLine.arguments.last == "lens")
} catch let error as FixtureError {
    fputs("Host fixture writer failed: \(error.stage) \(error.detail)\n", stderr)
    exit(75)
} catch {
    fputs("Host fixture writer setup failed: \(error)\n", stderr)
    exit(75)
}
