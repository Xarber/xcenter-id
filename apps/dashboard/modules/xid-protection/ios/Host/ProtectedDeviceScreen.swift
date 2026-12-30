// SPDX-License-Identifier: AGPL-3.0-only
// Full-screen entry point for the independent, signed pilot. Present only
// after fresh first-party account confirmation. No export or WebView bridge.
import SwiftUI
import UniformTypeIdentifiers

@MainActor
struct ProtectedDeviceScreen: View {
    @State private var choosing = false
    @State private var export: VaultDocument?
    @StateObject private var model: VaultScreenModel
    @Environment(\.scenePhase) private var phase
    @Environment(\.accessibilityReduceMotion) private var reducedMotion
    @Environment(\.dismiss) private var dismiss
    @Environment(\.locale) private var locale

    init(channel: AppleVaultChannel) {
        _model = StateObject(wrappedValue: VaultScreenModel(channel: channel))
    }

    private func title(_ text: VaultText) -> String { text.localized(locale) }

    var body: some View {
        NavigationStack {
            Form {
                if let home = model.home {
                    Section {
                        Label("@"+home.username, systemImage: "person.crop.circle")
                            .font(.headline).accessibilityLabel(title(.account) + " @" + home.username)
                    }
                }
                if let error = model.error {
                    Section {
                        Label(title(error), systemImage: "exclamationmark.triangle")
                        if case .overview = model.page { action(.retry, "arrow.clockwise", model.refresh) }
                    }
                }
                pages.disabled(model.busy)
                if model.busy {
                    ProgressView().frame(maxWidth: .infinity)
                        .accessibilityLabel(title(.heading))
                }
            }
            .formStyle(.grouped)
            .navigationTitle(title(.heading))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button { model.close(); dismiss() } label: { Label(title(.lock), systemImage: "lock.fill") }
                }
            }
        }
        .privacySensitive()
        .opacity(phase == .active ? 1 : 0)
        .accessibilityHidden(phase != .active)
        .task(id: phase) {
            if phase == .background { export = nil; choosing = false; model.close(.expired) }
        }
        .fileImporter(isPresented: $choosing, allowedContentTypes: export == nil ? [.data] : [.folder]) { result in
            defer { export = nil }
            guard let url = try? result.get() else { return }
            if let export { model.exportFile(export, to: url) }
            else { model.importFile(url) }
        }
        .onDisappear { if !choosing { model.close() } }
        .task {
            model.refresh()
            do {
                try await Task.sleep(for: .seconds(240))
                model.close(.expired)
            } catch { return }
        }
    }

    @ViewBuilder private var pages: some View {
        switch model.page {
        case .documents(let page):
            documentList(page)
        case .document(let item):
            Section(title(.files)) {
                Label(item.name, systemImage: "doc.fill")
                Text(ByteCountFormatter.string(fromByteCount: Int64(item.size), countStyle: .file)).foregroundStyle(.secondary)
                warning(.exportWarning)
                action(.fileExport, "square.and.arrow.down") { export = item; choosing = true }
                action(.removeFile, "trash", { model.show(.deleteDocument(item)) }, destructive: true)
                action(.files, "arrow.backward") { model.files() }
            }
        case .deleteDocument(let item):
            Section(title(.removeFile)) {
                Text(item.name).font(.headline)
                warning(.removeWarning)
                action(.removeFile, "trash", { model.delete(item) }, destructive: true)
                action(.cancel, "xmark") { model.show(.document(item)) }
            }
        case .receipt(let status):
            Section {
                Label(title(status), systemImage: "checkmark.circle.fill")
                action(.files, "doc.on.doc") { model.files() }
                action(.heading, "arrow.backward", model.cancel)
            }
        case .overview:
            if let home = model.home { overview(home) }
        case .key(let code):
            Section(title(.saveKey)) {
                secret(code)
                warning(.caution)
                action(.open, "checkmark.shield") { model.show(.verify) }
                cancel
            }
        case .verify:
            Section(title(.reenter)) {
                field(.key)
                action(.begin, "lock.shield", model.verify).disabled(model.input.count != 43)
                cancel
            }
        case .recovery:
            Section(title(.restore)) {
                warning(.warning)
                action(.open, "arrow.right") { model.show(.replace) }
                cancel
            }
        case .replace:
            Section(title(.replace)) {
                warning(.warning)
                field(.key)
                action(.replace, "key.fill", model.restore, destructive: true).disabled(model.input.count != 43)
                cancel
            }
        case .connect:
            Section(title(.pair)) {
                Text(title(.useCode))
                field(.deviceCode)
                action(.pair, "link", model.pair).disabled(model.input.filter { !$0.isWhitespace }.count != 32)
                cancel
            }
        case .compare(let code, let expires):
            Section(title(.review)) {
                Text(title(.compare))
                secret(code)
                deadline(expires)
                action(.finish, "checkmark.shield", model.accept)
                cancel
            }
        case .code(let value):
            Section(title(.deviceCode)) {
                secret(value)
                action(.open, "checkmark", model.cancel)
            }
        case .decision(let review): decision(review)
        case .remove(let device):
            Section(title(.remove)) {
                secret(device.code)
                warning(.removeNote)
                action(.remove, "trash", { model.remove(device) }, destructive: true)
                cancel
            }
        case .closed:
            Section { action(.lock, "lock.fill", { dismiss() }) }
        }
    }

    @ViewBuilder private func documentList(_ page: VaultDocumentPage) -> some View {
        Section {
            action(.addFile, "plus.circle") { export = nil; choosing = true }
        } footer: { Text(title(.original)) }
        Section(title(.files)) {
            if page.items.isEmpty { Text(title(.noFiles)).foregroundStyle(.secondary) }
            ForEach(page.items) { item in
                Button { model.show(.document(item)) } label: {
                    HStack {
                        Image(systemName: "doc.fill")
                        VStack(alignment: .leading) {
                            Text(item.name).lineLimit(2).truncationMode(.middle)
                            Text(ByteCountFormatter.string(fromByteCount: Int64(item.size), countStyle: .file))
                                .font(.subheadline).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Image(systemName: "chevron.forward").foregroundStyle(.secondary)
                    }.frame(minHeight: 44).contentShape(Rectangle())
                }
            }
            if page.more { action(.moreFiles, "chevron.forward") { model.files(after: page.items.last?.id) } }
            if page.after != nil { action(.firstFiles, "arrow.up.to.line") { model.files() } }
        }
        Section { action(.heading, "arrow.backward", model.cancel) }
    }

    @ViewBuilder private func overview(_ home: VaultHome) -> some View {
        switch home.access {
        case .start:
            Section {
                Label(title(.safety), systemImage: "lock.shield")
                action(.begin, "key") { model.begin() }
            }
        case .connect, .replaceLocal:
            Section {
                if home.access == .connect {
                    action(.pair, "link") { model.show(.connect) }
                }
                action(.restore, "key") { model.show(.recovery) }
            }
        case .trusted:
            Section {
                action(.files, "folder.badge.lock") { model.files() }
            }
            Section(title(.requests)) {
                if home.requests.isEmpty {
                    Text(title(.noRequests)).foregroundStyle(.secondary)
                }
                ForEach(home.requests, id: \.request.id) { item in
                    Button { model.show(.decision(item)) } label: {
                        VStack(alignment: .leading, spacing: 5) {
                            switch item.purpose {
                            case .temporaryRead(let name):
                                Label(title(.read), systemImage: "safari")
                                Text(verbatim: name).font(.subheadline)
                            case .enroll:
                                Label(title(.enroll), systemImage: "lock.shield")
                            }
                            deadline(item.request.expires)
                        }.frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    }
                }
                action(.refresh, "arrow.clockwise", model.refresh)
            }
            Section(title(.devices)) {
                ForEach(home.devices, id: \.signer) { device in
                    if device.signer == home.me {
                        Label(title(.currentDevice), systemImage: "checkmark.shield.fill")
                        action(.getCode, "number") { model.show(.code(device.code)) }
                    } else {
                        Button { model.show(.remove(device)) } label: {
                            VStack(alignment: .leading, spacing: 6) {
                                Label(device.code, systemImage: "lock.shield").font(.body.monospaced())
                                Text(date(device.created), style: .date).font(.subheadline).foregroundStyle(.secondary)
                            }.frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        }.accessibilityHint(title(.remove))
                    }
                }
            }
        }
    }

    private func decision(_ review: VaultReview) -> some View {
        Section(title(.review)) {
            switch review.purpose {
            case .temporaryRead(let name):
                warning(.reader)
                Text(verbatim: name).font(.body.monospaced())
            case .enroll:
                warning(.power)
            }
            deadline(review.request.expires)
            Text(title(.compare))
            secret(String(review.comparison.dropLast(4))+"••••")
            field(.lastGroup)
            action(.approve, "checkmark.shield", { model.decide(review, true) }).disabled(model.input.count != 4)
            action(.decline, "xmark.shield", { model.decide(review, false) }, destructive: true)
            cancel
        }
    }

    private func secret(_ value: String) -> some View {
        Text(verbatim: value).font(.body.monospaced()).textSelection(.disabled)
            .fixedSize(horizontal: false, vertical: true).privacySensitive()
    }

    private func warning(_ text: VaultText) -> some View {
        Label(title(text), systemImage: "exclamationmark.shield")
            .fixedSize(horizontal: false, vertical: true)
    }

    private func field(_ label: VaultText) -> some View {
        SecureField(title(label), text: $model.input)
            .disableAutocorrection(true)
            #if os(iOS)
            .textInputAutocapitalization(.never)
            .keyboardType(.asciiCapable)
            #endif
            .textFieldStyle(.roundedBorder)
            .frame(minHeight: 44)
            .accessibilityLabel(title(label))
    }

    private func date(_ ms: Int64) -> Date { Date(timeIntervalSince1970: Double(ms)/1000) }

    private func deadline(_ ms: Int64) -> some View {
        Label(title(.expires) + " " + date(ms).formatted(date: .omitted, time: .standard), systemImage: "clock")
            .font(.subheadline).foregroundStyle(.secondary)
    }

    private func action(_ label: VaultText, _ symbol: String, _ block: @escaping () -> Void,
                        destructive: Bool = false) -> some View {
        Button(role: destructive ? .destructive : nil) {
            if reducedMotion { block() }
            else { withAnimation(.easeOut(duration: 0.12)) { block() } }
        } label: {
            Label(title(label), systemImage: symbol)
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
        }
    }

    private var cancel: some View { action(.cancel, "xmark", model.cancel) }
}
