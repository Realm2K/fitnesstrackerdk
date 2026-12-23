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
            for x in names { let b = home.buttons[x].firstMatch; if b.exists && b.isHittable { return b.tap() } }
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
        // Holding an empty spot does nothing in the simulator, so in through the menu of the app's icon
        home.icons.matching(identifier: "Training log").allElementsBoundByIndex.last { $0.isHittable }?.press(forDuration: 1.5); sleep(2); note("held")
        press(["Edit Home Screen"]); sleep(2); note("moving"); press(["Edit"]); sleep(2); note("edit"); press(["Add Widget"]); sleep(4); note("gallery")
        let search = home.searchFields.firstMatch; XCTAssertTrue(search.waitForExistence(timeout: 15)); search.tap(); search.typeText("Training"); sleep(3); note("found")
        let mine = home.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Training log' AND elementType != %d", XCUIElement.ElementType.icon.rawValue)).allElementsBoundByIndex.last { $0.isHittable }
        XCTAssertNotNil(mine, "the widget is not in the gallery"); mine?.tap(); sleep(3); note("chosen")
        press(["Add Widget", " Add Widget"]); sleep(3)
        if home.buttons["Done"].firstMatch.exists { home.buttons["Done"].firstMatch.tap(); sleep(2) }
        look(for: "exercises, about"); note("next-workout")

        // A workout is started in the app: the widget has to change by itself
        app.launchArguments = ["-selftest", "workout"]; app.launch(); sleep(25); XCUIDevice.shared.press(.home); sleep(2)
        let open = look(for: "Still open"); note("still-open")
        open.tap(); XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20)); sleep(3); note("tapped")
    }
}
