// Runs the real app in an iPhone simulator: log a set, lock the phone, and see the rest alert arrive.
import XCTest

final class UITests: XCTestCase {
    let app = XCUIApplication(), home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    override func setUp() { continueAfterFailure = false }

    func shot(_ name: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        a.name = name; a.lifetime = .keepAlways; add(a)
    }
    func button(_ start: String) -> XCUIElement { app.webViews.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", start)).firstMatch }
    func text(_ part: String) -> XCUIElement { app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch }
    func tap(_ start: String, _ line: UInt = #line) {
        let b = button(start)
        XCTAssertTrue(b.waitForExistence(timeout: 30), "no button: \(start)", line: line)
        b.tap()
    }

    func testWorkoutWithLockedPhone() {
        app.launch()
        XCTAssertTrue(button("Start, about").waitForExistence(timeout: 60)); shot("1 today")
        tap("Allow alerts")
        let allow = home.alerts.buttons["Allow"]
        XCTAssertTrue(allow.waitForExistence(timeout: 20)); allow.tap()

        tap("Exercises"); sleep(2); shot("2 exercises")
        tap("Goblet squat"); sleep(6); shot("3 exercise in 3D")
        tap("Today"); tap("Start, about"); sleep(1); shot("4 warm-up")
        app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'warm'")).firstMatch.tap()
        tap("Log set"); sleep(1); shot("5 rest timer")
        for _ in 0..<3 { tap("15 seconds less") } // 90 becomes 45 seconds
        XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
        sleep(60)
        XCUIDevice.shared.press(.home); sleep(3); shot("6 locked phone after the rest")
        let alert = home.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Rest is over'")).firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 10), "no rest alert on the locked phone")

        // Closed completely and opened again: the set is still there
        app.terminate(); app.launch()
        tap("Continue workout"); sleep(1); shot("7 after a restart")
        XCTAssertTrue(button("Set 1, ").waitForExistence(timeout: 10), "the logged set is gone")
        XCUIDevice.shared.press(.home); sleep(2)
        app.activate()
        tap("Back")
        tap("Settings"); sleep(1); shot("8 settings")
        XCTAssertTrue(text("saved on this phone only").exists)
        XCUIDevice.shared.press(.home); sleep(2)
    }
}
