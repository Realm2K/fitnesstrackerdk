// The iPhone app: the web app in a full-screen page, plus what a web page can't do on an iPhone.
// Everything stays on the phone. js/phone.js is the other half of this file.
import ActivityKit
import AVFoundation
import UIKit
import UserNotifications
import WebKit
import WidgetKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    static var opened = "" // what opened the app: "rest" (the rest alert or the workout on the Lock Screen), "remind", "next" (the widget) or nothing
    static func open(_ by: String) { opened = by; NotificationCenter.default.post(name: .init("opened"), object: nil) }

    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    // In the open app the page beeps by itself, so the rest alert stays quiet
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent n: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) {
        done(n.request.identifier == Alerts.restID ? [] : [.banner, .list, .sound])
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive r: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        AppDelegate.open(r.notification.request.identifier == Alerts.restID ? "rest" : "remind")
        done()
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let w = UIWindow(windowScene: scene)
        w.backgroundColor = UIColor(named: "Cream")
        window = w
        open(options.urlContexts)
        let show = { w.rootViewController = PageController(); w.makeKeyAndVisible() }
        #if DEBUG
        if #available(iOS 16.2, *) { SelfTest.begin(show) }
        #else
        show()
        #endif
    }
    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) { open(contexts) }
    // Only the workout on the Lock Screen and the Home Screen widget open the app with an address
    private func open(_ contexts: Set<UIOpenURLContext>) {
        guard let url = contexts.first?.url else { return }
        AppDelegate.open(url.host == "next" ? "next" : "rest")
    }
    #if DEBUG
    func sceneDidEnterBackground(_ scene: UIScene) { if #available(iOS 16.2, *) { SelfTest.writeWaiting() } }
    #endif
}

// MARK: - Saved data: one file per document, in the part of the app that iPhone backups include

