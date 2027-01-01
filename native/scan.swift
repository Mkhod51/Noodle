// Gets a scanned page into Noodle. Noodle starts it for one job, and it ends when that is done.
//
// scan phone   Opens the document scanner on the student's iPhone, as Notes does. macOS does this itself, so Noodle never
//              asks for the camera. Prints a JSON line as things happen, and ends early if stdin closes:
//              {"phone":"name"} once the iPhone has been asked, then {"page":"<JPEG in base64>"} for each page.
// scan photo   Reads a photo from stdin, straightens it and cuts it down to the paper, and prints one {"page":...} line.
// scan read    Reads a picture of a printed page from stdin and prints its words, with Apple's own text recognition, as one
//              {"lines":[{"text":"...","at":[left,top,right,bottom],"tall":0.01,"drop":0,"sure":0.9}]} line. Places are parts of
//              the page's width and height, from the top left. "tall" is the height of the letters, which a crooked line's box
//              isn't, and "drop" is how far the line has sunk by its right end.
//
// If it can't go on it prints {"error":"nophone"}, {"error":"cancelled"}, {"error":"unreadable"} or {"error":"other"}.
import AppKit
import CoreImage
import PDFKit
import Vision

let LONGEST: CGFloat = 1800

func say(_ line: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: line, options: [.sortedKeys]) else { return }
  FileHandle.standardOutput.write(data + [10])
}

func fail(_ code: String, _ why: String = "") -> Never {
  if !why.isEmpty { FileHandle.standardError.write(Data((why + "\n").utf8)) }
  say(["error": code])
  exit(1)
}

let context = CIContext()

func send(_ image: CIImage) -> Bool {
  let scale = min(1, LONGEST / max(image.extent.width, image.extent.height))
  let small = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
  guard let space = CGColorSpace(name: CGColorSpace.sRGB),
        let jpeg = context.jpegRepresentation(of: small, colorSpace: space, options: [kCGImageDestinationLossyCompressionQuality as CIImageRepresentationOption: 0.85]) else { return false }
  say(["page": jpeg.base64EncodedString()])
  return true
}

// The paper in a photo, seen from straight above. A photo with no clear edge of paper is left as it is.
func paper(_ image: CIImage) -> CIImage {
  let look = VNDetectDocumentSegmentationRequest()
  try? VNImageRequestHandler(ciImage: image, options: [:]).perform([look])
  guard let found = look.results?.first, found.confidence > 0.6 else { return image }
  let box = found.boundingBox
  guard box.width * box.height > 0.1 else { return image }
  let size = image.extent
  func corner(_ p: CGPoint) -> CIVector { CIVector(x: size.minX + p.x * size.width, y: size.minY + p.y * size.height) }
  return image.applyingFilter("CIPerspectiveCorrection", parameters: [
    "inputTopLeft": corner(found.topLeft), "inputTopRight": corner(found.topRight),
    "inputBottomLeft": corner(found.bottomLeft), "inputBottomRight": corner(found.bottomRight),
  ])
}

func pages(ofPDF data: Data) -> [CIImage] {
  guard let pdf = PDFDocument(data: data) else { return [] }
  return (0..<pdf.pageCount).compactMap { n in
    guard let page = pdf.page(at: n) else { return nil }
    var box = page.bounds(for: .mediaBox).size
    if page.rotation % 180 != 0 { box = CGSize(width: box.height, height: box.width) }
    let scale = LONGEST / max(box.width, box.height)
    let picture = page.thumbnail(of: NSSize(width: box.width * scale, height: box.height * scale), for: .mediaBox)
    return picture.tiffRepresentation.flatMap { CIImage(data: $0) }
  }
}

func photo() -> Never {
  let data = FileHandle.standardInput.readDataToEndOfFile()
  // The phone notes which way up it was held, so turn the photo to match.
  guard let image = CIImage(data: data, options: [.applyOrientationProperty: true]) else { fail("unreadable") }
  if !send(paper(image)) { fail("other", "Could not write the page") }
  exit(0)
}

func read() -> Never {
  let data = FileHandle.standardInput.readDataToEndOfFile()
  guard let image = CIImage(data: data, options: [.applyOrientationProperty: true]) else { fail("unreadable") }
  let look = VNRecognizeTextRequest()
  look.recognitionLevel = .accurate
  look.usesLanguageCorrection = true
  look.automaticallyDetectsLanguage = true
  do { try VNImageRequestHandler(ciImage: image, options: [:]).perform([look]) } catch { fail("other", "\(error)") }
  let shape = image.extent.width / image.extent.height
  func places(_ n: CGFloat) -> Double { (Double(n) * 100000).rounded() / 100000 }
  let lines = (look.results ?? []).compactMap { found -> [String: Any]? in
    guard let best = found.topCandidates(1).first else { return nil }
    let box = found.boundingBox
    let tall = hypot((found.topLeft.x - found.bottomLeft.x) * shape, found.topLeft.y - found.bottomLeft.y)
    return ["text": best.string, "at": [box.minX, 1 - box.maxY, box.maxX, 1 - box.minY].map(places), "tall": places(tall),
      "drop": places(found.topLeft.y - found.topRight.y), "sure": places(CGFloat(best.confidence))]
  }
  say(["lines": lines])
  exit(0)
}

