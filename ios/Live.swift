// The workout on the Lock Screen and in the Dynamic Island (a Live Activity).
// Used by the app, which starts and updates it, and by ios/live, which draws it.
import ActivityKit
import SwiftUI

@available(iOS 16.2, *)
struct WorkoutAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var title: String, line: String, done: Int, total: Int
        var from: Date?, to: Date? // the rest that is running, or the last one
        // iPhone counts down by itself. When it marks the activity as stale, rest is over.
        func rest(_ stale: Bool) -> ClosedRange<Date>? {
            guard !stale, let from, let to, from < to, to > Date() else { return nil }
            return from...to
        }
    }
    let id: String, name: String
}

enum Ink {
    static let cream = Color(red: 0.984, green: 0.957, blue: 0.890), ink = Color(red: 0.149, green: 0.137, blue: 0.114), soft = Color(red: 0.361, green: 0.333, blue: 0.275)
    static let gold = Color(red: 0.925, green: 0.733, blue: 0.306), goldSoft = Color(red: 0.957, green: 0.812, blue: 0.471), green = Color(red: 0.863, green: 0.918, blue: 0.851)
}

@available(iOS 16.2, *)
struct Countdown: View {
    let rest: ClosedRange<Date>
    var body: some View { Text(timerInterval: rest, countsDown: true, showsHours: false).monospacedDigit().lineLimit(1) }
}

@available(iOS 16.2, *)
struct RestBar: View {
    let rest: ClosedRange<Date>
    var body: some View { ProgressView(timerInterval: rest, countsDown: false, label: { EmptyView() }, currentValueLabel: { EmptyView() }).tint(Ink.gold) }
}

@available(iOS 16.2, *)
struct LockScreenView: View {
    let name: String, state: WorkoutAttributes.ContentState, stale: Bool
    var body: some View {
        let rest = state.rest(stale)
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(name)
                Spacer()
                Text("\(state.done) of \(state.total) sets done")
            }
            .font(.subheadline).foregroundColor(Ink.soft)
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(state.title).font(.title3.weight(.bold)).lineLimit(2).minimumScaleFactor(0.8)
                    Text(state.line).font(.body.weight(.semibold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
                }
                Spacer(minLength: 0)
                if let rest {
                    Countdown(rest: rest).font(.system(size: 44, weight: .bold)).multilineTextAlignment(.trailing).frame(width: 112, alignment: .trailing)
                } else if state.to != nil {
                    Text("Next set").font(.headline).padding(.horizontal, 12).padding(.vertical, 8).background(Ink.green, in: RoundedRectangle(cornerRadius: 12))
                }
            }
            if let rest { RestBar(rest: rest) }
        }
        .foregroundColor(Ink.ink)
        .padding(16)
    }
}