enum Files {
    static let dir: URL = {
        let d = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("training", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }()
    // "sessions/2026-12-22-abc" becomes "sessions%2F2026-12-22-abc.json"
    static func url(_ path: String) -> URL? {
        guard !path.isEmpty, path.count < 200, let name = path.addingPercentEncoding(withAllowedCharacters: CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-_"))) else { return nil }
        return dir.appendingPathComponent(name + ".json")
    }
    static func save(_ path: String, _ text: String) throws {
        guard let u = url(path) else { throw CocoaError(.fileWriteInvalidFileName) }
        try Data(text.utf8).write(to: u, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
    static func load(_ collection: String) throws -> [[String]] {
        // A file that can't be read makes the whole call fail: js/store.js writes nothing before it has seen everything
        try FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil).compactMap { u in
            guard u.pathExtension == "json", let path = u.deletingPathExtension().lastPathComponent.removingPercentEncoding, path.hasPrefix(collection + "/") else { return nil }
            return [String(path.dropFirst(collection.count + 1)), String(decoding: try Data(contentsOf: u), as: UTF8.self)]
        }
    }
}

extension Files {
    // In the folder the Files app shows. Earlier months stay as they are.
    static func backup(_ month: String, _ text: String) throws {
        guard month.range(of: "^\\d{4}-\\d\\d$", options: .regularExpression) != nil else { throw CocoaError(.fileWriteInvalidFileName) }
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        try Data(text.utf8).write(to: docs.appendingPathComponent("training-backup-\(month).json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
}

// MARK: - Alerts

enum Alerts {
    static let restID = "rest", center = UNUserNotificationCenter.current()

    static func state(_ done: @escaping (String) -> Void) {
        center.getNotificationSettings { s in
            let t = s.authorizationStatus == .notDetermined ? "undecided" : s.authorizationStatus == .denied ? "off" : "on"
            DispatchQueue.main.async { done(t) }
        }
    }
    static func rest(at: Double?, title: String, body: String, sound: Bool) {
        center.removePendingNotificationRequests(withIdentifiers: [restID])
        center.removeDeliveredNotifications(withIdentifiers: [restID])
        guard let at, at - Date().timeIntervalSince1970 > 0.5 else { return }
        let c = UNMutableNotificationContent()
        c.title = title; c.body = body
        if sound { c.sound = UNNotificationSound(named: UNNotificationSoundName("beeps.wav")) }
        center.add(UNNotificationRequest(identifier: restID, content: c, trigger: UNTimeIntervalNotificationTrigger(timeInterval: at - Date().timeIntervalSince1970, repeats: false)))
    }
    static func reminders(_ list: [[String: Any]]) {
        let old = UserDefaults.standard.stringArray(forKey: "reminders") ?? []
        center.removePendingNotificationRequests(withIdentifiers: old)
        center.removeDeliveredNotifications(withIdentifiers: old)
        var ids: [String] = []
        for x in list.prefix(40) {
            guard let id = x["id"] as? String, let at = x["at"] as? [Int], at.count == 5 else { continue }
            let c = UNMutableNotificationContent()
            c.title = x["title"] as? String ?? ""; c.body = x["body"] as? String ?? ""; c.sound = .default
            // By date and clock time, so it is right in every time zone and after the clocks change
            let when = DateComponents(year: at[0], month: at[1], day: at[2], hour: at[3], minute: at[4])
            ids.append("remind-" + id)
            center.add(UNNotificationRequest(identifier: "remind-" + id, content: c, trigger: UNCalendarNotificationTrigger(dateMatching: when, repeats: false)))
        }
        UserDefaults.standard.set(ids, forKey: "reminders")
    }
    // The same every day at the same time, also if the app is never opened again
    static func daily(_ list: [[String: Any]]) {
        center.getPendingNotificationRequests { l in
            center.removePendingNotificationRequests(withIdentifiers: l.map(\.identifier).filter { $0.hasPrefix("daily-") })
            for x in list.prefix(10) {
                guard let id = x["id"] as? String, let at = x["at"] as? [Int], at.count == 2 else { continue }
                let c = UNMutableNotificationContent()
                c.title = x["title"] as? String ?? ""; c.body = x["body"] as? String ?? ""; c.sound = .default
                center.add(UNNotificationRequest(identifier: "daily-" + id, content: c, trigger: UNCalendarNotificationTrigger(dateMatching: DateComponents(hour: at[0], minute: at[1]), repeats: true)))
            }
        }
    }
}

// MARK: - The workout on the Lock Screen and in the Dynamic Island. ios/Live.swift has the look.

@available(iOS 16.2, *)
@MainActor
enum Live {
    private static var queue: Task<Void, Never>?
    static func show(_ now: [String: Any]?) {
        let before = queue
        queue = Task { await before?.value; await set(now) } // one at a time, in order
    }
    private static func set(_ now: [String: Any]?) async {
        let shown = Activity<WorkoutAttributes>.activities, saved = UserDefaults.standard
        guard let now, let id = now["id"] as? String else {
            for a in shown { await a.end(nil, dismissalPolicy: .immediate) }
            return saved.removeObject(forKey: "live")
        }
        let date = { (k: String) in (now[k] as? Double).map { Date(timeIntervalSince1970: $0) } }, text = { (k: String) in now[k] as? String ?? "" }
        let state = WorkoutAttributes.ContentState(title: text("title"), line: text("line"), done: now["done"] as? Int ?? 0, total: now["total"] as? Int ?? 0, from: date("from"), to: date("to"))
        let content = ActivityContent(state: state, staleDate: state.to.flatMap { $0 > Date() ? $0 : nil })
        for a in shown where a.attributes.id != id { await a.end(nil, dismissalPolicy: .immediate) }
        if let a = shown.first(where: { $0.attributes.id == id && ($0.activityState == .active || $0.activityState == .stale) }) { return await a.update(content) }
        // Swiped away: leave it away until the next workout
        guard saved.string(forKey: "live") != id, ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        if (try? Activity.request(attributes: WorkoutAttributes(id: id, name: text("name")), content: content)) != nil { saved.set(id, forKey: "live") }
    }
}

// MARK: - The page

final class PageController: UIViewController, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKURLSchemeHandler {
    private var web: WKWebView!
    private var cover: UIView?
    private var player: AVAudioPlayer?
    private var sleepTimer: Timer?
    private let home = URL(string: "training://app/index.html")!

    override var preferredStatusBarStyle: UIStatusBarStyle { .darkContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        let conf = WKWebViewConfiguration()
        conf.setURLSchemeHandler(self, forURLScheme: "training")
        conf.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "app")
        web = WKWebView(frame: view.bounds, configuration: conf)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.navigationDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.isOpaque = false
        web.backgroundColor = UIColor(named: "Cream")
        web.scrollView.backgroundColor = UIColor(named: "Cream")
        web.allowsLinkPreview = false
        #if DEBUG
        if #available(iOS 16.4, *) { web.isInspectable = true }
        #endif
        view.backgroundColor = UIColor(named: "Cream")
        view.addSubview(web)
        // The same picture as the launch screen, until the page has something to show
        let logo = UIImageView(image: UIImage(named: "LaunchLogo"))
        logo.contentMode = .center
        logo.backgroundColor = UIColor(named: "Cream")
        logo.frame = view.bounds
        logo.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(logo)
        cover = logo
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak self] in self?.uncover() }
        web.load(URLRequest(url: home))
        NotificationCenter.default.addObserver(forName: .init("opened"), object: nil, queue: .main) { [weak self] _ in
            self?.web.evaluateJavaScript("dispatchEvent(new Event('phone-opened'))")
        }
    }

    // The page first draws as if there were no status bar, and then moves down. Uncover it when that has reached the screen:
    // two drawings after the page knows about the bar (viewDidLoad uncovers it in any case after some seconds).
    private func settle() {
        guard cover != nil else { return }
        let bar = view.safeAreaInsets.top >= 1
        let wait = """
        const app = document.getElementById('app'), drawn = () => new Promise(r => requestAnimationFrame(r))
        for (let i = 0; bar && i < 300 && !(parseFloat(getComputedStyle(app).paddingTop) > 0); i++) await drawn()
        await drawn(); await drawn()
        """
        web.callAsyncJavaScript(wait, arguments: ["bar": bar], in: nil, in: .page) { [weak self] _ in
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { self?.uncover() }
        }
    }
    private func uncover() {
        guard let old = cover else { return }
        cover = nil
        UIView.animate(withDuration: 0.15, animations: { old.alpha = 0 }) { _ in old.removeFromSuperview() }
    }

    // The page's own files, and nothing from the internet
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let root = Bundle.main.bundleURL.appendingPathComponent("web").standardizedFileURL
        guard let url = task.request.url else { return task.didFailWithError(URLError(.badURL)) }
        let file = root.appendingPathComponent(url.path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else { return task.didFailWithError(URLError(.fileDoesNotExist)) }
        let type = ["html": "text/html", "js": "text/javascript", "css": "text/css", "webp": "image/webp", "woff2": "font/woff2"][file.pathExtension] ?? "application/octet-stream"
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": type.hasPrefix("text") ? type + "; charset=utf-8" : type, "Content-Length": String(data.count)])!)
        task.didReceive(data)
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.scheme == "training" ? .allow : .cancel)
    }
    #if DEBUG
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { if #available(iOS 16.2, *) { SelfTest.run(webView) } }
    #endif
    // iOS can close the page in the background to free memory. Everything is saved, so just open it again.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.load(URLRequest(url: home)) }

    // MARK: Calls from js/phone.js

    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage, replyHandler reply: @escaping (Any?, String?) -> Void) {
        guard let m = message.body as? [String: Any], let name = m["name"] as? String else { return reply(nil, "bad call") }
        switch name {
        case "save":
            guard let path = m["path"] as? String, let text = m["text"] as? String else { return reply(nil, "bad call") }
            do { try Files.save(path, text); reply(true, nil) } catch { reply(nil, error.localizedDescription) }
        case "load":
            do { reply(try Files.load(m["collection"] as? String ?? ""), nil) } catch { reply(nil, error.localizedDescription) }
        case "backup":
            do { try Files.backup(m["month"] as? String ?? "", m["text"] as? String ?? ""); reply(true, nil) } catch { reply(nil, error.localizedDescription) }
        case "alerts": Alerts.state { reply($0, nil) }
        case "ask":
            Alerts.center.requestAuthorization(options: [.alert, .sound]) { _, _ in Alerts.state { reply($0, nil) } }
        case "settings":
            if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }
            reply(true, nil)
        case "rest":
            Alerts.rest(at: m["at"] as? Double, title: m["title"] as? String ?? "", body: m["body"] as? String ?? "", sound: m["sound"] as? Bool ?? true)
            reply(true, nil)
        case "reminders":
            Alerts.reminders(m["list"] as? [[String: Any]] ?? [])
            reply(true, nil)
        case "daily":
            Alerts.daily(m["list"] as? [[String: Any]] ?? [])
            reply(true, nil)
        case "live":
            if #available(iOS 16.2, *) { Live.show(m["now"] as? [String: Any]) }
            reply(true, nil)
        case "next":
            if NextStore.save(m["text"] as? String ?? "[]") { WidgetCenter.shared.reloadTimelines(ofKind: "next") }
            reply(true, nil)
        case "opened":
            reply(AppDelegate.opened, nil)
            AppDelegate.opened = ""
            settle()
        case "beep": beep(); reply(true, nil)
        case "buzz":
            if m["kind"] as? String == "end" { UINotificationFeedbackGenerator().notificationOccurred(.success) } else { UIImpactFeedbackGenerator(style: .medium).impactOccurred() }
            reply(true, nil)
        case "awake": awake(m["on"] as? Bool ?? false); reply(true, nil)
        case "share": share(m["file"] as? String ?? "backup.json", m["text"] as? String ?? "", reply)
        default: reply(nil, "unknown call")
        }
    }

    // Heard with silent mode on, like the iPhone's own timer. Music gets quieter for a moment and carries on.
    private func beep() {
        guard let url = Bundle.main.url(forResource: "beeps", withExtension: "wav") else { return }
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, options: [.mixWithOthers, .duckOthers])
        try? session.setActive(true)
        player = try? AVAudioPlayer(contentsOf: url)
        player?.play()
        AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.3) { [weak self] in
            guard self?.player?.isPlaying != true else { return }
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
        }
    }

    // The screen stays on during a workout, but not all night if the workout is forgotten
    private func awake(_ on: Bool) {
        sleepTimer?.invalidate()
        UIApplication.shared.isIdleTimerDisabled = on
        guard on else { return }
        sleepTimer = Timer.scheduledTimer(withTimeInterval: 20 * 60, repeats: false) { _ in UIApplication.shared.isIdleTimerDisabled = false }
    }

    private func share(_ name: String, _ text: String, _ reply: @escaping (Any?, String?) -> Void) {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent((name as NSString).lastPathComponent)
        do { try Data(text.utf8).write(to: file, options: .atomic) } catch { return reply(nil, error.localizedDescription) }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.completionWithItemsHandler = { _, done, _, _ in reply(done, nil) }
        sheet.popoverPresentationController?.sourceView = view
        present(sheet, animated: true)
    }
}
