import Foundation
import Combine
import SwiftUI
import UIKit
import MWDATCore

enum SessionState: String {
    case disconnected = "Disconnected"
    case idle = "Ready"
    case standby = "Say \"Hey Claude\""
    case listening = "Listening"
    case thinking = "Thinking"
    case speaking = "Speaking"
}

/// Which route a question is currently taking to Claude
enum Route: Equatable {
    /// Claude Code on the PC
    case pc
    /// PC not reachable
    case none
}

@MainActor
final class SessionViewModel: ObservableObject {
    @Published private(set) var state: SessionState = .disconnected
    @Published private(set) var transcript: [TranscriptMessage] = []
    @Published private(set) var currentTranscription: String = ""
    @Published private(set) var isConnected: Bool = false
    @Published private(set) var isProcessing: Bool = false
    @Published var errorMessage: String?
    @Published var notice: String?

    @Published var config: ClaudeConfig {
        didSet {
            guard config != oldValue else { return }
            applyConfig()
            config.save()
            if config.wakeWordEnabled != oldValue.wakeWordEnabled, state == .idle || state == .standby { goIdle() }
            if config.memoryEnabled != oldValue.memoryEnabled { syncMemory() }
        }
    }

    /// Connected via Tailscale (away) instead of the home Wi-Fi
    @Published private(set) var viaTailscale = false

    @Published var activeFrameSource: FrameSourceType = .iPhone {
        didSet { if activeFrameSource != oldValue { switchFrameSource() } }
    }
    @Published private(set) var frameSourceStatus: FrameSourceStatus = .disconnected

    /// Pairing from QR code – waiting for confirmation
    @Published var pendingPairing: PairingRequest?
    /// Read-back of a risky action – waiting for the spoken "confirm" (anything else is a no)
    @Published private(set) var pendingPermission: PermissionRequest?

    /// Live watching: frames are sampled and sent to Claude until it is stopped or times out
    @Published private(set) var isWatching = false
    @Published private(set) var watchGoal: String?
    /// Interval, timeout and resolution as configured on the PC
    @Published private(set) var watchSettings = WatchSettings()

    @Published var codeToast: DetectedCode?

    let modeManager = ModeManager()
    let bridge: ClaudeBridge
    let speechManager = SpeechManager()
    let cameraManager = CameraManager()
    let rayBanManager = RayBanManager()
    let phoneActions = PhoneActionHandler()
    /// What Claude remembers about you – in demo mode only in memory
    let memory = MemoryStore(persistent: !DemoMode.isActive)

    private var cancellables = Set<AnyCancellable>()
    private var watchdog: Task<Void, Never>?
    private var watchTask: Task<Void, Never>?
    /// Fingerprint of the watch frame sent last – frames that barely differ are skipped
    private var lastWatchSignature: [UInt8]?
    /// Ticks in a row without a camera frame
    private var watchMisses = 0
    /// After this many ticks without a frame, a photo is taken instead
    private let watchMissLimit = 2
    /// "PC unreachable" was already said for the current outage
    private var announcedUnreachable = false
    static let unreachableAnnouncement = "PC unreachable."
    /// The photo Claude received last (for "Take a photo" → save to the photo library)
    private var lastPhoto: (data: Data, date: Date)?
    /// For this long the last photo still counts as "the photo from just now"
    private let lastPhotoValidity: TimeInterval = 120
    /// Without a delivery confirmation, a message counts as lost after this time
    private let ackTimeout: UInt64 = 10_000_000_000
    /// Without a reply from Claude, "Thinking" ends after this time
    private let replyTimeout: UInt64 = 180_000_000_000
    /// After a reply, wait this long for a follow-up, then go back to the wake word
    private let followUpTimeout: TimeInterval = 8
    /// After the double tap, wait this long for the question (as after "Hey Claude")
    private let gestureListenTimeout: TimeInterval = 7
    /// After a read-back, wait this long for "confirm"
    private let confirmListenTimeout: TimeInterval = 12
    /// Question for the capture button – `VisionIntent` recognizes from it that a photo is needed
    static let gesturePhotoQuestion = "What do you see?"

