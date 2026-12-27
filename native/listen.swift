// Turns speech into text on this Mac, with Apple's own speech recognition. Noodle starts it while the microphone is on.
//
// Reads 16 kHz mono signed 16-bit little-endian sound from stdin until it closes, and prints a JSON line per piece:
// {"text":"...","final":false}. A final piece never changes, and the next one follows on from it.
// If it can't go on it prints {"error":"language"} or {"error":"other"}, and what happened on stderr.
import AVFAudio
import Foundation
import Speech

func say(_ line: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: line, options: [.sortedKeys]) else { return }
  FileHandle.standardOutput.write(data + [10])
}

func fail(_ code: String, _ why: String) -> Never {
  FileHandle.standardError.write(Data((why + "\n").utf8))
  say(["error": code])
  exit(1)
}

@main struct Listen {
  static func main() async {
    do { try await run() } catch { fail("other", "\(error)") }
  }

  static func run() async throws {
    var found: Locale?
    for id in ["en-GB", "en-US"] where found == nil {
      found = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: id))
    }
    guard let locale = found else { fail("language", "English is not supported") }
    let words = SpeechTranscriber(locale: locale, preset: .progressiveTranscription)

    // Asks for the English files. macOS often has them already without saying so, and then this returns at once.
    if await AssetInventory.status(forModules: [words]) != .installed {
      do { try await AssetInventory.assetInstallationRequest(supporting: [words])?.downloadAndInstall() } catch { fail("language", "\(error)") }
    }

    let sent = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: true)!
    let wanted = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [words]) ?? sent
    guard wanted.commonFormat == .pcmFormatInt16, wanted.sampleRate == 16000, wanted.channelCount == 1 else {
      fail("other", "Wants \(wanted)")
    }

    let (sound, feed) = AsyncStream.makeStream(of: AnalyzerInput.self)
    let analyzer = SpeechAnalyzer(modules: [words], options: nil)
    let reading = Task {
      for try await piece in words.results {
        say(["text": String(piece.text.characters), "final": piece.isFinal])
      }
    }
    try await analyzer.start(inputSequence: sound)

    // Reading stdin blocks, so it gets a thread of its own.
    Thread.detachNewThread {
      var left = Data()
      while true {
        let more = FileHandle.standardInput.availableData
        if more.isEmpty { break }
        left += more
        let frames = left.count / 2
        guard frames > 0, let buffer = AVAudioPCMBuffer(pcmFormat: wanted, frameCapacity: AVAudioFrameCount(frames)) else { continue }
        buffer.frameLength = AVAudioFrameCount(frames)
        left.withUnsafeBytes { buffer.int16ChannelData![0].update(from: $0.bindMemory(to: Int16.self).baseAddress!, count: frames) }
        left = Data(left.dropFirst(frames * 2))
        feed.yield(AnalyzerInput(buffer: buffer))
      }
      feed.finish()
    }
    // Waits for stdin to close, then for the last words.
    try await analyzer.finalizeAndFinishThroughEndOfInput()
    try await reading.value
  }
}
