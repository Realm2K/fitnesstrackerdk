// The next workout for the Home Screen widget: the page works it out (nextList in js/app.js), the app keeps it here, ios/live/NextWidget.swift shows it.
// The app and the widget are two programs and can't open each other's files. They share this one item in the keychain, through
// ios/shared.entitlements. An App Group would do the same, but then AltStore has to ask Apple for the group at every install and
// refresh, and stops if that fails. This is a copy: no training history is in here, and nothing is lost if it goes missing.
import Foundation
import Security

struct NextDay: Codable, Hashable {
    var from: String // the day this text starts to be right, like 2026-12-24
    var when: String, title: String, line: String
    var done: Bool
    var start: Date? {
        let n = from.split(separator: "-").compactMap { Int($0) }
        return n.count == 3 ? Calendar(identifier: .gregorian).date(from: DateComponents(year: n[0], month: n[1], day: n[2])) : nil
    }
}

enum NextStore {
    // Without a named group iOS puts a new item in the first group of the entitlement, which is the shared one
    private static let item: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "next-workout", kSecAttrAccount: "widget"]

    // True if it changed, so the widget is only redrawn when there is something new
    static func save(_ text: String) -> Bool {
        let data = Data(text.utf8)
        if read() == data { return false }
        let new: [CFString: Any] = [kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        var status = SecItemUpdate(item as CFDictionary, new as CFDictionary)
        if status == errSecItemNotFound { status = SecItemAdd(item.merging(new) { $1 } as CFDictionary, nil) }
        return status == errSecSuccess
    }
    static func load() -> [NextDay] { read().flatMap { try? JSONDecoder().decode([NextDay].self, from: $0) } ?? [] }

    private static func read() -> Data? {
        var out: CFTypeRef?
        let ask = item.merging([kSecReturnData: true]) { $1 }
        return SecItemCopyMatching(ask as CFDictionary, &out) == errSecSuccess ? out as? Data : nil
    }
}