    init(config: ClaudeConfig = ClaudeConfig.load()) {
        self.config = config
        self.bridge = ClaudeBridge(config: config)
        applyConfig()
        setupBindings()
        setupBridgeCallbacks()
        setupSpeechCallbacks()
        setupPhoneActions()
        memory.onChange = { [weak self] in self?.syncMemory() }
        if DemoMode.isActive {
            loadDemo()
        } else {
            rayBanManager.startMonitoringRegistration()
            // The glasses take priority: if paired, they are the camera (iPhone only as a fallback)
            if rayBanManager.isRegistered { activeFrameSource = .rayBan }
        }
    }

    /// Sample conversation for screenshots (`-demo`): nothing is started or sent
    private func loadDemo() {
        activeFrameSource = .rayBan
        isConnected = true
        frameSourceStatus = .connected
        modeManager.setActiveMode(VisionMode.hvac)
        transcript = [
            TranscriptMessage(role: .user, text: "How old is the boiler and what does F28 mean?"),
            TranscriptMessage(role: .assistant, text: "A Thermavia CondensPro 24 from 2014, so a good twelve years old. F28 means: ignition failed – first check whether the gas valve is open."),
            TranscriptMessage(role: .user, text: "Set a timer for ten minutes for the pasta."),
            TranscriptMessage(role: .system, text: "📱 Timer \"Pasta\" set for 10 min"),
            TranscriptMessage(role: .assistant, text: "On it – I'll let you know in ten minutes."),
        ]
        var confirmation: ActionConfirmation?
        if DemoMode.showConfirmation {
            transcript.append(TranscriptMessage(role: .user, text: "Call Mom."))
            transcript.append(TranscriptMessage(role: .system, text: "📱 Follow-up on the iPhone: call Mom (mobile)"))
            confirmation = ActionConfirmation(kind: .call, title: "Call Mom?",
                                              options: [.init(label: "Mom (mobile)", value: "+490000000000")])
        }
        phoneActions.showDemo(timerLabel: "Pasta", seconds: 9 * 60 + 41, confirmation: confirmation)
        memory.loadDemo(["Daughter is named Mia, birthday on May 3", "Drinks espresso without sugar", "Works as a heating engineer"])
        state = .standby
    }

    // MARK: - Setup

    private func applyConfig() {
        bridge.updateConfig(config)
        speechManager.setLanguage(config.speechLanguage)
        speechManager.setPauseThreshold(config.speechPauseThreshold)
        speechManager.wakeWordEnabled = config.wakeWordEnabled
        phoneActions.memory = config.memoryEnabled ? memory : nil
        cameraManager.configure(frameInterval: config.videoFrameInterval, jpegQuality: config.videoJPEGQuality)
        rayBanManager.configure(frameInterval: config.videoFrameInterval, jpegQuality: config.videoJPEGQuality)
        rayBanManager.gesturesEnabled = config.glassesGestures
    }

    private func setupBindings() {
        // Pass mode and action changes on to the UI. The glasses are deliberately
        // NOT passed on – otherwise every video frame would recompute the whole UI.
        [modeManager.objectWillChange, phoneActions.objectWillChange, memory.objectWillChange].forEach { publisher in
            publisher.sink { [weak self] _ in self?.objectWillChange.send() }.store(in: &cancellables)
        }

        bridge.$state
            .sink { [weak self] state in self?.bridgeStateChanged(state) }
            .store(in: &cancellables)

        bridge.$isRemote
            .sink { [weak self] remote in self?.viaTailscale = remote }
            .store(in: &cancellables)

        // Glasses paired later → use the glasses from now on
        rayBanManager.$isRegistered
            .removeDuplicates()
            .dropFirst()
            .filter { $0 }
            .sink { [weak self] _ in self?.activeFrameSource = .rayBan }
            .store(in: &cancellables)

        rayBanManager.$connectionStatus
            .sink { [weak self] status in
                guard let self, self.activeFrameSource == .rayBan else { return }
                self.frameSourceStatus = status
            }
            .store(in: &cancellables)

        // Touchpad and capture button of the glasses (like Meta AI)
        rayBanManager.onGesture = { [weak self] gesture in self?.handleGlassesGesture(gesture) }

        cameraManager.$connectionStatus
            .sink { [weak self] status in
                guard let self, self.activeFrameSource == .iPhone else { return }
                self.frameSourceStatus = status
            }
            .store(in: &cancellables)

        speechManager.$transcribedText
            .sink { [weak self] text in
                guard let self else { return }
                self.currentTranscription = text
                // Wake the camera while the question is still being spoken ("What does it say on the …") – saves waiting time
                if self.speechManager.listenMode == .command, VisionIntent.needsImage(text) {
                    self.activeSource.prepareCapture()
                }
            }
            .store(in: &cancellables)

        cameraManager.$lastDetectedCode
            .compactMap { $0 }
            .sink { [weak self] code in self?.handleDetectedCode(code) }
            .store(in: &cancellables)

        NotificationCenter.default.publisher(for: .audioInterruptionBegan)
            .sink { [weak self] _ in
                self?.speechManager.stopListening()
                self?.speechManager.stopSpeaking()
                if self?.isConnected == true { self?.state = .idle }
            }
            .store(in: &cancellables)

        // After a call or similar, listen for the wake word again
        NotificationCenter.default.publisher(for: .audioInterruptionEnded)
            .sink { [weak self] _ in self?.goIdle() }
            .store(in: &cancellables)
    }

