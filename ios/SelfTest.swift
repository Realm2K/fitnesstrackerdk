// Only in test builds: uses the app in a simulator without a finger. Started with "-selftest <step>" by ios/simulator.sh.
#if DEBUG
import ActivityKit
import SwiftUI
import UIKit
import UserNotifications
import WebKit

@available(iOS 16.2, *)
enum SelfTest {
    static let step = UserDefaults.standard.string(forKey: "selftest")
    static let out = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]

    static func write(_ name: String, _ text: String) { try? text.write(to: out.appendingPathComponent(name + ".txt"), atomically: true, encoding: .utf8) }

    // Before the page loads: which alerts did the phone show while the app was away? (Quiet permission needs no question.)
    static func begin(_ go: @escaping () -> Void) {
        guard step != nil else { return go() }
        if step == "looks" { return looks() }
        if step == "widgets" { return widgets() }
        Alerts.center.requestAuthorization(options: [.alert, .sound, .provisional]) { _, _ in
            Alerts.center.getDeliveredNotifications { l in
                write("delivered-before-" + step!, l.map { "\($0.date) | \($0.request.identifier) | \($0.request.content.title) | \($0.request.content.body)" }.joined(separator: "\n"))
                DispatchQueue.main.async(execute: go)
            }
        }
    }

    // The Lock Screen view in every state, drawn inside the app
    static func looks() {
        let now = Date(), S = { (t: String, l: String, d: Int, from: Double?, to: Double?) in WorkoutAttributes.ContentState(title: t, line: l, done: d, total: 15, from: from.map { now + $0 }, to: to.map { now + $0 }) }
        let all = [S("Warm-up", "Then goblet squat", 0, nil, nil), S("Goblet squat", "Set 2 of 3: 14 kg × 8", 1, -60, 119), S("One-arm dumbbell overhead triceps extension", "Set 3 of 3: 14 kg × 12", 9, -10, 600),
                   S("Goblet squat", "Set 2 of 3: 14 kg × 8", 1, -90, -1), S("All sets done", "Open the app to finish", 15, nil, nil)]
        let view = VStack(spacing: 14) { ForEach(all, id: \.self) { LockScreenView(name: "Workout A", state: $0, stale: false).background(Ink.cream, in: RoundedRectangle(cornerRadius: 22)) } }.padding(12).frame(maxHeight: .infinity).background(Color.gray)
        UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.windows.first ?? ($0.delegate as? SceneDelegate)?.window }.first.map { $0.rootViewController = UIHostingController(rootView: view); $0.makeKeyAndVisible() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { write("looks", "ok | drawn") }
    }

    // The Home Screen widget in every state, at its smallest and its usual size
    static func widgets() {
        let D = { (w: String, t: String, l: String, d: Bool) in NextDay(from: "2027-01-04", when: w, title: t, line: l, done: d) }
        let all: [NextDay?] = [D("Today", "Workout A", "About 40 min", false), D("Done for today", "Workout B", "Next, on Thursday", true), D("Fits today", "Upper body and shoulders", "About 40 min", false),
                               D("Whenever you like", "Workout A", "Starts lighter", false), D("Still open", "Workout A", "Tap to continue", false), nil]
        let box = { (d: NextDay?, n: CGFloat) in NextView(day: d).padding(16).frame(width: n, height: n).background(Ink.cream, in: RoundedRectangle(cornerRadius: 24)) }
        let view = VStack(spacing: 12) { ForEach(0..<3) { r in HStack(spacing: 12) { box(all[r * 2], 170); box(all[r * 2 + 1], 170) } }; HStack(spacing: 12) { box(all[2], 141); box(all[3], 141) } }.frame(maxWidth: .infinity, maxHeight: .infinity).background(Color.gray)
        UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.windows.first ?? ($0.delegate as? SceneDelegate)?.window }.first.map { $0.rootViewController = UIHostingController(rootView: view); $0.makeKeyAndVisible() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { write("widgets", "ok | drawn") }
    }

    static var liveText: String {
        Activity<WorkoutAttributes>.activities.map { "\($0.activityState) | \($0.attributes.name) | \($0.content.state.title) | \($0.content.state.line) | \($0.content.state.done) of \($0.content.state.total) | until \($0.content.state.to.map { ISO8601DateFormatter().string(from: $0) } ?? "-")" }.joined(separator: "\n")
    }

    // Writes down every change of the workout on the Lock Screen, with the time
    private static var seen = ""
    static func watch() {
        let now = liveText.isEmpty ? "nothing" : liveText
        if now != seen.components(separatedBy: " ~ ").last { seen += (seen.isEmpty ? "" : "\n") + ISO8601DateFormatter().string(from: Date()) + " ~ " + now; write("live-history", seen) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { watch() }
    }

    private static var loads = 0
    static func run(_ web: WKWebView) {
        guard let step else { return }
        loads += 1
        let reloads = step == "restart" && loads == 1 // this one loads the page twice on purpose
        let common = """
        const wait = async (f, s = 90) => { for (let i = 0; i < s * 10; i++) { const x = f(); if (x) return x; await new Promise(r => setTimeout(r, 100)); } throw new Error('waited in vain for ' + f); };
        const tap = async q => { (await wait(() => document.querySelector(q))).click(); await new Promise(r => setTimeout(r, 700)); };
        await wait(() => Store.loaded && document.querySelector('nav button'));
        const text = () => document.getElementById('app').innerText;
        """
        let steps = [
            "today": "return text().slice(0, 300) + ' | safe area ' + getComputedStyle(document.getElementById('app')).paddingTop + ' | alerts ' + Phone.alerts + ' | font ' + document.fonts.check('17px \"Atkinson Hyperlegible Next\"');",
            "exercise": "await tap('[data-tab=library]'); await tap('.card'); await wait(() => Figure.state().on && document.querySelector('.stage canvas')); await new Promise(r => setTimeout(r, 3000)); return JSON.stringify(Figure.state());",
            "muscles": "await tap('[data-tab=history]'); await tap('[data-act=muscles]'); await wait(() => document.querySelector('.map.on canvas')); return 'muscle map in 3D ' + JSON.stringify(Figure.state());",
            // The creatine reminder is set for 3 minutes later, when the app is in the background
            "workout": "const soon = new Date(Date.now() + 18e4); Store.put('meta/settings', { creatine: 1, creatineAt: soon.getHours() * 60 + soon.getMinutes() }); await tap('[data-act=start][data-mode=full]'); await tap('[data-act=warm]'); await tap('[data-act=log]'); for (let i = 0; i < 6; i++) document.querySelector('[data-act=rest][data-n=\"15\"]').click(); await wait(() => Store.status() === 'cloud'); return Phone.alerts + ' ' + document.getElementById('time').textContent + ' | ' + text().slice(0, 200);",
            "beep": "await Phone.call('beep'); await Phone.call('buzz', { kind: 'log' }); await Phone.call('buzz', { kind: 'end' }); return 'beeped';",
            // Even with the page's own memory gone, the files bring everything back
            "restart": "if (!sessionStorage.again) { localStorage.clear(); sessionStorage.again = 1; location.reload(); return new Promise(() => {}); } if (!document.querySelector('.chip.done')) await tap('[data-act=resume]'); return document.querySelectorAll('.chip.done').length + ' set logged | ' + text().slice(0, 200);",
            // Filmed by ios/simulator.sh: the figure must not jump when the weight changes
            "weights": "if (!document.querySelector('.chip.done')) await tap('[data-act=resume]'); await wait(() => document.querySelector('.live.on canvas')); await new Promise(r => setTimeout(r, 1500)); for (let i = 0; i < 20; i++) { document.querySelector('[data-act=kg][data-n=\"' + (i % 2 ? -1 : 1) + '\"]').click(); await new Promise(r => setTimeout(r, 430)); } return 'changed 20 times | ' + JSON.stringify(Figure.state());",
            // Four sets, a note and the rest timer: weight and reps must stay above the timer
            "bench": "Store.put('meta/notes', { 'db-bench-press': { text: 'Bench on notch 3', at: 'x' } }); if (!document.querySelector('.dials')) await tap('[data-act=resume]'); if (document.querySelector('[data-act=jump][data-e=\"1\"]')) await tap('[data-act=jump][data-e=\"1\"]'); await wait(() => document.querySelector('.live.on canvas')); const box = q => document.querySelector(q).getBoundingClientRect(), room = Math.round(box('.dock').top - box('.dials').bottom), rows = new Set([...document.querySelectorAll('.chips.now .chip')].map(x => Math.round(x.getBoundingClientRect().top))).size; if (room < 0 || rows !== 1) throw new Error('room ' + room + ', rows ' + rows); return 'room under the reps ' + room + ' | ' + document.querySelectorAll('.chips.now .chip').length + ' sets | large text ' + document.documentElement.classList.contains('large');",
            "scrolled": "await tap('[data-tab=today]'); scrollTo(0, 420); await new Promise(r => setTimeout(r, 600)); return 'strip ' + getComputedStyle(document.body, '::before').backgroundColor;",
            "finish": "if (!document.querySelector('.chip.done')) await tap('[data-act=resume]'); await tap('[data-act=ask-finish]'); await tap('[data-act=finish]'); await wait(() => Store.status() === 'cloud'); return text().slice(0, 200);",
            "settings": "await tap('[data-tab=settings]'); return text().slice(0, 900);",
        ]
        web.callAsyncJavaScript(common + (steps[step] ?? "throw new Error('no such step')"), arguments: [:], in: nil, in: .page) { r in
            switch r {
            case .success(let v):
                if step == "workout" { watch() }
                DispatchQueue.main.asyncAfter(deadline: .now() + 2) { write("live-after-" + step, liveText); write(step, "ok | \(v)") }
            case .failure(let e): if !reloads { write(step, "FAILED | \((e as NSError).userInfo)") }
            }
        }
    }

    static func writeWaiting() {
        write("background-at", ISO8601DateFormatter().string(from: Date()))
        let more = UIApplication.shared.beginBackgroundTask() // otherwise the app is frozen before the answer comes
        write("live", liveText)
        // An update with an alert opens the Dynamic Island for a few seconds, so its large view gets on a picture too
        DispatchQueue.main.asyncAfter(deadline: .now() + 12) {
            Task {
                if let a = Activity<WorkoutAttributes>.activities.first { await a.update(a.content, alertConfiguration: .init(title: "Rest", body: "Test", sound: .default)) }
                write("island-open", ISO8601DateFormatter().string(from: Date()))
                try? await Task.sleep(nanoseconds: 1_000_000_000)
                UIApplication.shared.endBackgroundTask(more)
            }
        }
        Alerts.center.getPendingNotificationRequests { l in
            write("waiting-alerts", l.map { r -> String in
                let at = (r.trigger as? UNCalendarNotificationTrigger)?.nextTriggerDate() ?? (r.trigger as? UNTimeIntervalNotificationTrigger)?.nextTriggerDate()
                return "\(at.map { ISO8601DateFormatter().string(from: $0) } ?? "-") | \(r.identifier) | \(r.content.title) | \(r.content.body)"
            }.sorted().joined(separator: "\n"))
        }
    }
}
#endif
