// Turns speech into text on this Mac, with Apple's own speech recognition. Noodle starts it while the microphone is on.
//
// Reads 16 kHz mono signed 16-bit little-endian sound from stdin until it closes, and prints JSON lines:
// {"ready":true} once prepared, then {"text":"...","final":false} per piece. A final piece never changes, and the
// next one follows on from it. Optional NOODLE_HINTS holds a JSON array of domain words to bias dictation toward.
// If it can't go on it prints {"error":"language"} or {"error":"other"}, and what happened on stderr.
@preconcurrency import AVFAudio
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

func readHints() -> [String] {
  guard let raw = ProcessInfo.processInfo.environment["NOODLE_HINTS"],
        let data = raw.data(using: .utf8),
        let list = try? JSONSerialization.jsonObject(with: data) as? [String] else { return [] }
  return Array(list.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }.prefix(100))
}

func convert(_ input: AVAudioPCMBuffer, using converter: AVAudioConverter, to format: AVAudioFormat) -> AVAudioPCMBuffer? {
  let ratio = format.sampleRate / input.format.sampleRate
  let capacity = max(1, AVAudioFrameCount(ceil(Double(input.frameLength) * ratio)) + 16)
  guard let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else { return nil }
  var error: NSError?
  var fed = false
  let status = converter.convert(to: out, error: &error) { _, outStatus in
    if fed { outStatus.pointee = .noDataNow; return nil }
    fed = true
    outStatus.pointee = .haveData
    return input
  }
  return (status == .haveData || status == .inputRanDry) && out.frameLength > 0 ? out : nil
}

@main struct Listen {
  static func main() async {
    do { try await run() } catch { fail("other", "\(error)") }
  }

  static func run() async throws {
    let candidates = [Locale.current, Locale(identifier: "en-GB"), Locale(identifier: "en-US")]
    var dictation: DictationTranscriber?
    var fallback: SpeechTranscriber?

    for candidate in candidates where dictation == nil {
      if let locale = await DictationTranscriber.supportedLocale(equivalentTo: candidate) {
        dictation = DictationTranscriber(locale: locale, preset: .progressiveLongDictation)
      }
    }
    if dictation == nil {
      for candidate in candidates where fallback == nil {
        if let locale = await SpeechTranscriber.supportedLocale(equivalentTo: candidate) {
          fallback = SpeechTranscriber(locale: locale, preset: .progressiveTranscription)
        }
      }
    }
    guard let module: any SpeechModule = dictation ?? fallback else {
      fail("language", "No supported speech locale found")
    }

    // Asks for the language files. macOS often has them already without saying so, and then this returns at once.
    if await AssetInventory.status(forModules: [module]) != .installed {
      do { try await AssetInventory.assetInstallationRequest(supporting: [module])?.downloadAndInstall() } catch { fail("language", "\(error)") }
    }

    let sent = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: true)!
    let wanted = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [module]) ?? sent
    let direct = wanted.commonFormat == .pcmFormatInt16 && wanted.sampleRate == 16000 && wanted.channelCount == 1
    let converter = direct ? nil : AVAudioConverter(from: sent, to: wanted)
    if !direct && converter == nil { fail("other", "Cannot convert to \(wanted)") }

    let (sound, feed) = AsyncStream.makeStream(of: AnalyzerInput.self)
    let analyzer = SpeechAnalyzer(modules: [module], options: nil)

    let hints = readHints()
    if !hints.isEmpty {
      let context = AnalysisContext()
      context.contextualStrings[.general] = hints
      try? await analyzer.setContext(context)
    }

    try await analyzer.prepareToAnalyze(in: wanted)

    let reading = Task {
      if let d = dictation {
        for try await piece in d.results {
          say(["text": String(piece.text.characters), "final": piece.isFinal])
        }
      } else if let s = fallback {
        for try await piece in s.results {
          say(["text": String(piece.text.characters), "final": piece.isFinal])
        }
      }
    }
    try await analyzer.start(inputSequence: sound)
    say(["ready": true])

    let emit: (AVAudioPCMBuffer) -> Void = { buffer in
      if let converter {
        if let converted = convert(buffer, using: converter, to: wanted) { feed.yield(AnalyzerInput(buffer: converted)) }
      } else {
        feed.yield(AnalyzerInput(buffer: buffer))
      }
    }

    // Reading stdin blocks, so it gets a thread of its own.
    Thread.detachNewThread {
      var left = Data()
      while true {
        let more = FileHandle.standardInput.availableData
        if more.isEmpty { break }
        left += more
        let frames = left.count / 2
        guard frames > 0, let buffer = AVAudioPCMBuffer(pcmFormat: sent, frameCapacity: AVAudioFrameCount(frames)) else { continue }
        buffer.frameLength = AVAudioFrameCount(frames)
        left.withUnsafeBytes { buffer.int16ChannelData![0].update(from: $0.bindMemory(to: Int16.self).baseAddress!, count: frames) }
        left = Data(left.dropFirst(frames * 2))
        emit(buffer)
      }
      // Trailing silence (~160 ms) gives the recognizer a clean boundary to finalize the last word.
      if let tail = AVAudioPCMBuffer(pcmFormat: sent, frameCapacity: 2560) {
        tail.frameLength = 2560
        memset(tail.int16ChannelData![0], 0, 2560 * 2)
        emit(tail)
      }
      feed.finish()
    }
    // Waits for stdin to close, then for the last words.
    try await analyzer.finalizeAndFinishThroughEndOfInput()
    try await reading.value
  }
}