    private func bridgeStateChanged(_ bridgeState: ClaudeBridge.ConnectionState) {
        isConnected = bridgeState == .connected
        switch bridgeState {
        case .connected:
            errorMessage = nil
            announcedUnreachable = false
        case .failed(let message):
            errorMessage = message
            connectionDown()
            // Never fail silently: say it once per outage (the app keeps retrying on its own)
            if !announcedUnreachable {
                announcedUnreachable = true
                announce(Self.unreachableAnnouncement)
            }
        case .disconnected, .connecting:
            connectionDown()
        }
    }

    private func connectionDown() {
        finishProcessing()
        pendingPermission = nil
        if isWatching { endWatching(reason: "disconnected") }
        guard state != .disconnected else { return }
        speechManager.releaseMicrophone()
        state = .disconnected
    }

    private func setupBridgeCallbacks() {
        bridge.onConnected = { [weak self] in
            guard let self else { return }
            try? AudioSessionManager.shared.configureForVoiceChat()
            self.syncMemory() // Claude on the PC gets the memory list with the first message
            if !self.activeSource.isRunning { self.startActiveFrameSource() }
            self.goIdle()
        }
        bridge.onMemory = { [weak self] op, items in self?.applyMemoryFromPC(op: op, items: items) }
        bridge.onReply = { [weak self] reply in self?.handleReply(reply) }
        bridge.onEdit = { [weak self] id, text in
            guard let self, let index = self.transcript.firstIndex(where: { $0.id == id }) else { return }
            self.transcript[index].text = text
        }
        bridge.onAck = { [weak self] id in
            guard let self, let index = self.transcript.firstIndex(where: { $0.id == id }) else { return }
            self.transcript[index].delivered = true
            self.armWatchdog(replyTimeout: true)
        }
        bridge.onCaptureRequest = { [weak self] id, reason in
            Task { await self?.handleCaptureRequest(id: id, reason: reason) }
        }
        bridge.onPermissionRequest = { [weak self] request in self?.handlePermissionRequest(request) }
        bridge.onPermissionResolved = { [weak self] id in
            if self?.pendingPermission?.id == id { self?.pendingPermission = nil }
        }
        bridge.onPhoneAction = { [weak self] action in
            Task { await self?.handlePhoneAction(action) }
        }
        bridge.onServerError = { [weak self] message in
            self?.errorMessage = message
            self?.finishProcessing()
        }
        bridge.onWatch = { [weak self] update in self?.applyWatch(update) }
    }

    private func setupSpeechCallbacks() {
        speechManager.onSpeechPause = { [weak self] text in
            Task { await self?.handleUserSpeech(text) }
        }
        // "Stop" while Claude was speaking: quiet at once – and an open read-back counts as answered with no
        speechManager.onBargeInStop = { [weak self] in
            guard let self else { return }
            let open = self.pendingPermission
            self.dismissOpenAction()
            self.state = self.restingState
            self.goIdle()
            if let open { Task { await self.answerPermission(open, allow: false) } }
        }
        speechManager.onWakeWord = { [weak self] in
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            self?.state = .listening
        }
        speechManager.onSpeechFinished = { [weak self] in
            guard let self, self.state == .speaking else { return }
            // A read-back is open: listen for "confirm", whatever the follow-up setting says
            if self.awaitsConfirmation {
                self.startListening(noSpeechTimeout: self.confirmListenTimeout)
            } else if self.config.autoListen && self.canTalk {
                // Wait briefly for a follow-up – with the wake word, return to standby afterwards
                self.startListening(noSpeechTimeout: self.config.wakeWordEnabled ? self.followUpTimeout : nil)
            } else {
                self.goIdle()
            }
        }
        // Listening ended without a command (silence, error) → back to standby
        speechManager.onListeningStopped = { [weak self] _ in
            guard let self, self.state == .listening else { return }
            self.goIdle()
        }
    }

