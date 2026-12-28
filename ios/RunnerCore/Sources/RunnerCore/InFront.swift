/// What iOS's list of the apps in front tells of which one is.
public enum InFront: Equatable {
    /// The app at this place of the list.
    case listed(Int)
    /// None but the home screen.
    case home
    /// Nothing: the list is as it is whatever is in front.
    case untold
}

/// iOS 27.3's Siri app, which runs from the phone's start with empty windows over every screen. On an iPhone Duo the
/// list named it alone, over the home screen and over an app alike, and a read of it had no answer in 35 s.
public let siriApp = "com.apple.campo"
/// The keyboard's, which XCTest takes for in front wherever the phone is.
private let keyboard = "com.apple.InputUI"

/// Which app of iOS's list, by their bundle ids, is in front: the first but the home screen app, which comes along
/// with an alert.
public func appInFront(_ listed: [String?], home: String) -> InFront {
    guard let first = listed.firstIndex(where: { $0 != nil && $0 != home }) else { return .home }
    return listed[first] == siriApp ? .untold : .listed(first)
}

/// Which of the apps that run is in front, where the list does not tell: `inFront` is what XCTest takes each for. Nil
/// on the home screen.
public func appInFront(ofRunning apps: [(id: String?, inFront: Bool)], home: String) -> Int? {
    apps.firstIndex { app in
        app.inFront && app.id != nil && ![home, siriApp, keyboard].contains(app.id)
    }
}
