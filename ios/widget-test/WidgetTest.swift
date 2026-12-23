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

    // The other way in: the widget gallery. On a slow Mac the simulator's Home Screen has restarted right after "Add Widget",
    // so an Apple widget goes first: if that one does it too, it is not ours.
    func addFromGallery(_ name: String, _ search: String) -> Bool {
        let before = pid
        // Slow Macs take the tap on "Edit" for a tap on what is still moving under it, so this has a few tries
        for turn in 0..<4 {
            // Twice: the first leaves an app, the second goes to the first page, where Settings is
            XCUIDevice.shared.press(.home); sleep(3); XCUIDevice.shared.press(.home); sleep(3)
            if !home.buttons["Edit"].firstMatch.exists { hold("Settings"); press(["Edit Home Screen"]); sleep(10) }
            press(["Edit"]); if home.buttons["Add Widget"].firstMatch.waitForExistence(timeout: 10) { break }
            note("no-menu-\(turn)")
        }
        sleep(3); press(["Add Widget"]); sleep(4)
        let field = home.searchFields.firstMatch; XCTAssertTrue(field.waitForExistence(timeout: 15)); field.tap(); field.typeText(search); sleep(3)
        let row = home.cells[name].firstMatch; XCTAssertTrue(row.waitForExistence(timeout: 10)); row.tap(); sleep(3); note("gallery-" + search)
        press(["Add Widget", " Add Widget"]); sleep(8); note("gallery-added-" + search)
        let same = before == pid
        try? "\(name): Home Screen \(same ? "kept running" : "restarted")\n".write(toFile: "/tmp/widget-shots/gallery-\(search).txt", atomically: true, encoding: .utf8)
        if home.buttons["Done"].firstMatch.exists { press(["Done"]); sleep(2) }
        return same
    }
    var pid: String { home.debugDescription.components(separatedBy: "pid: ").dropFirst().first?.components(separatedBy: ",").first ?? "" }
    func testZGallery() {
        continueAfterFailure = false
        // The workout has to be over: while it is in the Dynamic Island, a tap on "Edit" beside it opens the app
        let app = XCUIApplication(); app.launchArguments = ["-selftest", "finish"]; app.launch(); sleep(25)
        XCUIDevice.shared.press(.home); sleep(3); note("finished")
        let apple = addFromGallery("Reminders", "Reminders"), ours = addFromGallery("Training log", "Training")
        XCTAssertTrue(ours || !apple, "the Home Screen restarts with our widget but not with Apple's")
    }
}
