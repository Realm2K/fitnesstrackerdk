// Only in test builds: uses the app in a simulator without a finger. Started with "-selftest <step>" by ios/simulator.sh.
#if DEBUG
import UIKit
import UserNotifications
import WebKit

enum SelfTest {
    static let step = UserDefaults.standard.string(forKey: "selftest")
    static let out = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]

    static func write(_ name: String, _ text: String) { try? text.write(to: out.appendingPathComponent(name + ".txt"), atomically: true, encoding: .utf8) }

    // Before the page loads: which alerts did the phone show while the app was away? (Quiet permission needs no question.)
    static func begin(_ go: @escaping () -> Void) {
        guard step != nil else { return go() }
        Alerts.center.requestAuthorization(options: [.alert, .sound, .provisional]) { _, _ in
            Alerts.center.getDeliveredNotifications { l in
                write("delivered-before-" + step!, l.map { "\($0.date) | \($0.request.identifier) | \($0.request.content.title) | \($0.request.content.body)" }.joined(separator: "\n"))
                DispatchQueue.main.async(execute: go)
            }
        }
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
            "workout": "await tap('[data-act=start][data-mode=full]'); await tap('[data-act=warm]'); await tap('[data-act=log]'); for (let i = 0; i < 6; i++) document.querySelector('[data-act=rest][data-n=\"15\"]').click(); await wait(() => Store.status() === 'cloud'); return Phone.alerts + ' ' + document.getElementById('time').textContent + ' | ' + text().slice(0, 200);",
            "beep": "await Phone.call('beep'); return 'beeped';",
            // Even with the page's own memory gone, the files bring everything back
            "restart": "if (!sessionStorage.again) { localStorage.clear(); sessionStorage.again = 1; location.reload(); return new Promise(() => {}); } await tap('[data-act=resume]'); return document.querySelectorAll('.chip.done').length + ' set logged | ' + text().slice(0, 200);",
            "settings": "await tap('[data-tab=settings]'); return text().slice(0, 900);",
        ]
        web.callAsyncJavaScript(common + (steps[step] ?? "throw new Error('no such step')"), arguments: [:], in: nil, in: .page) { r in
            switch r {
            case .success(let v): write(step, "ok | \(v)")
            case .failure(let e): if !reloads { write(step, "FAILED | \((e as NSError).userInfo)") }
            }
        }
    }

    static func writeWaiting() {
        write("background-at", ISO8601DateFormatter().string(from: Date()))
        let more = UIApplication.shared.beginBackgroundTask() // otherwise the app is frozen before the answer comes
        Alerts.center.getPendingNotificationRequests { l in
            write("waiting-alerts", l.map { r -> String in
                let at = (r.trigger as? UNCalendarNotificationTrigger)?.nextTriggerDate() ?? (r.trigger as? UNTimeIntervalNotificationTrigger)?.nextTriggerDate()
                return "\(at.map { ISO8601DateFormatter().string(from: $0) } ?? "-") | \(r.identifier) | \(r.content.title) | \(r.content.body)"
            }.sorted().joined(separator: "\n"))
            DispatchQueue.main.async { UIApplication.shared.endBackgroundTask(more) }
        }
    }
}
#endif