    private func setupPhoneActions() {
        phoneActions.latestPhoto = { [weak self] in
            guard let self else { return nil }
            if let recent = self.lastPhoto, Date().timeIntervalSince(recent.date) < self.lastPhotoValidity {
                return recent.data
            }
            return await self.takePhoto()
        }
        phoneActions.onTimerFired = { [weak self] timer in
            UINotificationFeedbackGenerator().notificationOccurred(.warning)
            let text = timer.isAlarm ? "Alarm: \(timer.label)." : "Your timer \(timer.label) has finished."
            self?.transcript.append(TranscriptMessage(role: .system, text: "⏱ \(text)"))
            self?.speak(text)
        }
    }

    /// PC connected → PC; otherwise nothing (there is no route without your own PC)
    var route: Route { isConnected ? .pc : .none }

    /// Can a question be asked right now?
    var canTalk: Bool { route != .none }

    /// Resting state without active recording: with wake word "Say Hey Claude", otherwise "Ready"
    private var restingState: SessionState {
        guard canTalk else { return .disconnected }
        return config.wakeWordEnabled ? .standby : .idle
    }

    /// Back to the resting state – with the wake word, the app listens for "Hey Claude" again.
    func goIdle() {
        guard !speechManager.isSpeaking else { return }
        if canTalk && config.wakeWordEnabled {
            speechManager.enterStandby()
        } else {
            speechManager.releaseMicrophone() // without the wake word nobody needs the microphone
        }
        state = isProcessing ? .thinking : restingState
    }

    // MARK: - Foreground / Background

    /// Locked or in your pocket: with pocket mode the app keeps listening through the glasses
    /// (background audio), otherwise it releases the microphone. Back in the foreground it resumes.
    func scenePhaseChanged(_ phase: ScenePhase) {
        switch phase {
        case .background:
            if !config.listenWhenLocked {
                speechManager.releaseMicrophone()
                // End the glasses session cleanly before the app is suspended – otherwise the glasses can get stuck
                rayBanManager.releaseCamera()
                if state == .standby || state == .listening { state = .idle }
            }
        case .active:
            Task { await phoneActions.refreshTimers() }
            // If the glasses were released before suspending, the gestures come back now
            if activeFrameSource == .rayBan, canTalk { rayBanManager.restoreGestureSession() }
            if !speechManager.isSpeaking, !speechManager.isListening, state != .disconnected { goIdle() }
        default:
            break
        }
    }

    // MARK: - Connection

    func connect() async {
        errorMessage = nil
        guard config.isConfigured else {
            errorMessage = "Not paired yet – scan the QR code in the PC dashboard"
            return
        }
        await bridge.connect()
    }

    func disconnect() {
        if isWatching { endWatching(reason: "disconnected") }
        speechManager.releaseMicrophone()
        speechManager.stopSpeaking()
        cameraManager.stop()
        rayBanManager.stop()
        bridge.disconnect()
        frameSourceStatus = .disconnected
        state = .disconnected
    }

    /// Links into the app: pairing (`raybanclaude://pair?…`) or callback from the Meta AI app.
    func handleIncomingURL(_ url: URL) {
        if let pairing = PairingRequest(url: url) {
            pendingPairing = pairing
            return
        }
        guard URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?
            .contains(where: { $0.name == "metaWearablesAction" }) == true else {
            if url.host == PairingRequest.urlHost {
                errorMessage = "Invalid pairing code – generate a new one in the dashboard"
            }
            return
        }
        Task {
            do {
                _ = try await Wearables.shared.handleUrl(url)
            } catch {
                errorMessage = "Meta AI callback failed: \(error.localizedDescription)"
            }
        }
    }

