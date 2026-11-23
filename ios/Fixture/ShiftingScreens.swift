import SwiftUI
import UIKit

/// A page under a sheet that opens with it, as an app asks for a choice as it starts; with `laterMs`, `laterMs` after a
/// tap on "Choose later", as an app puts its sheet back over the screen by itself (`sheet_later`, 1500 ms unless the
/// cost is set).
struct SheetScreen: View {
    var laterMs: Double?
    @State private var choosing: Bool
    @State private var result = ""

    init(laterMs: Double? = nil) {
        self.laterMs = laterMs
        _choosing = State(initialValue: laterMs == nil)
    }

    var body: some View {
        VStack(spacing: 12) {
            Text("Plans")
            Button("Next") { result = "Next tapped" }.accessibilityIdentifier("next_button")
            if let laterMs {
                Button("Choose later") {
                    DispatchQueue.main.asyncAfter(deadline: .now() + laterMs / 1000) { choosing = true }
                }
            }
            Text(result).accessibilityIdentifier("result")
            Spacer()
        }
        .padding()
        .sheet(isPresented: $choosing) {
            VStack(spacing: 12) {
                Text("Choose a plan")
                ForEach(["Basic plan", "Full plan"], id: \.self) { plan in
                    Button(plan) {
                        result = "Chosen: \(plan)"
                        choosing = false
                    }
                }
                Button("Compare plans") {}
            }
            .presentationDetents([.medium])
        }
    }
}

/// A page that moves on by itself 300 ms after it appears (`moves_on` as a cost in place of that), each time: a back
/// from the page it opens lands here, and this opens it again.
struct MovesOnScreen: View {
    @State private var onward = false

    var body: some View {
        VStack(spacing: 12) {
            Text("Start")
            Button("Begin") {}.accessibilityIdentifier("begin_button")
            Spacer()
        }
        .padding()
        .navigationDestination(isPresented: $onward) {
            VStack(spacing: 12) {
                Text("Details")
                Button("Done") { onward = false }
                Spacer()
            }
            .padding()
        }
        .onAppear {
            DispatchQueue.main.asyncAfter(deadline: .now() + (fixtureCost("moves_on") ?? 300) / 1000) {
                onward = true
            }
        }
    }
}

/// A panel kept over the lower part of a list, as a player opens over search results: no sheet and no modal, so what
/// it covers is still in the app's tree. `uikit`: the same in UIKit, a view added over a table. Two rows of each carry
/// one id, `probe`, one beside the panel and one under it: of such copies the runner asks XCUI which a tap reaches.
struct CoveredScreen: View {
    var uikit = false

    var body: some View {
        if uikit {
            CoveredTable()
        } else {
            GeometryReader { geometry in
                ZStack(alignment: .bottom) {
                    List(1 ... 12, id: \.self) { row in
                        Button("Result \(row)") {}.accessibilityIdentifier([2, 10].contains(row) ? "probe" : "")
                    }
                    VStack(alignment: .leading, spacing: 12) {
                        Text("Now playing")
                        Button("Pause") {}
                        Button("Comments") {}
                        Spacer()
                    }
                    .padding()
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .frame(height: geometry.size.height * 0.6)
                    .background(Color(white: 0.92))
                }
            }
        }
    }
}

/// A coach mark kept over a list: a dimming layer over the whole screen, with a hint in it, that a tap anywhere closes.
/// What it lies over is seen through it.
struct CoachScreen: View {
    @State private var shown = true

    var body: some View {
        ZStack {
            List(1 ... 12, id: \.self) { row in
                Button("Place \(row)") {}
            }
            if shown {
                Color.black.opacity(0.4)
                    .ignoresSafeArea()
                    .overlay(alignment: .center) {
                        Text("Tap anywhere to start").foregroundStyle(.white)
                    }
                    .onTapGesture { shown = false }
            }
        }
    }
}

private struct CoveredTable: UIViewControllerRepresentable {
    func makeUIViewController(context _: Context) -> Controller { Controller() }
    func updateUIViewController(_: Controller, context _: Context) {}

    final class Controller: UIViewController, UITableViewDataSource {
        override func viewDidLoad() {
            super.viewDidLoad()
            let table = UITableView(frame: view.bounds)
            table.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            table.dataSource = self
            table.register(UITableViewCell.self, forCellReuseIdentifier: "row")
            view.addSubview(table)
            let panel = UIStackView()
            panel.axis = .vertical
            panel.alignment = .leading
            panel.isLayoutMarginsRelativeArrangement = true
            panel.backgroundColor = UIColor(white: 0.92, alpha: 1)
            let title = UILabel()
            title.text = "Now playing"
            let pause = UIButton(type: .system)
            pause.setTitle("Pause", for: .normal)
            for part in [title, pause, UIView()] { panel.addArrangedSubview(part) }
            panel.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(panel)
            NSLayoutConstraint.activate([
                panel.leadingAnchor.constraint(equalTo: view.leadingAnchor),
                panel.trailingAnchor.constraint(equalTo: view.trailingAnchor),
                panel.bottomAnchor.constraint(equalTo: view.bottomAnchor),
                panel.heightAnchor.constraint(equalTo: view.heightAnchor, multiplier: 0.6)
            ])
        }

        func tableView(_: UITableView, numberOfRowsInSection _: Int) -> Int { 20 }

        func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
            let cell = tableView.dequeueReusableCell(withIdentifier: "row", for: indexPath)
            var content = cell.defaultContentConfiguration()
            content.text = "Row \(indexPath.row + 1)"
            cell.contentConfiguration = content
            cell.accessibilityIdentifier = [1, 15].contains(indexPath.row) ? "probe" : nil
            return cell
        }
    }
}
