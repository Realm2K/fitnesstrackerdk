// The look of the Home Screen widget. Used by ios/live/NextWidget.swift, and by the test build to draw it in every state.
import SwiftUI

struct NextView: View {
    let day: NextDay?
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Group {
                if day?.done == true { Image(systemName: "checkmark").font(.system(size: 17, weight: .bold)).foregroundColor(Ink.ink).frame(width: 38, height: 38).background(Ink.green) } else { Mark() }
            }
            .frame(width: 38, height: 38).clipShape(RoundedRectangle(cornerRadius: 9)).accessibilityHidden(true)
            Spacer(minLength: 6)
            Text(day?.when ?? "Training log").font(.subheadline.weight(.semibold)).foregroundColor(Ink.soft).lineLimit(1).minimumScaleFactor(0.8)
            Text(day?.title ?? "Your next workout").font(.title3.weight(.bold)).foregroundColor(Ink.ink).lineLimit(2).minimumScaleFactor(0.8)
            Text(day?.line ?? "Tap to open").font(.footnote).foregroundColor(Ink.soft).lineLimit(1).minimumScaleFactor(0.8).padding(.top, 2)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .widgetURL(URL(string: "traininglog://next"))
        .accessibilityElement(children: .combine)
    }
}

// The app's own picture, a dumbbell with a tick for a handle, drawn with the numbers of logo/icon.svg
struct Mark: View {
    var body: some View {
        Canvas { c, size in
            c.scaleBy(x: size.width / 1024, y: size.height / 1024)
            c.fill(Path(CGRect(x: 0, y: 0, width: 1024, height: 1024)), with: .color(Color(red: 0.114, green: 0.310, blue: 0.569)))
            let gold = Color(red: 0.957, green: 0.812, blue: 0.471), cream = Color(red: 1, green: 0.984, blue: 0.945)
            var tick = Path(); tick.move(to: CGPoint(x: 297, y: 564)); tick.addLine(to: CGPoint(x: 437, y: 704)); tick.addLine(to: CGPoint(x: 727, y: 414))
            c.stroke(tick, with: .color(gold), style: StrokeStyle(lineWidth: 132, lineJoin: .round))
            for (x, y, turn) in [(297.0, 564.0, -135.0), (727.0, 414.0, -45.0)] {
                var end = c; end.translateBy(x: x, y: y); end.rotate(by: .degrees(turn))
                end.fill(Path(roundedRect: CGRect(x: 0, y: -55, width: 148, height: 110), cornerRadius: 40), with: .color(gold))
                end.fill(Path(roundedRect: CGRect(x: -10, y: -196, width: 112, height: 392), cornerRadius: 45), with: .color(cream))
            }
        }
    }
}
