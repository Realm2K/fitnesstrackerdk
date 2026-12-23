// A robot finger that adds the widget to the Home Screen, reads it, and taps it. Run by ios/widget.sh.
import XCTest

final class WidgetTest: XCTestCase {
    let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    var n = 0
    // A simulator can write straight to the Mac
    func note(_ name: String) {
        n += 1
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "/tmp/widget-shots/\(n)-\(name).png"))
        try? home.debugDescription.write(toFile: "/tmp/widget-shots/\(n)-\(name).txt", atomically: true, encoding: .utf8)
    }
    func press(_ names: [String]) {
        for _ in 0..<20 {
            // Its place is read once and then tapped: some of these buttons are gone the moment the finger lands
            for x in names { if let f = try? home.buttons[x].firstMatch.snapshot().frame, !f.isEmpty { return home.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: f.midX, dy: f.midY)).tap() } }
            sleep(1)
        }
        note("no-" + names[0]); XCTFail("no button \(names)")
    }
    // The new widget can land on the first or the second page
    @discardableResult func look(for text: String) -> XCUIElement {
        let x = home.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
        for turn in 0..<8 {
            if x.waitForExistence(timeout: 8) && x.isHittable { return x }
            if turn % 2 == 0 { home.swipeLeft() } else { home.swipeRight() }
        }
        note("never-said"); XCTFail("the Home Screen never said \(text)")
        return x
    }

    func testWidget() {
        continueAfterFailure = false
        let app = XCUIApplication(); app.launch()
        XCTAssertTrue(app.webViews.staticTexts["Workout A"].firstMatch.waitForExistence(timeout: 90)); sleep(4)
        XCUIDevice.shared.press(.home); sleep(2); note("home")
        // Hold the app's icon and pick the small widget
        hold("Training log")
        // Just after an install iOS needs a while to find an app's widgets: until then its menu has no widget sizes
        for _ in 0..<6 where !home.buttons["Small widget"].firstMatch.waitForExistence(timeout: 5) { XCUIDevice.shared.press(.home); sleep(20); hold("Training log") }
        note("held"); press(["Small widget"]); sleep(6); note("added")
        look(for: "About"); note("next-workout")

        // A workout is started in the app: the widget has to change by itself
        app.launchArguments = ["-selftest", "workout"]; app.launch(); sleep(25); XCUIDevice.shared.press(.home); sleep(2)
        let open = look(for: "Still open"); note("still-open")
        open.tap(); XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20)); sleep(3); note("tapped")
    }

    func hold(_ icon: String) { home.icons.matching(identifier: icon).allElementsBoundByIndex.last { $0.isHittable }?.press(forDuration: 1.5); sleep(2) }

    // Not tested: adding it from the widget gallery. After "Add Widget" there the simulator's Home Screen (iOS 26.5, Intel Mac) restarts,
    // with Apple's own Reminders widget as well as with this one.
}
