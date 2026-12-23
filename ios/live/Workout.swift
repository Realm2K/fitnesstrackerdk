// Draws the workout on the Lock Screen and in the Dynamic Island. The island is always black, so the text there is light.
import ActivityKit
import SwiftUI
import WidgetKit

@main
struct LiveBundle: WidgetBundle {
    var body: some Widget { WorkoutLive(); NextWidget() }
}

struct WorkoutLive: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WorkoutAttributes.self) { c in
            LockScreenView(name: c.attributes.name, state: c.state, stale: c.isStale)
                .activityBackgroundTint(Ink.cream)
                .activitySystemActionForegroundColor(Ink.ink)
                .widgetURL(URL(string: "traininglog://workout"))
        } dynamicIsland: { c in
            let rest = c.state.rest(c.isStale)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Text(c.attributes.name).font(.subheadline).foregroundColor(Ink.cream).padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text("\(c.state.done) of \(c.state.total)").font(.subheadline).foregroundColor(Ink.cream).padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 8) {
                        HStack(spacing: 12) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(c.state.title).font(.title3.weight(.bold)).lineLimit(1).minimumScaleFactor(0.7)
                                Text(c.state.line).font(.body.weight(.semibold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
                            }
                            Spacer(minLength: 0)
                            if let rest {
                                Countdown(rest: rest).font(.system(size: 40, weight: .bold)).foregroundColor(Ink.goldSoft).multilineTextAlignment(.trailing).frame(width: 104, alignment: .trailing)
                            } else if c.state.to != nil {
                                Text("Next set").font(.headline).foregroundColor(Ink.green)
                            }
                        }
                        if let rest { RestBar(rest: rest) }
                    }
                    .foregroundColor(Ink.cream).padding(.horizontal, 4)
                }
            } compactLeading: {
                Image(systemName: "dumbbell.fill").foregroundColor(Ink.goldSoft).accessibilityLabel("Workout")
            } compactTrailing: {
                if let rest {
                    Countdown(rest: rest).font(.body.weight(.bold)).foregroundColor(Ink.goldSoft).multilineTextAlignment(.trailing).frame(width: 46)
                } else {
                    Text(c.state.to == nil ? "\(c.state.done)/\(c.state.total)" : "Next").font(.body.weight(.bold)).monospacedDigit().foregroundColor(Ink.cream)
                }
            } minimal: {
                if let rest {
                    Countdown(rest: rest).font(.caption2.weight(.bold)).foregroundColor(Ink.goldSoft).multilineTextAlignment(.center).minimumScaleFactor(0.7)
                } else {
                    Image(systemName: "dumbbell.fill").foregroundColor(Ink.goldSoft)
                }
            }
            .widgetURL(URL(string: "traininglog://workout"))
            .keylineTint(Ink.gold)
        }
    }
}
