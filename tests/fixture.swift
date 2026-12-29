// Generate a short, silent H.264 clip on the host without external media.
import AVFoundation

let output = URL(fileURLWithPath: CommandLine.arguments[1])
let writer = try AVAssetWriter(outputURL: output, fileType: .mp4)
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: 320, AVVideoHeightKey: 180
])
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input,
    sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
        kCVPixelBufferWidthKey as String: 320, kCVPixelBufferHeightKey as String: 180])
writer.add(input)
precondition(writer.startWriting())
writer.startSession(atSourceTime: .zero)
let frames = CommandLine.arguments.last == "lens" ? 600 : 100
for index in 0..<frames {
    while !input.isReadyForMoreMediaData {
        precondition(writer.status == .writing)
        Thread.sleep(forTimeInterval: 0.01)
    }
    var frame: CVPixelBuffer?
    CVPixelBufferPoolCreatePixelBuffer(nil, adaptor.pixelBufferPool!, &frame)
    let buffer = frame!
    CVPixelBufferLockBaseAddress(buffer, [])
    // Dim moving grayscale keeps white toolbar glyphs distinct in screen captures.
    let gray = CommandLine.arguments.last == "lens" ? 40 + index % 48 : 40 + index
    memset(CVPixelBufferGetBaseAddress(buffer)!, Int32(gray), CVPixelBufferGetBytesPerRow(buffer) * 180)
    CVPixelBufferUnlockBaseAddress(buffer, [])
    precondition(adaptor.append(buffer, withPresentationTime: CMTime(value: Int64(index), timescale: 10)))
}
input.markAsFinished()
let done = DispatchSemaphore(value: 0)
writer.finishWriting { done.signal() }
precondition(done.wait(timeout: .now() + 30) == .success && writer.status == .completed)
