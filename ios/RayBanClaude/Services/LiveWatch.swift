import Foundation
import UIKit

// MARK: - Live watching settings (sent by the PC, see glasses.config.json there)

struct WatchSettings: Equatable {
    /// Sample one frame about this often
    var intervalSeconds: TimeInterval = 5
    /// Watching switches itself off after this time
    var timeoutMinutes: Double = 10
    /// Longest side of a frame sent to the PC, in pixels
    var maxDimension: Double = 768
    /// Frames that differ less than this from the last sent one are skipped
    var minChangePercent: Double = 4

    /// Takes over the values the PC sent; missing or nonsensical ones keep their current value.
    func merging(_ wire: [String: Any]) -> WatchSettings {
        var copy = self
        if let value = wire["interval_seconds"] as? Double, value >= 1 { copy.intervalSeconds = value }
        if let value = wire["timeout_minutes"] as? Double, value > 0 { copy.timeoutMinutes = value }
        if let value = wire["max_dimension"] as? Double, value >= 64 { copy.maxDimension = value }
        if let value = wire["min_change_percent"] as? Double, value >= 0 { copy.minChangePercent = value }
        return copy
    }

    var summary: String {
        "every \(Int(intervalSeconds)) s · \(Int(maxDimension)) px · off after \(Int(timeoutMinutes)) min"
    }
}

// MARK: - Frame preparation (downscale, and a tiny fingerprint to skip unchanged frames)

enum WatchFrame {
    struct Prepared {
        let jpeg: Data
        let signature: [UInt8]
    }

    private static let signatureSide = 16
    private static let jpegQuality: CGFloat = 0.7

    /// Downscales to `maxDimension` on the longest side. Nothing is written to disk.
    static func prepare(_ data: Data, maxDimension: Double) -> Prepared? {
        guard let image = UIImage(data: data), image.size.width > 0, image.size.height > 0 else { return nil }
        let longest = max(image.size.width, image.size.height)
        let scale = min(1.0, CGFloat(maxDimension) / longest)
        let target = CGSize(width: max(1, (image.size.width * scale).rounded()),
                            height: max(1, (image.size.height * scale).rounded()))
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let resized = UIGraphicsImageRenderer(size: target, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: target))
        }
        guard let jpeg = resized.jpegData(compressionQuality: jpegQuality),
              let fingerprint = fingerprint(of: resized) else { return nil }
        return Prepared(jpeg: jpeg, signature: fingerprint)
    }

    /// 16×16 grayscale fingerprint of the frame
    private static func fingerprint(of image: UIImage) -> [UInt8]? {
        guard let cgImage = image.cgImage else { return nil }
        let side = signatureSide
        var pixels = [UInt8](repeating: 0, count: side * side)
        let drawn = pixels.withUnsafeMutableBytes { buffer -> Bool in
            guard let context = CGContext(
                data: buffer.baseAddress, width: side, height: side, bitsPerComponent: 8,
                bytesPerRow: side, space: CGColorSpaceCreateDeviceGray(),
                bitmapInfo: CGImageAlphaInfo.none.rawValue
            ) else { return false }
            context.interpolationQuality = .low
            context.draw(cgImage, in: CGRect(x: 0, y: 0, width: side, height: side))
            return true
        }
        return drawn ? pixels : nil
    }

    /// Mean brightness difference between two fingerprints, 0–100
    static func changePercent(from old: [UInt8], to new: [UInt8]) -> Double {
        guard old.count == new.count, !old.isEmpty else { return 100 }
        let total = zip(old, new).reduce(0) { $0 + abs(Int($1.0) - Int($1.1)) }
        return Double(total) / Double(old.count) / 255.0 * 100.0
    }
}

// MARK: - Spoken commands the app handles itself

enum VoiceCommand: Equatable {
    case startWatching(goal: String?)
    case stopWatching
    /// "Stop" on its own: stop talking
    case stop

    private static let stopPhrases: Set<String> = [
        "stop", "stop stop", "stop it", "stop talking", "quiet", "be quiet", "cancel", "shut up", "stopp",
    ]
    private static let startPrefixes = [["start", "watching"], ["begin", "watching"], ["start", "to", "watch"]]
    private static let stopPrefixes = [["stop", "watching"], ["end", "watching"], ["quit", "watching"]]
    /// Filler directly after "start watching" that is not part of what to watch for
    private static let goalFiller: Set<String> = ["for", "out", "and", "please"]
    /// "stop watching" may be followed by this many more words ("now", "please")
    private static let stopTrailingWords = 2

    static func words(in text: String) -> [String] {
        text.lowercased().components(separatedBy: CharacterSet.letters.inverted).filter { !$0.isEmpty }
    }

    static func parse(_ text: String) -> VoiceCommand? {
        let said = Self.words(in: text)
        if stopPhrases.contains(said.joined(separator: " ")) { return .stop }
        if let prefix = stopPrefixes.first(where: { said.starts(with: $0) }),
           said.count <= prefix.count + stopTrailingWords {
            return .stopWatching
        }
        if let prefix = startPrefixes.first(where: { said.starts(with: $0) }) {
            let rest = Array(said.dropFirst(prefix.count))
            let goal = rest.drop(while: { goalFiller.contains($0) }).joined(separator: " ")
            return .startWatching(goal: goal.isEmpty ? nil : goal)
        }
        return nil
    }

    /// While Claude is speaking: did the user say "stop"? Words Claude itself just spoke are ignored,
    /// because the microphone may pick up the glasses' speakers.
    static func saysStop(_ heard: String, whileSpeaking spoken: Set<String>) -> Bool {
        guard let last = Self.words(in: heard).last else { return false }
        return bargeInWords.contains(last) && !spoken.contains(last)
    }

    private static let bargeInWords: Set<String> = ["stop", "stopp", "cancel", "quiet"]
}

// MARK: - The spoken confirmation word

/// Speech recognition mishears – so only the word "confirm" on its own lets a risky action through.
/// The PC checks the phrase again; anything else is a no.
enum ConfirmWord {
    static let fallback = "confirm"

    static func matches(_ text: String, word: String) -> Bool {
        text.lowercased().filter(\.isLetter) == word
    }
}
