import QtQuick
import Quickshell
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "Model.js" as Model
import "ui"

Panel {
  id: root
  moduleName: "aeron-gh.github-watch"
  ipcTarget: "aeron-gh.github-watch"
  manageIpc: false

  readonly property color foreground: bar ? bar.foreground : Commons.Color.foreground
  readonly property color dim: Qt.darker(foreground, 1.55)
  readonly property string fontFamily: bar ? bar.fontFamily : Style.font.family
  property real gridWidth: Style.space(530)
  readonly property real numberWidth: Style.space(76)
  readonly property real lastWidth: Style.space(64)
  readonly property var widths: [Math.max(Style.space(120), gridWidth - 3 * numberWidth - lastWidth - Style.space(8)),
    numberWidth, numberWidth, numberWidth, lastWidth]

  property real now: Date.now()
  // Summaries only need a coarse clock; the countdowns use `now`.
  readonly property real coarseNow: Math.floor(now / 30000) * 30000
  readonly property string windowKey: setting("window", "7d") === "24h" ? "24h" : "7d"
  readonly property var badgeInfo: Model.badge(watch.state, watch.targets, watch.state.lastSeenMs, coarseNow)
  readonly property int waitSeconds: Math.max(0, Math.ceil((Math.max(watch.nextRefreshAtMs, watch.pausedUntilMs) - now) / 1000))
  readonly property bool paused: watch.pausedUntilMs > now
  property var expandedKeys: ({})
  property var lastRemoved: null

  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  Commons.Translations { id: tr; directory: Qt.resolvedUrl("i18n") }

  function writeSettings(patch) {
    if (!root.bar || !root.bar.shell || typeof root.bar.shell.updateEntryInline !== "function") return
    var entry = { id: root.moduleName }
    for (var key in settings) if (key !== "id") entry[key] = settings[key]
    for (var k in patch) entry[k] = patch[k]
    root.bar.shell.updateEntryInline(root.moduleName, entry)
  }

  function ageText(ms) {
    var p = Model.ageParts(ms, now)
    return p.unit === "now" ? tr.t("age.now") : tr.t("age." + p.unit).arg(p.n)
  }

  function currentTargets() {
    var list = settings ? settings.targets : []
    return Array.isArray(list) ? list.slice() : []
  }

  function addTarget(text) {
    var r = Model.addTarget(currentTargets(), text)
    if (!r.ok) return r.error
    writeSettings({ targets: r.list })
    return ""
  }

  function removeTarget(key) {
    var list = currentTargets()
    for (var i = 0; i < list.length; i++) {
      var p = Model.parseTarget(list[i])
      if (p.ok && p.target.key === key) { lastRemoved = { text: list[i], index: i }; undoTimer.restart() }
    }
    writeSettings({ targets: Model.removeTarget(list, key) })
  }

  function undoRemove() {
    if (!lastRemoved) return
    writeSettings({ targets: Model.restoreTarget(currentTargets(), lastRemoved.text, lastRemoved.index) })
    lastRemoved = null
  }

  Timer {
    id: undoTimer
    interval: 8000
    onTriggered: root.lastRemoved = null
  }

  function toggleExpanded(key) {
    var next = {}
    for (var k in expandedKeys) next[k] = expandedKeys[k]
    next[key] = !next[key]
    expandedKeys = next
  }

  Service {
    id: watch
    settings: root.settings
  }

  Timer {
    interval: root.opened ? 1000 : 30000
    running: true
    repeat: true
    triggeredOnStart: true
    onTriggered: root.now = Date.now()
  }

  ShellIpc {
    target: root.ipcTarget
    function open(): void { root.open() }
    function close(): void { root.close() }
    function toggle(): void { root.toggle() }
    function refresh(): string { return watch.refresh(false) }
    function forceRefresh(): string { return watch.refresh(true) }
    function status(): string { return watch.statusJson() }
    function addTarget(text: string): string { return root.addTarget(text) || "ok" }
    function removeTarget(key: string): string { root.removeTarget(key); return "ok" }
  }

  BarIconButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: "\uf09b"
    tooltipText: ""
    onPressed: function(buttonCode) {
      if (buttonCode === Qt.MiddleButton) watch.refresh(false)
      else root.toggle()
    }

    Rectangle {
      visible: root.badgeInfo.count > 0
      anchors.right: parent.right
      anchors.top: parent.top
      anchors.topMargin: Style.space(2)
      height: badgeText.implicitHeight + Style.space(1)
      width: Math.max(height, badgeText.implicitWidth + Style.space(6))
      radius: height / 2
      color: Commons.Color.urgent

      PlainText {
        id: badgeText
        anchors.centerIn: parent
        text: root.badgeInfo.count > 99 ? "99+" : Commons.I18n.formatNumber(root.badgeInfo.count) + (root.badgeInfo.lowerBound ? "+" : "")
        color: Commons.Color.background
        font.family: root.fontFamily
        font.pixelSize: Style.font.caption
        font.bold: true
      }
    }
  }

  KeyboardPanel {
    id: panel
    anchorItem: button
    owner: root
    bar: root.bar
    open: root.opened
    focusTarget: panel.loadedContent
    contentWidth: panel.fittedContentWidth(Style.space(560))
    contentHeight: panel.fittedContentHeight(panel.loadedContentHeight, Style.space(640))

    content: PanelKeyCatcher {
      implicitHeight: column.implicitHeight + Style.space(24)
      anchors.fill: parent
      onCloseRequested: root.close()

      Flickable {
        anchors.fill: parent
        anchors.margins: Style.space(12)
        contentWidth: width
        contentHeight: column.implicitHeight
        clip: true
        boundsBehavior: Flickable.StopAtBounds

        Column {
          id: column
          width: parent.width
          spacing: Style.space(8)
          onWidthChanged: root.gridWidth = width

          Header {
            width: parent.width
            strings: tr
            foreground: root.foreground
            dim: root.dim
            fontFamily: root.fontFamily
            windowKey: root.windowKey
            updatedText: watch.updatedMs > 0 ? tr.t("panel.updated").arg(root.ageText(watch.updatedMs)) : tr.t("panel.neverUpdated")
            busy: watch.busy
            waitSeconds: root.waitSeconds
            paused: root.paused
            onWindowPicked: function(value) { root.writeSettings({ window: value }) }
            onRefreshClicked: function(force) { watch.refresh(force) }
            onMarkSeenClicked: watch.markSeen()
          }

          // Asked once: background refresh uses the network, so it is opt-in.
          Rectangle {
            visible: !root.setting("autoRefreshAsked", false)
            width: parent.width
            height: prompt.implicitHeight + Style.space(12)
            radius: Style.space(6)
            color: Style.hoverFillFor(root.foreground, Commons.Color.accent)

            Row {
              id: prompt
              anchors.verticalCenter: parent.verticalCenter
              x: Style.space(8)
              spacing: Style.space(8)

              PlainText {
                anchors.verticalCenter: parent.verticalCenter
                width: Math.min(implicitWidth, column.width - Style.space(150))
                text: tr.t("prompt.autoRefresh")
                color: root.foreground
                font.family: root.fontFamily
                font.pixelSize: Style.font.bodySmall
                wrapMode: Text.WordWrap
              }

              Button {
                text: tr.t("prompt.yes")
                fontFamily: root.fontFamily
                bordered: true
                onClicked: root.writeSettings({ autoRefreshMinutes: 30, autoRefreshAsked: true })
              }

              Button {
                text: tr.t("prompt.no")
                fontFamily: root.fontFamily
                bordered: true
                onClicked: root.writeSettings({ autoRefreshAsked: true })
              }
            }
          }

          PlainText {
            width: parent.width
            visible: watch.state.lastSeenMs === 0 && watch.targets.length > 0
            text: tr.t("panel.markSeenHint")
            color: root.dim
            font.family: root.fontFamily
            font.pixelSize: Style.font.bodySmall
            wrapMode: Text.WordWrap
          }

          PlainText {
            width: parent.width
            visible: watch.state.lastSeenMs > 0 && watch.state.lastSeenMs < root.coarseNow - 7 * 86400000
            text: tr.t("panel.seenOld")
            color: root.dim
            font.family: root.fontFamily
            font.pixelSize: Style.font.bodySmall
            wrapMode: Text.WordWrap
          }

          PlainText {
            width: parent.width
            visible: watch.targets.length === 0
            text: tr.t("panel.empty")
            color: root.dim
            font.family: root.fontFamily
            font.pixelSize: Style.font.body
            wrapMode: Text.WordWrap
          }

          Row {
            visible: watch.targets.length > 0
            leftPadding: Style.space(6)

            Repeater {
              model: ["col.target", "col.opened", "col.merged", "col.issues", "col.last"]

              PlainText {
                required property string modelData
                required property int index
                width: root.widths[index]
                rightPadding: index > 0 && index < 4 ? Style.space(8) : 0
                horizontalAlignment: index === 0 ? Text.AlignLeft : Text.AlignRight
                text: tr.t(modelData)
                color: root.dim
                font.family: root.fontFamily
                font.pixelSize: Style.font.bodySmall
              }
            }
          }

          Repeater {
            model: watch.targets

            TargetRow {
              required property var modelData
              width: column.width
              target: modelData
              targetState: watch.state.targets[modelData.key] || null
              summary: Model.summarize(watch.state.targets[modelData.key] || null, root.windowKey, watch.state.lastSeenMs, root.coarseNow)
              now: root.now
              strings: tr
              foreground: root.foreground
              dim: root.dim
              fontFamily: root.fontFamily
              widths: root.widths
              expanded: root.expandedKeys[modelData.key] === true
              windowKey: root.windowKey
              onToggleExpanded: root.toggleExpanded(modelData.key)
              onRemoveRequested: root.removeTarget(modelData.key)
            }
          }

          Row {
            visible: root.lastRemoved !== null
            spacing: Style.space(8)

            PlainText {
              anchors.verticalCenter: parent.verticalCenter
              text: root.lastRemoved ? tr.t("panel.removed").arg(root.lastRemoved.text) : ""
              color: root.dim
              font.family: root.fontFamily
              font.pixelSize: Style.font.bodySmall
            }

            Button {
              text: tr.t("button.undo")
              onClicked: root.undoRemove()
            }
          }

          AddTargetField {
            id: addField
            width: parent.width
            strings: tr
            foreground: root.foreground
            fontFamily: root.fontFamily
            onSubmitted: function(text) { addField.showError(root.addTarget(text)) }
          }

          Footer {
            width: parent.width
            strings: tr
            dim: root.dim
            fontFamily: root.fontFamily
            budget: watch.budget
            lastCost: watch.lastRefreshCost
            authMode: watch.authMode
            waitSeconds: root.waitSeconds
            paused: root.paused
            authRejected: watch.authRejected
          }
        }
      }
    }
  }
}
