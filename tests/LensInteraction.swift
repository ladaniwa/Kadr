// Run in an iOS UI test target with an active long Lens VOD in portrait,
// auto-hide enabled and VoiceOver off. The device must support PiP.
import XCTest

final class LensInteraction: XCTestCase {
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
        play.tap()
        waitFor { ["Play","Смотреть"].contains(play.label) }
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