    func confirmPairing() {
        guard let pairing = pendingPairing else { return }
        pendingPairing = nil
        var updated = config
        updated.gatewayHost = pairing.host
        updated.remoteHost = pairing.remote ?? ""
        updated.gatewayPort = pairing.port
        updated.channelToken = pairing.token
        config = updated
        notice = "Paired with \(pairing.host)"
        Task { await connect() }
    }

    func connectGlasses() async {
        await rayBanManager.register()
    }

    // MARK: - Frame source

    private func switchFrameSource() {
        cameraManager.stop()
        rayBanManager.stop()
        frameSourceStatus = .disconnected
        if canTalk { startActiveFrameSource() }
    }

    private func startActiveFrameSource() {
        do {
            switch activeFrameSource {
            case .iPhone: try cameraManager.start()
            case .rayBan: try rayBanManager.start()
            }
        } catch {
            frameSourceStatus = .error(error.localizedDescription)
            errorMessage = error.localizedDescription
        }
    }

    private var activeSource: any FrameSource {
        switch activeFrameSource {
        case .iPhone: return cameraManager
        case .rayBan: return rayBanManager
        }
    }

    // MARK: - QR codes / barcodes

    private func handleDetectedCode(_ code: DetectedCode) {
        if modeManager.activeMode.id == VisionMode.qrScanner.id {
            Task { await sendText("I scanned a \(code.typeLabel) code: \(code.value). What is this?") }
            return
        }
        codeToast = code
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in
            if self?.codeToast?.timestamp == code.timestamp { self?.codeToast = nil }
        }
    }

    func sendCodeToChat(_ code: DetectedCode) {
        codeToast = nil
        Task { await sendText("I scanned a \(code.typeLabel) code: \(code.value). What is this?") }
    }

    func copyCodeToClipboard(_ code: DetectedCode) {
        UIPasteboard.general.string = code.value
        codeToast = nil
        notice = "Copied"
    }

    // MARK: - Speech

    /// Microphone button: listen immediately in standby or idle, cancel while listening
    func toggleListening() {
        if speechManager.listenMode == .command {
            speechManager.stopListening()
            goIdle()
        } else {
            startListening()
        }
    }

    func startListening(noSpeechTimeout: TimeInterval? = nil) {
        do {
            try speechManager.startListening(mode: .command, noSpeechTimeout: noSpeechTimeout)
            state = .listening
            errorMessage = nil
        } catch {
            errorMessage = error.localizedDescription
            goIdle()
        }
    }

    func interruptSpeaking() {
        speechManager.stopSpeaking()
        state = restingState
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in
            self?.startListening()
        }
    }

    // MARK: - Glasses gestures

    /// Like Meta AI: double tap → listen immediately (no wake word, even in the middle of an answer),
    /// capture button → photo and "What do you see?", back → cancel.
    private func handleGlassesGesture(_ gesture: GlassesGesture) {
        guard activeFrameSource == .rayBan else { return }
        guard canTalk else {
            notice = "Not connected to the PC"
            return
        }
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        switch gesture {
        case .listen:
            startListening(noSpeechTimeout: gestureListenTimeout)
        case .photo:
            speechManager.stopSpeaking()
            rayBanManager.prepareCapture() // Wake the camera before the question goes out
            Task { await sendText(Self.gesturePhotoQuestion) }
        case .cancel:
            speechManager.stopSpeaking()
            speechManager.stopListening()
            goIdle()
        }
    }

    // MARK: - Sending

    func sendText(_ text: String) async {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        await handleUserSpeech(trimmed)
    }

    private func handleUserSpeech(_ text: String) async {
        // Open read-back? Then only the word "confirm" on its own lets it through – anything else is a no.
        if let request = pendingPermission {
            await answerPermission(request, allow: ConfirmWord.matches(text, word: bridge.confirmWord))
            goIdle()
            return
        }
        if let confirmation = phoneActions.confirmation {
            if confirmation.options.count == 1, ConfirmWord.matches(text, word: bridge.confirmWord) {
                confirmAction(confirmation.options[0])
            } else {
                dismissAction()
            }
            goIdle()
            return
        }
        // Commands the app handles itself: "stop", "start watching …", "stop watching"
        if let command = VoiceCommand.parse(text) {
            currentTranscription = ""
            await run(command)
            return
        }
        guard !isProcessing else {
            notice = "Claude is still answering – wait a moment"
            goIdle()
            return
        }
        guard isConnected else {
            errorMessage = "Not connected to the PC"
            announce(Self.unreachableAnnouncement)
            return
        }

        let id = "ios-\(UUID().uuidString.prefix(8))"
        transcript.append(TranscriptMessage(id: id, role: .user, text: text, delivered: false))
        currentTranscription = ""
        isProcessing = true
        errorMessage = nil
        goIdle() // while Claude is thinking, the app keeps responding to "Hey Claude"
        // Like Meta AI: photo only if the question needs one – otherwise the camera stays off
        let image = VisionIntent.needsImage(text) ? await photoForQuestion() : nil
        do {
            armWatchdog(replyTimeout: false)
            try await bridge.send(.init(id: id, text: text, source: activeFrameSource, mode: modeManager.activeMode, image: image))
        } catch {
            errorMessage = error.localizedDescription
            finishProcessing()
        }
    }

    private func run(_ command: VoiceCommand) async {
        switch command {
        case .stop:
            speechManager.stopSpeaking()
            goIdle()
        case .startWatching(let goal):
            await requestWatching(goal: goal)
            goIdle()
        case .stopWatching:
            await requestWatchingStop()
            goIdle()
        }
    }

    // MARK: - Live watching

    /// "Start watching (for …)": the PC switches it on and confirms – only then do frames flow.
    func requestWatching(goal: String?) async {
        guard isConnected else {
            announce(Self.unreachableAnnouncement)
            return
        }
        do {
            try await bridge.sendWatchStart(goal: goal)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func requestWatchingStop() async {
        guard isWatching else {
            notice = "Watching is off"
            return
        }
        endWatching(reason: "user")
        do {
            try await bridge.sendWatchStop()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    /// The PC reports watching on/off (asked for by voice, by Claude, or ended by the timeout there)
    private func applyWatch(_ update: ClaudeBridge.WatchUpdate) {
        watchSettings = watchSettings.merging(update.wire)
        if update.active {
            watchGoal = update.goal
            if !isWatching { beginWatching() }
        } else if isWatching {
            endWatching(reason: update.reason ?? "off")
        }
    }

    private func beginWatching() {
        isWatching = true
        lastWatchSignature = nil
        watchMisses = 0
        Chime.shared.play(.watchOn)
        transcript.append(TranscriptMessage(role: .system, text: "👁 Watching started" + (watchGoal.map { ": \($0)" } ?? "")))
        let settings = watchSettings
        watchTask?.cancel()
        watchTask = Task { [weak self] in
            // Never left running: the phone ends it itself, even if the PC's timeout message gets lost
            let deadline = Date().addingTimeInterval(settings.timeoutMinutes * 60)
            while !Task.isCancelled {
                guard let self, self.isWatching else { return }
                if Date() >= deadline {
                    self.endWatching(reason: "timeout")
                    try? await self.bridge.sendWatchStop()
                    return
                }
                await self.sendWatchFrame()
                try? await Task.sleep(nanoseconds: UInt64(self.watchSettings.intervalSeconds * 1_000_000_000))
            }
        }
    }

    private func endWatching(reason: String) {
        guard isWatching else { return }
        isWatching = false
        watchGoal = nil
        lastWatchSignature = nil
        watchTask?.cancel()
        watchTask = nil
        Chime.shared.play(.watchOff)
        let why = reason == "timeout" ? "after \(Int(watchSettings.timeoutMinutes)) minutes" : reason
        transcript.append(TranscriptMessage(role: .system, text: "👁 Watching stopped (\(why))"))
        if reason == "timeout" { notice = "Watching switched itself off" }
    }

    /// One tick: fetch a frame, downscale it, and send it only if the picture changed noticeably.
    /// The frame is processed in memory and discarded – nothing is stored on the phone.
    private func sendWatchFrame() async {
        guard isConnected, !isProcessing, !speechManager.isSpeaking else { return }
        guard let frame = await watchFrame(),
              let prepared = WatchFrame.prepare(frame, maxDimension: watchSettings.maxDimension) else { return }
        if let last = lastWatchSignature,
           WatchFrame.changePercent(from: last, to: prepared.signature) < watchSettings.minChangePercent {
            return
        }
        guard isWatching, isConnected else { return }
        do {
            try await bridge.send(.init(id: "watch-\(UUID().uuidString.prefix(8))", text: "", source: activeFrameSource,
                                        mode: modeManager.activeMode, image: prepared.jpeg, isWatch: true))
            lastWatchSignature = prepared.signature
        } catch {
            print("[Watch] Frame not sent: \(error.localizedDescription)")
        }
    }

    /// Current camera frame. On the glasses the stream is kept awake between ticks; if no frame
    /// arrives for a while, a photo is taken instead.
    private func watchFrame() async -> Data? {
        activeSource.prepareCapture()
        if let frame = activeSource.consumeFrame() {
            watchMisses = 0
            return frame
        }
        watchMisses += 1
        guard watchMisses >= watchMissLimit else { return nil }
        watchMisses = 0
        return await activeSource.capturePhoto()
    }

    /// Photo for a question: iPhone viewfinder → current frame; glasses → briefly turn the camera on, take a photo, turn it off again
    private func photoForQuestion() async -> Data? {
        if activeFrameSource == .iPhone, let frame = activeSource.consumeFrame() {
            lastPhoto = (frame, Date())
            return frame
        }
        let photo = await takePhoto()
        if photo == nil {
            notice = activeFrameSource == .rayBan
                ? "Glasses could not take a photo – asking without an image"
                : "No camera image – asking without an image"
        }
        return photo
    }

    /// Take a fresh photo and remember it as "the photo from just now". Glasses first – if they can't right now,
    /// the iPhone camera steps in (if the app is open).
    private func takePhoto() async -> Data? {
        var captured = await activeSource.capturePhoto()
        if captured == nil, activeFrameSource == .rayBan, let fallback = await iPhoneFallbackPhoto() {
            notice = "Glasses not ready – photo with the iPhone camera"
            captured = fallback
        }
        guard let photo = captured else { return nil }
        lastPhoto = (photo, Date())
        transcript.append(TranscriptMessage(role: .system, text: "📸 Photo sent to Claude"))
        return photo
    }

    /// Fallback photo with the iPhone camera (only when the app is in the foreground – otherwise iOS blocks the camera)
    private func iPhoneFallbackPhoto() async -> Data? {
        guard UIApplication.shared.applicationState == .active else { return nil }
        let wasRunning = cameraManager.isRunning
        if !wasRunning {
            guard (try? cameraManager.start()) != nil else { return nil }
            // Let the camera start up and expose briefly (max. 2 s)
            for _ in 0..<20 where !cameraManager.isRunning {
                try? await Task.sleep(nanoseconds: 100_000_000)
            }
            try? await Task.sleep(nanoseconds: 500_000_000)
        }
        let photo = await cameraManager.capturePhoto()
        if !wasRunning { cameraManager.stop() }
        return photo
    }

    private func handleReply(_ reply: ClaudeBridge.Reply) {
        transcript.append(TranscriptMessage(id: reply.id, role: .assistant, text: reply.text, attachments: reply.attachments))
        guard reply.isWatch else {
            finishProcessing()
            speak(reply.text)
            return
        }
        // Something worth saying while watching – but never talk over the user or an open read-back
        if speechManager.listenMode != .command, !awaitsConfirmation, !speechManager.isSpeaking { speak(reply.text) }
    }

    private func speak(_ text: String) {
        speechManager.stopListening()
        state = .speaking
        speechManager.speak(text)
    }

    /// A short spoken notice that expects no answer (e.g. "PC unreachable")
    private func announce(_ text: String) {
        speechManager.stopListening()
        speechManager.bargeInEnabled = false
        speechManager.speak(text)
        speechManager.bargeInEnabled = true
    }

    private func finishProcessing() {
        watchdog?.cancel()
        watchdog = nil
        isProcessing = false
        if state == .thinking { state = restingState }
    }

    /// The app used to get stuck on "Thinking" forever without a reply.
    private func armWatchdog(replyTimeout: Bool) {
        watchdog?.cancel()
        let delay = replyTimeout ? self.replyTimeout : ackTimeout
        watchdog = Task { [weak self] in
            try? await Task.sleep(nanoseconds: delay)
            guard !Task.isCancelled, let self, self.isProcessing else { return }
            self.errorMessage = replyTimeout
                ? "No reply from Claude – is Claude Code still running? Check the terminal for approvals."
                : "Message did not arrive – is Claude Code running with the channel?"
            self.finishProcessing()
        }
    }

    // MARK: - Photo on request (tool request_photo)

    private func handleCaptureRequest(id: String, reason: String?) async {
        notice = "📸 Claude is taking a photo" + (reason.map { ": \($0)" } ?? "")
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        let photo = await takePhoto()
        if photo == nil { notice = "Photo not possible – glasses ready?" }
        do {
            // Reply even without a photo – otherwise Claude waits in vain
            try await bridge.send(.init(id: "photo-\(UUID().uuidString.prefix(8))",
                                        text: photo == nil ? "(Photo not possible – camera not ready)" : "",
                                        source: activeFrameSource, mode: modeManager.activeMode, image: photo, inReplyTo: id))
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    // MARK: - Phone actions (tool phone_action)

    private func handlePhoneAction(_ action: PhoneAction) async {
        phoneActions.enabledKinds = bridge.enabledPhoneActions
        let result = await phoneActions.handle(action)
        transcript.append(TranscriptMessage(role: .system, text: (result.ok ? "📱 " : "⚠️ ") + result.message))
        if phoneActions.confirmation != nil {
            UINotificationFeedbackGenerator().notificationOccurred(.warning)
        }
        do {
            try await bridge.sendActionResult(id: action.id, result: result)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func confirmAction(_ option: ActionConfirmation.Option) {
        transcript.append(TranscriptMessage(role: .system, text: "✅ \(option.label)"))
        phoneActions.confirm(option)
    }

    func dismissAction() {
        phoneActions.dismissConfirmation()
        transcript.append(TranscriptMessage(role: .system, text: "⛔ Cancelled"))
    }

    // MARK: - Memory

    /// Send the memory list to Claude on the PC
    private func syncMemory() {
        Task {
            do {
                try await bridge.sendMemory(memory.texts, enabled: config.memoryEnabled)
            } catch {
                print("[Memory] Sync with the PC failed: \(error.localizedDescription)")
            }
        }
    }

    /// Claude on the PC remembered or forgot something
    private func applyMemoryFromPC(op: String, items: [String]) {
        guard config.memoryEnabled else { return }
        switch op {
        case "add":
            items.forEach { memory.add($0, notify: false) }
            transcript.append(TranscriptMessage(role: .system, text: "🧠 Remembered: \(items.joined(separator: ", "))"))
        case "remove":
            memory.remove(texts: items, notify: false)
            transcript.append(TranscriptMessage(role: .system, text: "🧠 Forgotten: \(items.joined(separator: ", "))"))
        default:
            break
        }
    }

    // MARK: - Read-back and "confirm" (permission relay)

    /// A read-back or a phone action is waiting for the spoken "confirm"
    private var awaitsConfirmation: Bool { pendingPermission != nil || phoneActions.confirmation != nil }

    private func handlePermissionRequest(_ request: PermissionRequest) {
        pendingPermission = request
        UINotificationFeedbackGenerator().notificationOccurred(.warning)
        // Hands-free: read the action back in one sentence, then wait for the confirmation word.
        // The word itself is not spoken here, so the microphone cannot pick it up from the speakers.
        let action = request.description.isEmpty ? "Claude wants to use \(request.toolName)." : request.description
        speak("\(action) To go ahead, say the confirmation word.")
    }

    func answerPermission(_ request: PermissionRequest, allow: Bool) async {
        guard pendingPermission?.id == request.id || pendingPermission == nil else { return }
        pendingPermission = nil
        do {
            try await bridge.sendPermission(requestId: request.id, allow: allow)
            transcript.append(TranscriptMessage(role: .system, text: allow ? "✅ Confirmed: \(request.toolName)" : "⛔ Not confirmed: \(request.toolName)"))
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    /// "Stop" also answers an open phone action with no
    private func dismissOpenAction() {
        if phoneActions.confirmation != nil { dismissAction() }
    }

    // MARK: - History

    func resetConversation() {
        transcript.removeAll()
        errorMessage = nil
    }
}
