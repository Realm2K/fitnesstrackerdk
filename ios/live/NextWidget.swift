// The Home Screen widget: the next workout and its day. A tap opens the app.
import SwiftUI
import WidgetKit

struct NextEntry: TimelineEntry { let date: Date; let day: NextDay? }

struct NextProvider: TimelineProvider {
    static let sample = NextDay(from: "2027-01-04", when: "Monday", title: "Workout A", line: "5 exercises, about 40 min", done: false)
    func placeholder(in context: Context) -> NextEntry { NextEntry(date: Date(), day: Self.sample) }
    func getSnapshot(in context: Context, completion: @escaping (NextEntry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : Self.entries(NextStore.load(), Date())[0])
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<NextEntry>) -> Void) {
        let list = Self.entries(NextStore.load(), Date())
        // Nothing to read, for example just after a restart before the first unlock: look again in a while. The app also says when something changed.
        completion(Timeline(entries: list, policy: list[0].day == nil ? .after(Date() + 1800) : .never))
    }
    // The text that is right now, then the later ones from their own midnight
    static func entries(_ days: [NextDay], _ now: Date) -> [NextEntry] {
        let all = days.compactMap { d in d.start.map { NextEntry(date: $0, day: d) } }.sorted { $0.date < $1.date }
        return [NextEntry(date: now, day: all.last { $0.date <= now }?.day)] + all.filter { $0.date > now }
    }
}

struct NextWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "next", provider: NextProvider()) { e in
            if #available(iOS 17.0, *) {
                NextView(day: e.day).containerBackground(Ink.cream, for: .widget)
            } else {
                NextView(day: e.day).padding(16).background(Ink.cream)
            }
        }
        .configurationDisplayName("Next workout")
        .description("Your next workout and its day.")
        .supportedFamilies([.systemSmall])
    }
}
