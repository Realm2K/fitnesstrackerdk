// The look of the Home Screen widget. Used by ios/live/NextWidget.swift, and by the test build to draw it in every state.
import SwiftUI

struct NextView: View {
    let day: NextDay?
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Image(systemName: day?.done == true ? "checkmark" : "dumbbell.fill")
                .font(.system(size: 17, weight: .bold)).foregroundColor(Ink.ink)
                .frame(width: 38, height: 38).background(day?.done == true ? Ink.green : Ink.gold, in: RoundedRectangle(cornerRadius: 11))
                .accessibilityHidden(true)
            Spacer(minLength: 6)
            Text(day?.when ?? "Training log").font(.subheadline.weight(.semibold)).foregroundColor(Ink.soft).lineLimit(1).minimumScaleFactor(0.8)
            Text(day?.title ?? "Your next workout").font(.title3.weight(.bold)).foregroundColor(Ink.ink).lineLimit(2).minimumScaleFactor(0.8)
            Text(day?.line ?? "Tap to open").font(.footnote).foregroundColor(Ink.soft).lineLimit(2).minimumScaleFactor(0.85).padding(.top, 2)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .widgetURL(URL(string: "traininglog://next"))
        .accessibilityElement(children: .combine)
    }
}