// Takes what the iPhone sends. macOS asks whoever has the keyboard whether they would like a picture.
final class Taker: NSView, NSServicesMenuRequestor {
  override var acceptsFirstResponder: Bool { true }
  override func validRequestor(forSendType sendType: NSPasteboard.PasteboardType?, returnType: NSPasteboard.PasteboardType?) -> Any? {
    if let type = returnType, type == .pdf || NSImage.imageTypes.contains(type.rawValue) { return self }
    return super.validRequestor(forSendType: sendType, returnType: returnType)
  }
  func readSelection(from board: NSPasteboard) -> Bool {
    let found: [CIImage]
    if let pdf = board.data(forType: .pdf) { found = pages(ofPDF: pdf) }
    else if let image = NSImage(pasteboard: board)?.tiffRepresentation.flatMap({ CIImage(data: $0) }) { found = [paper(image)] }
    else { return false }
    let sent = found.map(send)
    // Let macOS finish handing over before leaving.
    DispatchQueue.main.async { sent.contains(true) ? leave() : leave("unreadable") }
    return true
  }
}

// How long to look for the iPhone, and how long to wait for a page once macOS has put its own window away.
let LOOK: TimeInterval = 6
let ARRIVE: TimeInterval = 3

var before: NSRunningApplication?

// Ends the job and gives the keyboard back to the app the student was in, unless they have moved on already.
func leave(_ code: String? = nil) {
  if NSApp.isActive, let before {
    NSApp.yieldActivation(to: before)
    before.activate()
  }
  if let code { fail(code) }
  exit(0)
}

// The "Scan Documents" item in the menu macOS fills in, and the name of its device. Titles are in the student's language,
// so go by the picture on the item, or failing that by the order: photo, scan, sketch. The device's name is greyed out above.
func scanner(in items: [NSMenuItem]) -> (item: NSMenuItem, name: String)? {
  var name = "iPhone"
  var group: [NSMenuItem] = []
  func pick() -> NSMenuItem? {
    group.first { $0.image.map { String(describing: $0).contains("viewfinder") } ?? false } ?? (group.count == 3 ? group[1] : nil)
  }
  for item in items {
    if let menu = item.submenu {
      menu.update()
      if let found = scanner(in: menu.items) { return (found.item, item.title) }
    } else if item.action != nil && item.isEnabled {
      group.append(item)
    } else {
      if let found = pick() { return (found, name) }
      group = []
      if !item.title.isEmpty { name = item.title }
    }
  }
  return pick().map { ($0, name) }
}

func phone() -> Never {
  before = NSWorkspace.shared.frontmostApplication
  let app = NSApplication.shared
  app.setActivationPolicy(.accessory)

  // macOS only offers the scanner to an app that has the keyboard, so there is a window, too faint to see.
  let area = NSScreen.main?.visibleFrame ?? .zero
  let window = NSWindow(contentRect: NSRect(x: area.midX, y: area.midY, width: 2, height: 2), styleMask: [.titled], backing: .buffered, defer: false)
  window.alphaValue = 0.01
  window.ignoresMouseEvents = true
  let taker = Taker(frame: NSRect(x: 0, y: 0, width: 2, height: 2))
  window.contentView = taker

  // macOS fills this item in with what the iPhone can do, but only in the main menu.
  let bar = NSMenu(), first = NSMenuItem(), menu = NSMenu()
  let device = NSMenuItem(title: "", action: nil, keyEquivalent: "")
  device.identifier = NSMenuItem.importFromDeviceIdentifier
  bar.addItem(first)
  first.submenu = menu
  menu.addItem(device)
  app.mainMenu = bar

  Thread.detachNewThread {
    _ = FileHandle.standardInput.readDataToEndOfFile()
    DispatchQueue.main.async { leave() }
  }

  DispatchQueue.main.async {
    app.activate(ignoringOtherApps: true)
    window.makeKeyAndOrderFront(nil)
    window.makeFirstResponder(taker)
  }

  let start = Date()
  var asked = false
  var gone: Date?
  Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { _ in
    if asked {
      // Nothing says that the student cancelled, so go by macOS closing its own window with no page after it.
      if app.windows.contains(where: { $0 !== window && $0.isVisible }) { gone = nil }
      else { gone = gone ?? Date() }
      if let gone, Date().timeIntervalSince(gone) > ARRIVE { leave("cancelled") }
      return
    }
    menu.update()
    device.submenu?.update()
    if let found = scanner(in: device.submenu?.items ?? []), let owner = found.item.menu {
      asked = true
      say(["phone": found.name])
      // This only comes back when the student has finished or cancelled on the phone.
      owner.performActionForItem(at: owner.index(of: found.item))
    } else if Date().timeIntervalSince(start) > LOOK {
      leave("nophone")
    }
  }
  app.run()
  exit(0)
}

switch CommandLine.arguments.dropFirst().first {
case "photo": photo()
case "phone": phone()
case "read": read()
default: fail("other", "Say phone, photo or read")
}
