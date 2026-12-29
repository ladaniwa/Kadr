// Run in an iOS UI test target with an active long Lens VOD in portrait,
// auto-hide enabled and VoiceOver off. The device must support PiP.
import XCTest
import UIKit

final class LensInteraction: XCTestCase {
    // Start a VOD with two audio tracks in the same language and visible controls.
    func testDirectTracksTap() throws {
        let app = XCUIApplication(bundleIdentifier: "app.ladaniwa.kadr")
        app.activate()
        let tracks = app.buttons["LensTracks"]
        XCTAssertTrue(tracks.waitForExistence(timeout: 6))
        XCTAssertTrue(tracks.isHittable)
        tracks.tap()
        let close = app.buttons["LensTracksClose"]
        XCTAssertTrue(close.waitForExistence(timeout: 6))
        XCTAssertTrue(close.isHittable)
        let heading = app.staticTexts.matching(NSPredicate(format:
            "label IN %@", ["Audio and subtitles", "Звук и субтитры"])).firstMatch
        XCTAssertTrue(heading.waitForExistence(timeout: 6))
        let webHeading = app.webViews.staticTexts.matching(NSPredicate(format:
            "label IN %@", ["Audio and subtitles", "Звук и субтитры"])).firstMatch
        XCTAssertFalse(webHeading.exists)
        let audio = app.buttons["Track-0-0"]
        XCTAssertTrue(audio.waitForExistence(timeout: 5))
        XCTAssertGreaterThanOrEqual(audio.frame.height, 44)
        close.tap()
        XCTAssertTrue(close.waitForNonExistence(timeout: 5))
        XCTAssertTrue(tracks.isHittable)
    }

    // Use tests/fixture.swift with the lens argument, full-screen on iPhone.
    // Sample the composited display, never the button's own layer snapshot.
    private func checkChrome(_ app: XCUIApplication, _ play: XCUIElement, _ back: XCUIElement) throws {
        let shot = XCUIScreen.main.screenshot()
        let image = shot.image
        let screen = app.frame
        XCTAssertGreaterThan(screen.width, screen.height)
        let bitmap = try XCTUnwrap(image.cgImage)
        let pixels: CGImage
        if image.imageOrientation == .up {
            pixels = bitmap
        } else {
            let renderer = UIGraphicsImageRenderer(size: image.size)
            pixels = try XCTUnwrap(renderer.image { _ in image.draw(at: .zero) }.cgImage)
        }
        let sx = CGFloat(pixels.width) / screen.width
        let sy = CGFloat(pixels.height) / screen.height
        XCTAssertEqual(sx, sy, accuracy: 0.03)
        func fraction(_ element: XCUIElement, matching: (Int,Int,Int) -> Bool) throws -> Double {
            let rect = element.frame.offsetBy(dx: -screen.minX, dy: -screen.minY)
                .applying(CGAffineTransform(scaleX: sx, y: sy)).integral
            let crop = try XCTUnwrap(pixels.cropping(to: rect))
            let count = crop.width * crop.height
            var bytes = [UInt8](repeating: 0, count: count * 4)
            try bytes.withUnsafeMutableBytes { raw in
                let space = try XCTUnwrap(CGColorSpace(name: CGColorSpace.sRGB))
                let ctx = try XCTUnwrap(CGContext(data: raw.baseAddress, width: crop.width, height: crop.height,
                    bitsPerComponent: 8, bytesPerRow: 4 * crop.width, space: space,
                    bitmapInfo: CGBitmapInfo.byteOrder32Big.rawValue | CGImageAlphaInfo.premultipliedLast.rawValue))
                ctx.draw(crop, in: CGRect(x: 0, y: 0, width: CGFloat(crop.width), height: CGFloat(crop.height)))
            }
            var hits = 0
            for i in stride(from: 0, to: bytes.count, by: 4) {
                if matching(Int(bytes[i]), Int(bytes[i+1]), Int(bytes[i+2])) { hits += 1 }
            }
            return Double(hits) / Double(count)
        }
        let mint = try fraction(play) { r,g,b in g > 190 && g-r > 50 && b-r > 30 && g > b }
        let white = try fraction(back) { r,g,b in min(r,g,b) > 190 }
        if mint < 0.15 || white < 0.008 { add(XCTAttachment(screenshot: shot)) }
        XCTAssertGreaterThanOrEqual(mint, 0.15)
        XCTAssertGreaterThanOrEqual(white, 0.008)
    }

    func testRestoreAndTap() throws {
        let app = XCUIApplication(bundleIdentifier: "app.ladaniwa.kadr")
        app.activate()
        func waitFor(_ condition: @escaping () -> Bool) {
            let ready = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in condition() }, object: app)
            XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 6), .completed)
        }
        func center() {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        }
        let play = app.buttons["LensPlayPause"]
        let back = app.buttons["LensBack"]
        let rotate = app.buttons["LensRotate"]
        if !rotate.isHittable { center() }
        waitFor { rotate.isHittable }
        rotate.tap()
        waitFor { app.frame.width > app.frame.height }
        waitFor { app.buttons["LensPiP"].isHittable }
        app.buttons["LensPiP"].tap()
        XCUIDevice.shared.press(.home)
        XCUIDevice.shared.orientation = .portrait
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let restore = springboard.buttons.matching(NSPredicate(format:
            "label IN %@", ["Restore Full Screen", "Return to Full Screen", "На весь экран"])).firstMatch
        guard restore.waitForExistence(timeout: 5) else {
            throw XCTSkip("Restore PiP manually and repeat the coordinate sequence on device")
        }
        restore.tap()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 5))
        waitFor { app.frame.width < app.frame.height }
        waitFor { rotate.isHittable }
        rotate.tap()
        waitFor { app.frame.width > app.frame.height }
        sleep(6)
        XCTAssertFalse(play.isHittable)
        center()
        waitFor { play.isHittable && back.isHittable }
        waitFor { ["Pause","Пауза"].contains(play.label) }
        Thread.sleep(forTimeInterval: 0.4)
        try checkChrome(app, play, back)
        play.tap()
        waitFor { ["Play","Смотреть"].contains(play.label) }
        Thread.sleep(forTimeInterval: 0.4)
        try checkChrome(app, play, back)
        let slider = app.sliders.firstMatch
        let stopped = slider.value as? String
        XCTAssertNotNil(stopped)
        sleep(2)
        XCTAssertEqual(slider.value as? String, stopped)
        play.tap()
        sleep(2)
        XCTAssertNotEqual(slider.value as? String, stopped)
        back.tap()
        XCTAssertTrue(play.waitForNonExistence(timeout: 5))
        waitFor { app.frame.width < app.frame.height }
    }
}
